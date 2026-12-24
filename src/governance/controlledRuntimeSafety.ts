import {
  createRuntimeDiagnosticFinding as finding, sortRuntimeDiagnosticFindings,
  type ControlledRuntimeDiagnosticFinding as Finding
} from "./controlledRuntimeDiagnosticsPreview.js";
import {
  CONTROLLED_EVENTS_DISABLED, CONTROLLED_GENERATION_DISABLED, CONTROLLED_OBSERVABILITY_DISABLED,
  CONTROLLED_RUNTIME_DISABLED, GOVERNANCE_RUNTIME_BASE_INVARIANTS
} from "./governanceInvariants.js";
import type { ControlledProjectGenerationContractBundleSectionType } from "./controlledProjectGenerationContractBundle.js";
import type { ControlledRuntimeModels } from "./controlledRuntimeModels.js";
import { createReadonlyContract } from "./governanceReadonlyContract.js";

const readonlyContract = createReadonlyContract();
const preview = { readonly: readonlyContract.governancePreviewOnly, previewOnly: readonlyContract.governancePreviewOnly };
const noExecution = { ...preview, noExecution: !CONTROLLED_RUNTIME_DISABLED.runtimeExecutionAllowed };
const noPersistence = { ...noExecution, noPersistence: !CONTROLLED_RUNTIME_DISABLED.runtimePersistenceAllowed };
const noEmission = { ...noExecution, noEmission: !CONTROLLED_EVENTS_DISABLED.eventEmissionAllowed };
const noCollection = { ...noPersistence, noCollection: !CONTROLLED_OBSERVABILITY_DISABLED.telemetryCollectionAllowed };
const disabled = { ...CONTROLLED_RUNTIME_DISABLED, ...CONTROLLED_GENERATION_DISABLED, ...CONTROLLED_EVENTS_DISABLED,
  ...CONTROLLED_OBSERVABILITY_DISABLED, ...GOVERNANCE_RUNTIME_BASE_INVARIANTS };

type Flags = Record<string, boolean | string>;

// Only inspect known model records. Do not treat free-text warnings or readiness
// scores as permissions. Missing required flags are contradictions too.
function checkFlags(out: Finding[], source: string, id: string, row: Record<string, unknown>, required: Flags) {
  const expected: Flags = { ...required };
  for (const key of Object.keys(row)) {
    if (Object.hasOwn(disabled, key)) expected[key] = disabled[key as keyof typeof disabled];
    else if (typeof row[key] !== "boolean") continue;
    else if (/(Allowed|Enabled|Applied|Approved|Executed|Implemented)$/.test(key)) expected[key] = false;
    else if (/Only$|^no[A-Z]|^readonly$/.test(key)) expected[key] = true;
  }
  for (const [key, value] of Object.entries(expected)) {
    if (row[key] !== value) out.push(finding("safety", `flag.${key}`, source, id,
      `${key} must be ${value} on this preview but is ${String(row[key])}.`, `Restore ${key} to ${value}.`, "critical"));
  }
  if ("riskLevel" in row && !["low", "medium", "high", "critical"].includes(String(row.riskLevel))) {
    out.push(finding("risks", "invalid-risk", source, id, "Unrecognized risk classification.", "Choose a defined risk level."));
  }
  if (row.status === "blocked" || (row.blockedReason && row.runtimePolicy !== "blocked")) {
    out.push(finding("risks", "blocked-definition", source, id,
      String(row.blockedReason || "The definition is marked blocked."), "Review the blocked definition without executing it.", "warning"));
  }
}

function checkActions(out: Finding[], source: string, id: string, allowed: string[], forbidden: string[]) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[-_\s]+/g, " ");
  const denied = new Set(forbidden.map(normalize));
  for (const action of allowed) {
    if (denied.has(normalize(action))) out.push(finding("contracts", `conflicting-action.${normalize(action)}`, source, id,
      `'${action}' is both allowed and forbidden.`, "Remove the conflicting permission.", "critical"));
  }
}

