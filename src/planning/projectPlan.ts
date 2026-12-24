import type { ControlledProjectGenerationContractBundle } from "../governance/controlledProjectGenerationContractBundle.js";
import type { ControlledProjectGenerationInputGroup } from "../governance/controlledProjectGenerationInputContract.js";
import { buildControlledProjectGenerationContractBundlePreview } from "../governance/controlledRuntimeModels.js";
import { createReadonlyGovernanceArtifact } from "../governance/governanceArtifactFactory.js";
import { CONTROLLED_GENERATION_DISABLED, CONTROLLED_RUNTIME_DISABLED } from "../governance/governanceInvariants.js";
import {
  createPlanBundleApprovalPlanSection, createPlanBundleBlueprintSection, createPlanBundleDependencyPlanSection,
  createPlanBundleFilePlanSection, createPlanBundleRiskPlanSection, createPlanBundleRollbackPlanSection,
  createPlanBundleValidationPlanSection, createProjectGenerationPlanBundlePreview
} from "../governance/projectGenerationPlanBundlePreview.js";
import { createProjectBlueprintFromIntent, planningMetadata } from "./projectBlueprint.js";
import { createDependencyPlanFromBlueprint } from "./projectDependencies.js";
import { createFilePlanFromBlueprint, type PlannedFileIssue } from "./projectFiles.js";
import { normalizeProjectIntent, orderedBy, projectTemplates, type ProjectIntent, type ProjectIntentIssue } from "./projectIntent.js";
import { createProjectReviews } from "./projectReviews.js";

const preview = {
  schemaVersion: 1, readonly: true, previewOnly: true, stdoutOnly: true,
  projectGenerationEnabled: CONTROLLED_GENERATION_DISABLED.projectGenerationEnabled,
  executionAllowed: CONTROLLED_RUNTIME_DISABLED.runtimeExecutionAllowed
} as const;

export function invalidProjectIntent(issues: ProjectIntentIssue[]) {
  return { ...preview, ok: false as const, error: { code: "INVALID_PROJECT_INTENT", issues } };
}

function invalidFilePlan(issues: PlannedFileIssue[]) {
  return { ...preview, ok: false as const, error: { code: "INVALID_FILE_PLAN", issues } };
}

function contractReferences(intent: ProjectIntent, contracts: ControlledProjectGenerationContractBundle) {
  const values: Partial<Record<ControlledProjectGenerationInputGroup, string>> = {
    projectIntent: "explicit-user-intent",
    projectType: projectTemplates[intent.template].projectType,
    targetStack: intent.template === "static-site" ? "static-html" : intent.language === "typescript" ? "typescript" : "node",
    governanceContext: "readonly-contract"
  };
  const inputs = contracts.inputContract.fields.flatMap(field => {
    const value = values[field.group] ?? field.defaultValue;
    if (value === null) return [];
    if (!field.allowedValues.includes(value)) throw new Error(`Incompatible v12 input mapping for ${field.group}`);
    return [{ fieldId: field.fieldId, group: field.group, value }];
  });
  const outputs = contracts.outputContract.fields
    .filter(field => field.group !== "markdownPreviewOutput" && field.group !== "auditPreviewOutput")
    .map(({ group, outputPolicy }) => ({ group, outputPolicy }));
  const mutation = contracts.mutationBoundaryContract.boundaries
    .filter(row => ["safePatchBoundary", "multiFileMutationBoundary", "fileCreation", "fileModification"].includes(row.group))
    .map(({ group, mutationPolicy, safePatchRequired }) => ({ group, mutationPolicy, safePatchRequired }));
  return {
    version: contracts.metadata.version, inputs: orderedBy(inputs, row => row.fieldId),
    outputs: orderedBy(outputs, row => row.group), mutation: orderedBy(mutation, row => row.group)
  };
}

