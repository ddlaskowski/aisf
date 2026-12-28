import { isDeepStrictEqual } from "node:util";
import {
  createProjectChangeProposal, projectProposalRestrictions, type ProjectChangeProposal
} from "../planning/projectChangeProposal.js";
import { createProjectPlan } from "../planning/projectPlan.js";

const csvPath = "src/export/csv.js";

// Proposal construction itself never generates source. This separate preview
// inherits its prohibitions on mutations, execution, persistence and approvals.
const { sourceGenerationAllowed: _proposalOnly, ...boundary } = projectProposalRestrictions();
export const sourceRestrictions = Object.freeze({
  ...boundary, generatedSourceExecutionAllowed: false, patchApplicationAllowed: false,
  networkAccessAllowed: false, aiProviderCallsAllowed: false
} as const);

export type SourceGenerationIssue = {
  readonly code: "unsupported-generator-target" | "unsupported-implementation-language" | "missing-requirement"
    | "incomplete-proposal" | "inconsistent-proposal" | "invalid-proposal-id" | "invalid-generation-input"
    | "invalid-generated-source";
  readonly field: string;
  readonly message: string;
};

export function sourceFailure(
  code: "INVALID_SOURCE_PROPOSAL" | "UNSUPPORTED_SOURCE_GENERATION" | "INVALID_SOURCE_GENERATION_INPUT" | "SOURCE_GENERATION_FAILED",
  issue: SourceGenerationIssue["code"], field: string, message: string
) {
  return {
    schemaVersion: 1, ok: false, readonly: true, previewOnly: true, stdoutOnly: true,
    sourcePreviewEligible: false, reviewStatus: "blocked", restrictions: sourceRestrictions,
    error: { code, issues: [{ code: issue, field, message }] }
  } as const;
}

export type SourceGenerationFailure = ReturnType<typeof sourceFailure>;
export type Immutable<T> = { readonly [K in keyof T]: Immutable<T[K]> };

// Only freeze fresh, acyclic, planner-owned data. Never freeze the caller's proposal.
export function freezePreview<T extends object>(value: T): Immutable<T> {
  for (const child of Object.values(value)) {
    if (child && typeof child === "object" && !Object.isFrozen(child)) freezePreview(child);
  }
  return Object.freeze(value) as Immutable<T>;
}

function unsupportedTarget() {
  return sourceFailure("UNSUPPORTED_SOURCE_GENERATION", "unsupported-generator-target", "file",
    "Only node-cli with csv-export and the exact planned path src/export/csv.js has a source preview.");
}

function csvInput(proposal: ProjectChangeProposal) {
  const { project, target, requirements, dependencies, relatedFiles, validationExpectations, risks, review, compatibility } = proposal;
  const { template, language } = project;
  if (template !== "node-cli") return unsupportedTarget();
  if (language !== "javascript") {
    return sourceFailure("UNSUPPORTED_SOURCE_GENERATION", "unsupported-implementation-language", "language",
      "The CSV source preview supports JavaScript only. The original proposal remains available.");
  }
  if (target.plannedPath !== csvPath) return unsupportedTarget();
  if (!project.features.includes("csv-export") || target.requirementId !== "csv-export"
      || !requirements.some(row => row.id === "csv-export")) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "missing-requirement", "requirements",
      "The CSV exporter requires the originating csv-export requirement.");
  }
  if (target.fileRole !== "source" || target.fileType !== "javascript" || target.mutationPolicy !== "no-write"
      || proposal.reviewStatus !== "review-ready" || !review.humanReviewRequired || review.approvalStatus !== "pending-preview"
      || compatibility.proposedOperation !== "create-file" || compatibility.creationPolicy !== "forbidden"
      || !dependencies.some(row => row.packageName === "node:stream" && row.requiredBy.includes("csv-export"))
      || !validationExpectations.some(row => row.checkId === "check-csv-export")
      || !risks.some(row => row.riskId === "risk-csv-export")) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "inconsistent-proposal", "target",
      "The calculated proposal no longer matches the reviewed CSV generator contract.");
  }
  const input = freezePreview({
    schemaVersion: 1, generatorId: "node-cli-csv-exporter", generatorVersion: "1.0.1",
    proposalId: proposal.proposalId, proposalApprovalStatus: review.approvalStatus,
    project: { ...project, template, language }, target: target.plannedPath, fileRole: target.fileRole,
    responsibility: target.purpose,
    compatibility, requirements, relatedFiles, dependencies, validationExpectations, risks, restrictions: sourceRestrictions
  } as const);
  return { ok: true, input } as const;
}

export type SourceGenerationInput = Extract<ReturnType<typeof csvInput>, { ok: true }>["input"];

export function createSourceGenerationInput(proposal: ProjectChangeProposal) {
  if (!proposal?.ok || !proposal.project || !proposal.target?.plannedPath || !proposal.review
      || !proposal.compatibility || !proposal.restrictions || !Array.isArray(proposal.validationExpectations)
      || !Array.isArray(proposal.risks) || !Array.isArray(proposal.relatedFiles) || !Array.isArray(proposal.dependencies)) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "incomplete-proposal", "proposal",
      "Supply a complete, successful single-file proposal.");
  }
  if (!Array.isArray(proposal.requirements) || !proposal.requirements.length
      || (proposal.target.plannedPath === csvPath && !proposal.requirements.some(row => row?.id === "csv-export"))) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "missing-requirement", "requirements",
      "The originating requirement is missing from this proposal.");
  }

  // Rebuild with the real planner and canonical proposal ID. Checking only a
  // caller's hash would accept modified responsibilities and rehashed approvals.
  const expected = createProjectChangeProposal(createProjectPlan(proposal.project), proposal.target.plannedPath);
  if (!expected.ok) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "inconsistent-proposal", "project",
      "The project and target do not produce a valid planned proposal.");
  }
  if (proposal.proposalId !== expected.proposalId) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "invalid-proposal-id", "proposalId",
      "The proposal identifier does not match the calculated project and target.");
  }
  if (!isDeepStrictEqual(proposal, expected)) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "inconsistent-proposal", "proposal",
      "Proposal data differs from the verified plan. Request a fresh proposal.");
  }
  return csvInput(expected);
}

// The input can cross an in-memory API boundary or be cloned. Recheck the
// complete projection and use only freshly derived data at the point of use.
export function validateSourceGenerationInput(input: SourceGenerationInput) {
  const proposal = createProjectChangeProposal(createProjectPlan(input?.project), input?.target);
  if (proposal.ok) {
    const expected = csvInput(proposal);
    if (expected.ok && isDeepStrictEqual(input, expected.input)) return expected;
  }
  return sourceFailure("INVALID_SOURCE_GENERATION_INPUT", "invalid-generation-input", "input",
    "The generation input must match a verified CSV proposal and the current generator.");
}