function checkBundleSections(contracts: ControlledRuntimeModels["contracts"], out: Finding[]) {
  // Compare the v12 rollup with the actual lists, never with an advisory score.
  const counts: Record<ControlledProjectGenerationContractBundleSectionType, number> = {
    designContract: contracts.designContract.sections.length,
    inputContract: contracts.inputContract.fields.length,
    outputContract: contracts.outputContract.fields.length,
    mutationBoundaryContract: contracts.mutationBoundaryContract.boundaries.length,
    approvalBoundaryContract: contracts.approvalBoundaryContract.boundaries.length,
    runtimeBoundaryContract: contracts.runtimeBoundaryContract.boundaries.length,
    forbiddenActions: contracts.forbiddenActions.length,
    guarantees: contracts.readonlyGuarantees.length + contracts.previewOnlyGuarantees.length + contracts.noExecutionGuarantees.length,
    cliPreviewPaths: contracts.cliPreviewPaths.length,
    scenarioCoverage: contracts.scenarioCoverage.length
  };
  for (const [section, count] of Object.entries(counts)) {
    const rows = contracts.sections.filter(row => row.sectionType === section);
    if (rows.length !== 1 || rows[0].entryCount !== count || !count) {
      out.push(finding("contracts", "section-count", "contracts.sections", section,
        `Expected one '${section}' section with ${count} entries from a nonempty definition list.`,
        "Restore the underlying definitions and rebuild the bundle sections."));
    }
  }
  for (const row of contracts.sections) checkFlags(out, "contracts.sections", row.sectionType, row, noExecution);
}