export function createProjectPlan(input: unknown) {
  const normalized = normalizeProjectIntent(input);
  if (!normalized.ok) return invalidProjectIntent(normalized.issues);
  const { intent } = normalized;
  const blueprint = createProjectBlueprintFromIntent(intent);
  const files = createFilePlanFromBlueprint(blueprint);
  if (files.issues.length) return invalidFilePlan(files.issues);
  const dependencies = createDependencyPlanFromBlueprint(blueprint);
  const contracts = buildControlledProjectGenerationContractBundlePreview();
  const { validationPlan, approvalPlan, riskPlan, rollbackPlan } = createProjectReviews(
    blueprint, files, dependencies, contracts.approvalBoundaryContract
  );
  const bundle = createProjectGenerationPlanBundlePreview({
    title: `${intent.name} project plan`, metadata: planningMetadata,
    sections: [
      createPlanBundleBlueprintSection(blueprint), createPlanBundleFilePlanSection(files),
      createPlanBundleDependencyPlanSection(dependencies), createPlanBundleValidationPlanSection(validationPlan),
      createPlanBundleApprovalPlanSection(approvalPlan), createPlanBundleRiskPlanSection(riskPlan),
      createPlanBundleRollbackPlanSection(rollbackPlan)
    ]
  });
  const artifact = createReadonlyGovernanceArtifact({
    artifactType: "preview", metadata: planningMetadata,
    summary: `${intent.name} (${intent.template}) proposes ${files.entries.length} files and ${validationPlan.checks.length} check${validationPlan.checks.length === 1 ? "" : "s"}. All ${approvalPlan.gates.length} reviews are pending.`,
    warnings: [
      ...normalized.issues.map(issue => issue.message), ...blueprint.limitations,
      "Project generation and execution are disabled. No files, commands or approvals are applied."
    ],
    recommendations: [
      { type: "review", message: `Confirm ${intent.name} requirements, file roles and acceptance criteria with the owner.` },
      ...riskPlan.risks.map(risk => ({ type: "review" as const, message: risk.recommendations[0] }))
    ]
  });

  // Keep the useful v11 entries and counts. Legacy advisory readiness scores
  // are not evidence that a requested project can be built or executed.
  return {
    ...preview, ok: true as const, title: bundle.title, metadata: artifact.metadata,
    intent,
    blueprint: {
      title: blueprint.title, sections: blueprint.sections,
      requirements: blueprint.requirements.map(({ id, functional, technical, acceptance }) => ({ id, functional, technical, acceptance })),
      limitations: blueprint.limitations
    },
    filePlan: { entries: files.entries, fileWriteAllowed: files.fileWriteAllowed, fileCreationAllowed: files.fileCreationAllowed },
    dependencyPlan: { entries: dependencies.entries, dependencyInstallationAllowed: dependencies.dependencyInstallationAllowed },
    validationPlan: { checks: validationPlan.checks, validationExecutionAllowed: validationPlan.validationExecutionAllowed },
    approvalPlan: { gates: approvalPlan.gates, approvalExecutionAllowed: approvalPlan.approvalExecutionAllowed, projectGenerationApproved: approvalPlan.projectGenerationApproved },
    riskPlan: { risks: riskPlan.risks, riskEnforcementAllowed: riskPlan.riskEnforcementAllowed },
    rollbackPlan: { steps: rollbackPlan.steps, rollbackExecutionAllowed: rollbackPlan.rollbackExecutionAllowed, recoveryExecutionAllowed: rollbackPlan.recoveryExecutionAllowed },
    summary: {
      description: artifact.summary,
      counts: Object.fromEntries(bundle.sections.map(row => [row.sectionType, row.entryCount])),
      pendingApprovals: approvalPlan.gates.filter(row => row.decisionStatus === "pending-preview").length,
      blockedItems: bundle.summary.totalBlockedCount
    },
    warnings: [...artifact.warnings].sort(), recommendations: orderedBy(artifact.recommendations, row => row.message),
    contracts: contractReferences(intent, contracts),
    readonlyContract: artifact.readonlyContract,
    restrictions: {
      ...CONTROLLED_RUNTIME_DISABLED, ...CONTROLLED_GENERATION_DISABLED,
      commandExecutionAllowed: contracts.commandExecutionAllowed,
      approvalPersistenceAllowed: contracts.approvalPersistenceAllowed,
      projectGenerationApproved: contracts.projectGenerationApproved,
      mutationExpansionAllowed: contracts.mutationExpansionAllowed,
      autonomousGenerationAllowed: contracts.autonomousGenerationAllowed,
      scaffoldGenerationEnabled: contracts.scaffoldGenerationEnabled,
      rollbackExecutionAllowed: contracts.rollbackExecutionAllowed, recoveryExecutionAllowed: contracts.recoveryExecutionAllowed,
      bundleWriteAllowed: bundle.bundleWriteAllowed, bundleExecutionAllowed: bundle.bundleExecutionAllowed,
      manualApprovalRequired: approvalPlan.gates.every(gate => gate.requiresHumanApproval),
      autoApprovalAllowed: contracts.approvalBoundaryContract.boundaries.some(row => row.autoApprovalAllowed),
      singleFileMutationOnly: contracts.mutationBoundaryContract.boundaries.some(row =>
        row.group === "multiFileMutationBoundary" && row.mutationPolicy === "forbidden"),
      safePatchEngineOnly: artifact.readonlyContract.safePatchEngineOnly,
      forbiddenActions: [...contracts.forbiddenActions].sort()
    }
  };
}

export type ProjectPlanResult = ReturnType<typeof createProjectPlan>;
export type ProjectPlan = Extract<ProjectPlanResult, { ok: true }>;
