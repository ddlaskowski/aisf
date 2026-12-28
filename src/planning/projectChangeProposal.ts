import { reviewIdentity } from "./reviewIdentity.js";
import { CONTROLLED_GENERATION_DISABLED, CONTROLLED_RUNTIME_DISABLED } from "../governance/governanceInvariants.js";
import { inspectProjectChangePlan, type ProjectChangeProposalIssue } from "./projectChangeReview.js";
import { isCanonicalProjectPath } from "./projectFiles.js";
import { orderedBy } from "./projectIntent.js";
import type { ProjectPlan, ProjectPlanResult } from "./projectPlan.js";

type PlannedFile = ProjectPlan["filePlan"]["entries"][number];
export type SafePatchCompatibility = "supported" | "conditional" | "unsupported" | "unknown";

// Descriptive capability only. These names do not dispatch to the editor.
export function safePatchCompatibility(operation: string): SafePatchCompatibility {
  switch (operation) {
    case "replace":
    case "insertAfter":
    case "appendSafe":
      return "supported";
    case "modify-existing-file":
      return "conditional";
    case "create-file":
    case "replace-file":
    case "delete-file":
    case "insertBefore":
    case "multi-file":
      return "unsupported";
    default:
      return "unknown";
  }
}

const preview = { schemaVersion: 1, readonly: true, previewOnly: true, stdoutOnly: true } as const;

export function projectProposalRestrictions() {
  return {
    ...CONTROLLED_GENERATION_DISABLED, ...CONTROLLED_RUNTIME_DISABLED,
    executionAllowed: false, commandExecutionAllowed: false, sourceGenerationAllowed: false,
    automaticApprovalAllowed: false, approvalPersistenceAllowed: false,
    rollbackExecutionAllowed: false, recoveryExecutionAllowed: false,
    singleFileMutationOnly: true, safePatchEngineOnly: true
  } as const;
}

type ProposalError = Extract<ProjectPlanResult, { ok: false }>["error"] | {
  code: "INVALID_FILE_SELECTION" | "INCONSISTENT_PROJECT_PLAN";
  issues: ProjectChangeProposalIssue[];
};

function rejected(error: ProposalError) {
  return { ...preview, ok: false as const, reviewStatus: "blocked" as const, error, restrictions: projectProposalRestrictions() };
}

function selectionError(code: ProjectChangeProposalIssue["code"], message: string) {
  return rejected({ code: "INVALID_FILE_SELECTION", issues: [{ code, field: "file", message }] });
}

// Creation is forbidden by the controlled contract. The Safe Patch requirement
// applies to any otherwise eligible modification, never as a way to create.
function compatibility(plan: ProjectPlan) {
  const proposedOperation = "create-file";
  // inspectProjectChangePlan has verified presence, uniqueness and policy.
  const boundary = plan.contracts.mutation.find(row => row.group === "safePatchBoundary")!;
  const creation = plan.contracts.mutation.find(row => row.group === "fileCreation")!;
  return {
    proposedOperation,
    filesystemState: "unknown", filesystemStateVerified: false,
    creationPolicy: creation.mutationPolicy,
    safePatchRequired: boundary.safePatchRequired,
    safePatchCompatibility: safePatchCompatibility(proposedOperation),
    reason: "Safe Patch transforms existing text and cannot create files. An existing target needs separate review."
  } as const;
}