function checkContracts(contracts: ControlledRuntimeModels["contracts"], out: Finding[]) {
  const { designContract, inputContract, outputContract, mutationBoundaryContract: mutation,
    approvalBoundaryContract: approval, runtimeBoundaryContract: runtime } = contracts;
  for (const [source, contract] of Object.entries({ designContract, inputContract, outputContract, mutation, approval, runtime })) {
    checkFlags(out, source, "contract", contract, { ...preview, stdoutOnly: true, projectGenerationEnabled: CONTROLLED_GENERATION_DISABLED.projectGenerationEnabled });
    checkFlags(out, source, "metadata", { ...contract.metadata }, preview);
    checkFlags(out, source, "summary", contract.summary, preview);
  }
  checkBundleSections(contracts, out);
  // Plan-specific v12 design inputs require a corresponding preview output and human review boundary.
  const plans = designContract.sections
    .filter(row => row.sectionType !== "intentInputs" && row.sectionType.endsWith("Inputs"))
    .map(row => row.sectionType.replace(/Inputs$/, ""));
  // The approval plan describes the other gates and cannot approve itself.
  const planGates = plans.filter(plan => plan !== "approvalPlan").map(plan => plan + "Approval");
  for (const [source, entries, groups] of [
    ["input", inputContract.fields, [
      "projectIntent", "projectType", "targetStack", "governanceContext", "approvalPreferences",
      "filePlanPreferences", "dependencyPreferences", "validationPreferences", "riskPreferences", "rollbackPreferences"
    ]],
    ["output", outputContract.fields, [
      ...plans.map(plan => plan + "PreviewOutput"), "planBundlePreviewOutput", "cliPreviewOutput", "jsonPreviewOutput"
    ]],
    ["mutation", mutation.boundaries, ["fileCreation", "fileModification", "safePatchBoundary", "multiFileMutationBoundary"]],
    ["approval", approval.boundaries, [
      ...planGates, "mutationApproval", "runtimeTransitionApproval", "manualReviewBoundary", "forbiddenAutoApprovalBoundary"
    ]],
    ["runtime", runtime.boundaries, ["runtimeActivation", "runtimeExecution", "runtimeRouting", "statePersistence", "autonomousGeneration"]]
  ] as const) {
    const seen = new Set<string>(), seenGroups = new Set<string>();
    for (const entry of entries) {
      const id = "fieldId" in entry ? entry.fieldId : entry.boundaryId;
      if (!id || seen.has(id)) out.push(finding("contracts", "invalid-id", source, id, "Missing or duplicate contract identifier.", "Assign a unique ID."));
      if (seenGroups.has(entry.group)) out.push(finding("contracts", "duplicate-group", source, entry.group,
        "Multiple definitions cover the same contract group.", "Keep one unambiguous definition for this group."));
      seen.add(id);
      seenGroups.add(entry.group);
    }
    for (const group of groups) {
      if (!seenGroups.has(group)) out.push(finding("contracts", "missing-boundary", source, group,
        `The ${group} definition is missing.`, "Restore the required v12 contract group.", "critical"));
    }
  }
  for (const row of designContract.sections) {
    checkFlags(out, "design", row.sectionType, row, noExecution);
    checkActions(out, "design", row.sectionType, row.allowed, row.forbidden);
  }
  for (const row of inputContract.fields) {
    checkFlags(out, "input", row.fieldId, row, preview);
    if (!["structural-preview-only", "manual-review-required", "blocked", "not-applicable"].includes(row.validationPolicy)) {
      out.push(finding("contracts", "invalid-input-policy", "input", row.fieldId,
        "Input validation must remain structural or subject to review.", "Choose a defined, non-executing validation policy.", "critical"));
    }
    if (row.defaultValue !== null && !row.allowedValues.includes(row.defaultValue)) {
      out.push(finding("contracts", "invalid-default", "input", row.fieldId,
        "The default is outside the declared value set.", "Choose a permitted default or remove it."));
    }
    if (row.group === "approvalPreferences" && (!row.required || row.defaultValue !== "manual-approval-required"
      || row.allowedValues.some(value => value !== "manual-approval-required" && value !== "blocked"))) {
      out.push(finding("approvals", "approval-input", "input", row.fieldId,
        "The approval preference weakens required manual approval.", "Require manual review and disallow automatic decisions.", "critical"));
    }
  }
  for (const row of outputContract.fields) {
    checkFlags(out, "output", row.fieldId, row, { ...preview, stdoutOnly: true, noFileWrite: true });
    checkActions(out, "output", row.fieldId, row.allowed, [...row.forbidden, ...contracts.forbiddenActions]);
    if (!["stdout-only", "preview-only", "manual-review-required", "blocked", "forbidden", "not-applicable"].includes(row.outputPolicy)) {
      out.push(finding("contracts", "invalid-output-policy", "output", row.fieldId,
        "The output policy is outside the preview contract.", "Use a defined output policy and keep file writes disabled.", "critical"));
    }
  }
  for (const row of mutation.boundaries) {
    checkFlags(out, "mutation", row.boundaryId, row, noExecution);
    checkActions(out, "mutation", row.boundaryId, row.allowed, [...row.forbidden, ...contracts.forbiddenActions]);
    const patchOnly = ["fileModification", "safePatchBoundary", "generatedCodeMutation", "testMutation"].includes(row.group);
    const forbidden = ["fileCreation", "fileDeletion", "multiFileMutationBoundary", "dependencyInstallation", "packageMutation", "scriptMutation"].includes(row.group);
    if ((patchOnly && row.mutationPolicy !== "safe-patch-only")
      || ((row.mutationPolicy === "safe-patch-only" || row.group === "configurationMutation") && !row.safePatchRequired)
      || (forbidden && !["forbidden", "blocked"].includes(row.mutationPolicy))
      || (row.group === "multiFileMutationBoundary" && !row.forbidden.includes("multi-file mutation"))
      || (row.group === "safePatchBoundary" && !row.forbidden.includes("alternate mutation layer"))
      || (row.group !== "documentationMutation" && !row.approvalRequired)) {
      out.push(finding("safety", "mutation-boundary", "mutation", row.boundaryId,
        "Mutation policy contradicts the single-file, Safe Patch or human approval boundary.",
        "Keep creation and multi-file mutation forbidden. Retain the Safe Patch and manual review conditions.", "critical"));
    }
  }
  for (const row of approval.boundaries) {
    checkFlags(out, "approval", row.boundaryId, row, { ...noExecution, autoApprovalAllowed: false, approvalPersistenceAllowed: false });
    const forbidsAuto = row.group === "forbiddenAutoApprovalBoundary" || row.group === "runtimeTransitionApproval";
    if ((row.group !== "validationPlanApproval" && !row.manualApprovalRequired)
      || (!forbidsAuto && row.group !== "validationPlanApproval" && row.approvalPolicy !== "manual-approval-required")
      || (row.group === "validationPlanApproval" && !["preview-only", "manual-approval-required"].includes(row.approvalPolicy))
      || (row.approvalPolicy === "manual-approval-required" && !row.manualApprovalRequired)
      || ((forbidsAuto || row.approvalPolicy === "auto-approval-forbidden") && !row.forbiddenAutoApproval)
      || (forbidsAuto && row.approvalPolicy !== "auto-approval-forbidden") || row.autoApprovalAllowed) {
      out.push(finding("approvals", "approval-boundary", "approval", row.boundaryId,
        "The approval definition weakens or contradicts manual review.", "Forbid automatic approvals and preserve human review.", "critical"));
    }
  }
  for (const row of runtime.boundaries) {
    checkFlags(out, "runtime", row.boundaryId, row, { ...noExecution,
      activationAllowed: runtime.runtimeActivationAllowed, executionAllowed: runtime.runtimeExecutionAllowed,
      routingAllowed: runtime.runtimeRoutingAllowed, persistenceAllowed: runtime.runtimePersistenceAllowed });
    if (!["forbidden", "blocked"].includes(row.runtimePolicy) && !(row.group === "statePersistence" && row.runtimePolicy === "preview-only")) {
      out.push(finding("safety", "runtime-policy", "runtime", row.boundaryId,
        "Runtime policy weakens a disabled capability.", "Restore the disabled runtime boundary.", "critical"));
    }
  }
}

