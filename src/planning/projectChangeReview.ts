import { orderedBy } from "./projectIntent.js";
import { createProjectPlan, type ProjectPlan } from "./projectPlan.js";

export type ProjectChangeProposalIssue = {
  code: "missing-file" | "invalid-path" | "multiple-files" | "unknown-planned-file" | "ambiguous-target"
    | "missing-requirement" | "missing-reference" | "unknown-reference" | "duplicate-reference"
    | "inconsistent-project" | "inconsistent-target" | "incomplete-description"
    | "risk-conflict" | "approval-conflict" | "mutation-conflict";
  field: string;
  message: string;
};

type Code = ProjectChangeProposalIssue["code"];

// Recompute the permitted structure from intent only. Never use the reference
// plan to fill a missing row or to supply review text for the selected file.
export function inspectProjectChangePlan(plan: ProjectPlan): ProjectChangeProposalIssue[] {
  const issues: ProjectChangeProposalIssue[] = [];
  function issue(code: Code, field: string, message: string) {
    issues.push({ code, field, message });
  }
  const expected = createProjectPlan(plan?.intent);
  if (!expected.ok) {
    return [{ code: "inconsistent-project", field: "intent", message: "Expected a supported normalized project intent." }];
  }

  function references(field: string, values: readonly string[], required: readonly string[]) {
    if (!Array.isArray(values)) {
      issue("missing-reference", field, "Expected a list of references.");
      return;
    }
    const seen = new Set<string>();
    for (const id of values) {
      if (seen.has(id)) issue("duplicate-reference", field, `Repeated reference '${id}'.`);
      if (!required.includes(id)) issue("unknown-reference", field, `Unexpected reference '${id}'.`);
      seen.add(id);
    }
    for (const id of required) {
      if (!seen.has(id)) issue("missing-reference", field, `Missing reference '${id}'.`);
    }
  }

  function describe(field: string, ...values: string[]) {
    if (!values.length || values.some(value => typeof value !== "string" || !value.trim())) {
      issue("incomplete-description", field, "Supply the missing review details.");
    }
  }

  function compare<T extends object>(field: string, row: T, reference: T, code: Code, fields: (keyof T)[]) {
    for (const key of fields) {
      if (row?.[key] !== reference[key]) {
        issue(code, `${field}.${String(key)}`, `Expected ${String(reference[key])} for this plan.`);
      }
    }
  }

  function rows<T extends object>(field: string, actual: readonly T[], required: readonly T[],
    key: keyof T, inspect: (row: T, reference: T, location: string) => void) {
    const indexed = new Map<string, T>();
    if (Array.isArray(actual)) {
      for (const row of actual as readonly T[]) {
        const id = row?.[key];
        if (typeof id !== "string" || !required.some(item => item[key] === id)) {
          issue("unknown-reference", field, `Unexpected ${String(key)} '${String(id)}'.`);
        } else if (indexed.has(id)) {
          issue("duplicate-reference", field, `Repeated ${String(key)} '${id}'.`);
        } else {
          indexed.set(id, row);
        }
      }
    }
    for (const reference of required) {
      const id = String(reference[key]);
      const row = indexed.get(id);
      if (!row) {
        issue(field === "blueprint.requirements" ? "missing-requirement" : "missing-reference", field, `Missing ${String(key)} '${id}'.`);
      } else {
        inspect(row, reference, `${field}[${id}]`);
      }
    }
  }

  compare("plan", plan, expected, "inconsistent-project", ["ok", "schemaVersion", "title"]);
  compare("intent", plan.intent, expected.intent, "inconsistent-project", ["name", "template", "language", "testing"]);
  references("intent.features", plan.intent.features, expected.intent.features);
  compare("blueprint", plan.blueprint, expected.blueprint, "inconsistent-project", ["title"]);
  rows("blueprint.sections", plan.blueprint?.sections, expected.blueprint.sections, "sectionType", (row, ref, field) => {
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly"]);
    compare(field, row, ref, "approval-conflict", ["status"]);
    if (row.sectionType === "projectIntent") {
      compare(field, row, ref, "inconsistent-project", ["title", "summary"]);
      references(field, row.items, ref.items);
    } else if (row.sectionType === "filePlan") {
      references(field + ".items", row.items, ref.items);
    }
  });
  rows("blueprint.requirements", plan.blueprint?.requirements, expected.blueprint.requirements, "id",
    (row, _, field) => describe(field, row.functional, row.technical, row.acceptance));
  references("blueprint.limitations", plan.blueprint?.limitations, expected.blueprint.limitations);

  const paths = new Set<string>();
  if (Array.isArray(plan.filePlan?.entries)) {
    for (const row of plan.filePlan.entries) {
      if (typeof row?.plannedPath !== "string") continue;
      const key = row.plannedPath.toLowerCase();
      if (paths.has(key)) issue("ambiguous-target", "filePlan.entries", "Several entries name the same file ignoring case.");
      paths.add(key);
    }
  }
  rows("filePlan.entries", plan.filePlan?.entries, expected.filePlan.entries, "plannedPath", (row, ref, field) => {
    compare(field, row, ref, "inconsistent-target", ["fileRole", "fileType", "requirementId"]);
    compare(field, row, ref, "approval-conflict", ["requiresApproval", "generationStatus"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly", "mutationPolicy"]);
    compare(field, row, ref, "risk-conflict", ["riskLevel"]);
    references(field + ".relatedFeatures", row.relatedFeatures, ref.relatedFeatures);
    references(field + ".dependsOn", row.dependsOn, ref.dependsOn);
    describe(field, row.purpose);
  });
  rows("dependencyPlan.entries", plan.dependencyPlan?.entries, expected.dependencyPlan.entries, "packageName", (row, ref, field) => {
    compare(field, row, ref, "inconsistent-target", ["kind", "dependencyType", "versionPolicy"]);
    compare(field, row, ref, "approval-conflict", ["requiresApproval", "blockedReason"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly", "installationPolicy"]);
    compare(field, row, ref, "risk-conflict", ["riskLevel"]);
    references(field + ".requiredBy", row.requiredBy, ref.requiredBy);
    references(field + ".relatedFeatures", row.relatedFeatures, ref.relatedFeatures);
    describe(field, row.purpose);
  });
  rows("validationPlan.checks", plan.validationPlan?.checks, expected.validationPlan.checks, "checkId", (row, ref, field) => {
    compare(field, row, ref, "approval-conflict", ["requiresApproval", "blockedReason"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly", "executionPolicy", "checkType", "commandPreview"]);
    compare(field, row, ref, "risk-conflict", ["riskLevel"]);
    references(field + ".requiredBy", row.requiredBy, ref.requiredBy);
    describe(field, row.purpose, row.expectedSignal);
  });
  rows("riskPlan.risks", plan.riskPlan?.risks, expected.riskPlan.risks, "riskId", (row, ref, field) => {
    compare(field, row, ref, "inconsistent-project", ["title"]);
    compare(field, row, ref, "risk-conflict", ["severity", "riskStatus", "riskType", "likelihood", "affectedPlan", "mitigationPolicy"]);
    compare(field, row, ref, "approval-conflict", ["requiresHumanApproval", "blockedReason"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly"]);
    describe(field, row.description);
    describe(field + ".recommendations", ...(Array.isArray(row.recommendations) ? row.recommendations : []));
  });
  rows("rollbackPlan.steps", plan.rollbackPlan?.steps, expected.rollbackPlan.steps, "stepId", (row, ref, field) => {
    compare(field, row, ref, "inconsistent-project", ["title"]);
    compare(field, row, ref, "approval-conflict", ["requiresHumanApproval", "blockedReason"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly", "executionStatus", "rollbackPolicy", "recoveryPolicy", "stepType", "appliesTo"]);
    compare(field, row, ref, "risk-conflict", ["riskLevel"]);
    describe(field, row.description);
  });
  rows("approvalPlan.gates", plan.approvalPlan?.gates, expected.approvalPlan.gates, "gateId", (row, ref, field) => {
    compare(field, row, ref, "approval-conflict", ["requiresHumanApproval", "blockedReason", "approvalPolicy", "decisionStatus", "gateType"]);
    compare(field, row, ref, "mutation-conflict", ["readonly", "previewOnly"]);
    compare(field, row, ref, "risk-conflict", ["riskLevel"]);
    references(field + ".requiredFor", row.requiredFor, ref.requiredFor);
    describe(field, row.title, row.purpose);
  });

  compare("plan", plan, expected, "mutation-conflict", ["readonly", "previewOnly", "stdoutOnly", "projectGenerationEnabled", "executionAllowed"]);
  compare("metadata", plan.metadata, expected.metadata, "inconsistent-project", ["source", "version", "command", "readonly", "previewOnly"]);
  compare("summary", plan.summary, expected.summary, "approval-conflict", ["pendingApprovals", "blockedItems"]);
  compare("summary.counts", plan.summary?.counts, expected.summary.counts, "inconsistent-project", Object.keys(expected.summary.counts));
  compare("contracts", plan.contracts, expected.contracts, "inconsistent-project", ["version"]);
  compare("filePlan", plan.filePlan, expected.filePlan, "mutation-conflict", ["fileCreationAllowed", "fileWriteAllowed"]);
  compare("dependencyPlan", plan.dependencyPlan, expected.dependencyPlan, "mutation-conflict", ["dependencyInstallationAllowed"]);
  compare("validationPlan", plan.validationPlan, expected.validationPlan, "mutation-conflict", ["validationExecutionAllowed"]);
  compare("approvalPlan", plan.approvalPlan, expected.approvalPlan, "approval-conflict", ["approvalExecutionAllowed", "projectGenerationApproved"]);
  compare("riskPlan", plan.riskPlan, expected.riskPlan, "mutation-conflict", ["riskEnforcementAllowed"]);
  compare("rollbackPlan", plan.rollbackPlan, expected.rollbackPlan, "mutation-conflict", ["rollbackExecutionAllowed", "recoveryExecutionAllowed"]);
  compare("readonlyContract", plan.readonlyContract, expected.readonlyContract, "mutation-conflict",
    Object.keys(expected.readonlyContract) as (keyof ProjectPlan["readonlyContract"])[]);
  for (const key of Object.keys(plan.restrictions ?? {})) {
    if (!Object.hasOwn(expected.restrictions, key)) {
      issue("mutation-conflict", "restrictions." + key, "Unrecognized permission or restriction.");
    }
  }
  for (const key of Object.keys(expected.restrictions) as (keyof ProjectPlan["restrictions"])[]) {
    if (key === "forbiddenActions") references("restrictions.forbiddenActions", plan.restrictions?.[key], expected.restrictions[key]);
    else compare("restrictions", plan.restrictions, expected.restrictions, "mutation-conflict", [key]);
  }
  rows("contracts.mutation", plan.contracts?.mutation, expected.contracts.mutation, "group",
    (row, ref, field) => compare(field, row, ref, "mutation-conflict", ["mutationPolicy", "safePatchRequired"]));
  rows("contracts.inputs", plan.contracts?.inputs, expected.contracts.inputs, "fieldId",
    (row, ref, field) => compare(field, row, ref, "inconsistent-project", ["group", "value"]));
  rows("contracts.outputs", plan.contracts?.outputs, expected.contracts.outputs, "group",
    (row, ref, field) => compare(field, row, ref, "mutation-conflict", ["outputPolicy"]));
  return orderedBy(issues, item => item.field + "\n" + item.code + "\n" + item.message);
}