function describeChange(plan: ProjectPlan, file: PlannedFile) {
  const { intent, blueprint, filePlan, dependencyPlan, validationPlan, riskPlan, approvalPlan, rollbackPlan } = plan;
  const { plannedPath, fileRole, fileType, requirementId, relatedFeatures, mutationPolicy, purpose } = file;
  const origins = new Set<string>([requirementId, ...relatedFeatures]);
  const requirements = orderedBy(blueprint.requirements.filter(row => origins.has(row.id)), row => row.id)
    .map(({ id, functional, technical, acceptance }) => ({ id, functional, technical, acceptance }));

  const neighbors = orderedBy(filePlan.entries.filter(row =>
    file.dependsOn.includes(row.plannedPath) || row.dependsOn.includes(plannedPath)), row => row.plannedPath);
  const relatedFiles = neighbors.map(row => ({
    plannedPath: row.plannedPath, fileRole: row.fileRole, purpose: row.purpose,
    relationship: file.dependsOn.includes(row.plannedPath) ? "depends-on" : "used-by"
  }));

  // Capabilities are linked to requirements, not inferred imports. The compiler
  // check is keyed by the config path, and toolchain risks are project-wide.
  const toolchain = intent.language === "typescript" && (plannedPath.endsWith(".ts") || plannedPath === "tsconfig.json");
  const dependencies = orderedBy(dependencyPlan.entries.filter(row =>
    row.requiredBy.some(id => origins.has(id)) || (toolchain && row.kind === "package")), row => row.packageName)
    .map(({ packageName, kind, dependencyType, purpose, requiredBy, installationPolicy, versionPolicy }) => ({
      packageName, kind, dependencyType, purpose, requiredBy: [...requiredBy].sort(), installationPolicy, versionPolicy
    }));
  // A checklist can cite a page outside its primary requirement. Preserve this
  // direct evidence without turning the checklist into a second target.
  const checkFiles = neighbors.filter(row => row.fileRole === "test" && row.dependsOn.includes(plannedPath));
  const validationExpectations = orderedBy(validationPlan.checks, row => row.checkId).flatMap(check => {
    const { checkId, checkType, requiredBy, expectedSignal, executionPolicy, purpose } = check;
    const relatedCheckFiles = checkFiles.filter(row => requiredBy.includes(row.requirementId)).map(row => row.plannedPath);
    const direct = requiredBy.some(id => origins.has(id) || id === plannedPath || (toolchain && id === "tsconfig.json"));
    if (!direct && !relatedCheckFiles.length) return [];
    return [{ checkId, checkType, requiredBy: [...requiredBy].sort(), relatedCheckFiles, purpose, expectedSignal, executionPolicy }];
  });

  // v14.5 assigns risk-<requirement> and recover-<requirement>. Select actual
  // entries after validation, including a separate toolchain pair when needed.
  const reviewIds = [...origins, ...(toolchain ? ["toolchain"] : [])];
  const risks = orderedBy(riskPlan.risks, row => row.riskId).flatMap(row => {
    const id = reviewIds.find(id => row.riskId === "risk-" + id);
    if (!id) return [];
    return [{
      riskId: row.riskId, requirementId: id === "toolchain" ? null : id, affectedPlan: row.affectedPlan,
      severity: row.severity, likelihood: row.likelihood, description: row.description, mitigations: [...row.recommendations].sort()
    }];
  });
  const steps = orderedBy(rollbackPlan.steps, row => row.stepId).flatMap(row => {
    const id = reviewIds.find(id => row.stepId === "recover-" + id);
    if (!id) return [];
    return [{
      stepId: row.stepId, requirementId: id === "toolchain" ? null : id, appliesTo: row.appliesTo,
      description: row.description, executionStatus: row.executionStatus, recoveryPolicy: row.recoveryPolicy
    }];
  });
  const reviewedIds = new Set([
    ...origins, plannedPath, ...dependencies.map(row => row.packageName), ...validationExpectations.map(row => row.checkId),
    ...risks.map(row => row.riskId), ...steps.map(row => row.stepId)
  ]);
  const gates = orderedBy(approvalPlan.gates, row => row.gateId)
    .map(({ gateId, title, purpose, approvalPolicy, decisionStatus, requiredFor }) => ({
      gateId, title, purpose, approvalPolicy, decisionStatus,
      requiredFor: requiredFor.filter(id => reviewedIds.has(id)).sort()
    }));

  return {
    ...preview, ok: true as const, proposalStatus: "preview" as const, reviewStatus: "review-ready" as const,
    project: { ...intent, features: [...intent.features].sort() },
    target: { plannedPath, fileRole, fileType, requirementId, relatedFeatures: [...relatedFeatures].sort(), mutationPolicy, purpose },
    requirements, relatedFiles, dependencies, validationExpectations, risks,
    nonGoals: [
      "Changing related files or expanding the agreed scope.",
      "Generating source, applying patches, installing dependencies or running validation."
    ],
    review: {
      humanReviewRequired: true as const, approvalStatus: "pending-preview" as const, gates,
      rejectionCriteria: [
        "Reject scope or responsibilities that do not match the listed requirements.",
        "Reject unclear acceptance criteria, missing mitigations or a recovery plan without an owner.",
        "Reject any request to treat this preview as permission to write or execute."
      ]
    },
    recovery: {
      steps, onRejection: "Leave the workspace unchanged. Revise the requirements and compare a new preview before review."
    },
    compatibility: compatibility(plan), restrictions: projectProposalRestrictions(),
    limitations: [
      ...[...blueprint.limitations].sort().map(text => "Project context. " + text),
      "Paths and file relationships are planned. No target workspace was inspected.",
      "Capabilities describe requirements and toolchain choices. Actual file imports are unknown.",
      "Checks and recovery steps describe future review. No validation evidence or approval was collected."
    ]
  };
}

type ReviewContent = ReturnType<typeof describeChange>;
export type ProjectChangeProposal = ReviewContent & { proposalId: string };

export function projectChangeProposalId(proposal: ReviewContent): string {
  const { schemaVersion, readonly, previewOnly, stdoutOnly, proposalStatus, reviewStatus, project, target, requirements,
    relatedFiles, dependencies, validationExpectations, risks, nonGoals, review, recovery, compatibility, restrictions, limitations } = proposal;
  return reviewIdentity("aisf/project-change-proposal/v1", {
    schemaVersion, readonly, previewOnly, stdoutOnly, proposalStatus, reviewStatus, project, target, requirements,
    relatedFiles, dependencies, validationExpectations, risks, nonGoals, review, recovery, compatibility, restrictions, limitations
  });
}

export function createProjectChangeProposal(plan: ProjectPlanResult, plannedPath: unknown) {
  if (plan?.ok === false) {
    if (Array.isArray(plan.error?.issues) && plan.error.issues.length) return rejected(plan.error);
    return rejected({
      code: "INCONSISTENT_PROJECT_PLAN",
      issues: [{ code: "inconsistent-project", field: "ok", message: "A failed plan must identify its planning issues." }]
    });
  }
  if (plannedPath == null || plannedPath === "") return selectionError("missing-file", "Select one planned file with --file.");
  if (Array.isArray(plannedPath)) return selectionError("multiple-files", "Select exactly one planned file.");
  if (!isCanonicalProjectPath(plannedPath) || !plannedPath.slice(plannedPath.lastIndexOf("/") + 1).includes(".")) {
    return selectionError("invalid-path", "Use an exact relative file path with forward slashes from project-plan.");
  }
  const issues = inspectProjectChangePlan(plan);
  if (issues.length) return rejected({ code: "INCONSISTENT_PROJECT_PLAN", issues });

  const file = plan.filePlan.entries.find(row => row.plannedPath === plannedPath);
  if (!file) return selectionError("unknown-planned-file", "No exact match. Check the template, features, language and case in project-plan.");
  const content = describeChange(plan, file);
  return { ...content, proposalId: projectChangeProposalId(content) };
}

export type ProjectChangeProposalResult = ReturnType<typeof createProjectChangeProposal>;