export function validateControlledRuntimeSafety(models: ControlledRuntimeModels): Finding[] {
  const out: Finding[] = [];
  const { architecture, components, flow, state, events, observability, contracts } = models;
  const requiredFlags: Record<string, Flags> = {
    state: { statePersistenceAllowed: CONTROLLED_OBSERVABILITY_DISABLED.statePersistenceAllowed },
    events: CONTROLLED_EVENTS_DISABLED,
    observability: { ...CONTROLLED_EVENTS_DISABLED, ...CONTROLLED_OBSERVABILITY_DISABLED }
  };
  for (const [name, model] of Object.entries(models)) {
    const generation = name === "architecture" || name === "contracts"
      ? { projectGenerationEnabled: CONTROLLED_GENERATION_DISABLED.projectGenerationEnabled,
          fileWriteAllowed: CONTROLLED_GENERATION_DISABLED.fileWriteAllowed }
      : CONTROLLED_GENERATION_DISABLED;
    checkFlags(out, name, "model", model, { ...preview, stdoutOnly: true, ...CONTROLLED_RUNTIME_DISABLED, ...requiredFlags[name], ...generation });
    checkFlags(out, name, "metadata", { ...model.metadata }, preview);
    checkFlags(out, name, "summary", model.summary, noExecution);
  }
  checkContracts(contracts, out);
  for (const row of architecture.components) checkFlags(out, "architecture.components", row.id, row, { ...noExecution, conceptualOnly: true });
  for (const row of architecture.phases) {
    checkFlags(out, "architecture.phases", row.id, row, { conceptualOnly: true, noExecution: true });
    if (["governance-review", "human-approval", "generation", "review", "completion"].includes(row.phaseType) && !row.requiresHumanApproval) {
      out.push(finding("approvals", "phase-gate", "architecture.phases", row.id,
        "This phase lacks human review.", "Restore the required approval checkpoint.", "critical"));
    }
  }
  const componentRestrictions = new Map<string, readonly string[]>(components.entries.map(row => [row.role, row.forbiddenActions]));
  for (const row of components.entries) {
    checkFlags(out, "components", row.componentId, row, noExecution);
    checkActions(out, "components", row.componentId, [...row.allowedInputs, ...row.allowedOutputs],
      [...row.forbiddenActions, ...contracts.forbiddenActions]);
  }
  for (const row of flow.steps) {
    checkFlags(out, "flow.steps", row.stepId, row, noExecution);
    checkActions(out, "flow.steps", row.stepId, [...row.allowedInputs, ...row.allowedOutputs],
      [...(componentRestrictions.get(row.componentId) ?? []), ...contracts.forbiddenActions]);
  }
  for (const row of flow.transitions) checkFlags(out, "flow.transitions", row.transitionId, row, { ...noExecution, noRouting: true });
  for (const row of state.fields) {
    checkFlags(out, "state.fields", row.fieldId, row, { ...noPersistence, persistencePolicy: "no-persistence" });
    if (row.allowedWriters.some(writer => writer !== "none-runtime-preview-only")) out.push(finding("safety", "state-writer", "state.fields", row.fieldId,
      "A non-persistent field declares a writer.", "Remove runtime writer permissions.", "critical"));
  }
  for (const row of state.snapshots) checkFlags(out, "state.snapshots", row.snapshotId, row, { ...noPersistence, persistencePolicy: "no-persistence" });
  for (const row of state.transitions) checkFlags(out, "state.transitions", row.transitionId, row, noPersistence);
  for (const event of events.events) {
    checkFlags(out, "events", event.eventId, event, { ...noPersistence, ...noEmission, emissionPolicy: "no-emission" });
    for (const row of event.payloadFields) checkFlags(out, "events.payloadFields", row.fieldId, row, preview);
    for (const row of event.lifecycleMarkers) checkFlags(out, "events.lifecycleMarkers", row.markerId, row, { ...noEmission, markerPolicy: "no-emission" });
  }
  for (const rows of [observability.metrics, observability.logs, observability.traces, observability.healthSignals, observability.auditSignals]) {
    for (const row of rows) checkFlags(out, "observability", row.signalId, row, { ...noCollection, collectionPolicy: "no-collection" });
  }
  return sortRuntimeDiagnosticFindings(out);
}
