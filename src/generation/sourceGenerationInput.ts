import { isDeepStrictEqual, types } from "node:util";
import {
  createProjectChangeProposal, projectProposalRestrictions, type ProjectChangeProposal
} from "../planning/projectChangeProposal.js";
import { createProjectPlan } from "../planning/projectPlan.js";

const csvPath = "src/export/csv.js";
const recordsPath = "src/export/records.js";
const jsonPath = "src/export/json.js";
const entryPath = "src/worklog/entry.js";
const sessionPath = "src/worklog/session.js";
const commandPath = "src/cli.js";
const mainPath = "src/index.js";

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

// A caller may supply a cloned projection. Don't invoke getters, accept
// hidden metadata or follow a proxy while reconstructing its origin.
export function isPreviewData(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value !== "object") return typeof value !== "function" && typeof value !== "symbol";
  if (types.isProxy(value) || ancestors.has(value)) return false;
  const array = Array.isArray(value);
  if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)) return false;
  ancestors.add(value);
  for (const key of Reflect.ownKeys(value)) {
    if (array && key === "length") continue;
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !field?.enumerable || !Object.hasOwn(field, "value")
        || !isPreviewData(field.value, ancestors)) return false;
  }
  ancestors.delete(value);
  return true;
}

// The order is part of each source manifest. CSV takes prepared rows through
// its public interface. Only JSON imports records directly among the exporters.
export const exportModules = freezePreview([
  { target: recordsPath, generatorId: "node-cli-export-records", generatorVersion: "1.0.0",
    imports: [], preparedBy: null },
  { target: jsonPath, generatorId: "node-cli-json-exporter", generatorVersion: "1.0.0",
    imports: ["node:buffer", "node:stream", "./records.js"], preparedBy: null },
  { target: csvPath, generatorId: "node-cli-csv-exporter", generatorVersion: "1.0.1",
    imports: ["node:buffer", "node:stream"], preparedBy: recordsPath }
] as const);

export const worklogModules = freezePreview([
  { target: entryPath, generatorId: "node-cli-worklog-entry", generatorVersion: "1.0.0",
    imports: [], preparedBy: null },
  { target: sessionPath, generatorId: "node-cli-worklog-session", generatorVersion: "1.0.0",
    imports: ["./entry.js", "../export/records.js", "../export/csv.js", "../export/json.js"], preparedBy: null },
  ...exportModules
] as const);

export const worklogCliModules = freezePreview([
  { target: commandPath, generatorId: "node-cli-worklog-command", generatorVersion: "1.0.0",
    imports: [], preparedBy: null },
  { target: mainPath, generatorId: "node-cli-worklog-main", generatorVersion: "1.0.0",
    imports: ["node:buffer", "./cli.js", "./worklog/session.js"], preparedBy: null },
  ...worklogModules
] as const);

export const worklogContract = Object.freeze({
  storage: "session-memory-only", privateNote: "editing-only",
  exportColumns: "date,project,minutes,description", authentication: false
} as const);

export const worklogCliContract = Object.freeze({
  ...worklogContract, protocol: "one-json-reply-per-line", maxCommandCodeUnits: 4096,
  maxFieldCodeUnits: 1024, maxReplyBytesBeforeLf: 16384, privateCommands: false, session: "one-per-main"
} as const);

function unsupportedTarget(worklog = false, interactive = false) {
  if (interactive) return sourceFailure("UNSUPPORTED_SOURCE_GENERATION", "unsupported-generator-target", "file",
    "Select src/cli.js, src/index.js or one of the five planned Worklog core modules.");
  return sourceFailure("UNSUPPORTED_SOURCE_GENERATION", "unsupported-generator-target", "file",
    worklog ? "Select entry.js or session.js under src/worklog, or records.js, csv.js or json.js under src/export."
      : "Select a planned JavaScript node-cli export module under src/export (records.js, csv.js or json.js).");
}

function moduleInput(proposal: ProjectChangeProposal) {
  const { project, target, requirements, dependencies, relatedFiles, validationExpectations, risks, review, compatibility } = proposal;
  const { template, language, features } = project;
  if (template !== "node-cli") return unsupportedTarget();
  if (language !== "javascript") {
    return sourceFailure("UNSUPPORTED_SOURCE_GENERATION", "unsupported-implementation-language", "language",
      "Export module previews support JavaScript only. The original proposal remains available.");
  }
  const worklog = features.includes("worklog");
  const interactive = features.includes("worklog-cli");
  const modules = interactive ? worklogCliModules : worklog ? worklogModules : exportModules;
  const spec = modules.find(item => item.target === target.plannedPath);
  if (!spec) return unsupportedTarget(worklog, interactive);
  const { generatorId, generatorVersion, imports } = spec;
  const linked = (file: string, relation: "depends-on" | "used-by") =>
    relatedFiles.some(row => row.plannedPath === file && row.relationship === relation && row.fileRole === (file === mainPath ? "entrypoint" : "source"));
  const dependency = (name: string, id: string) =>
    dependencies.some(row => row.packageName === name && row.requiredBy.some(origin => origin === id));

  // Capabilities describe a requirement. The import list describes code.
  const formats = features.filter(id => id === "csv-export" || id === "json-export");
  let origins: string[], linksMatch: boolean;
  switch (spec.target) {
    case commandPath:
      origins = ["worklog-cli"];
      linksMatch = linked(mainPath, "used-by") && !relatedFiles.some(row => row.relationship === "depends-on");
      break;
    case mainPath:
      origins = ["node-cli", "worklog", "worklog-cli"];
      linksMatch = linked(commandPath, "depends-on") && linked(sessionPath, "depends-on") && dependency("node:buffer", "node-cli");
      break;
    case entryPath:
      origins = ["worklog"];
      linksMatch = linked(sessionPath, "used-by");
      break;
    case sessionPath:
      origins = ["worklog", "csv-export", "json-export"];
      linksMatch = [entryPath, recordsPath, csvPath, jsonPath].every(file => linked(file, "depends-on"));
      break;
    case recordsPath:
      origins = ["node-cli", ...formats];
      linksMatch = formats.length > 0 && formats.every(id => linked(id === "csv-export" ? csvPath : jsonPath, "used-by"));
      break;
    case csvPath:
    case jsonPath:
      origins = [spec.target === csvPath ? "csv-export" : "json-export"];
      linksMatch = linked(recordsPath, "depends-on");
      break;
  }
  if (origins.length !== requirements.length || !origins.every(id => requirements.some(row => row.id === id))) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "missing-requirement", "requirements",
      "Each module needs its originating requirements.");
  }
  if (target.fileRole !== (spec.target === mainPath ? "entrypoint" : "source")
      || target.fileType !== "javascript" || target.mutationPolicy !== "no-write"
      || (origins.includes("worklog-cli") && !dependency("JSON", "worklog-cli"))
      || target.requirementId !== origins[0] || !linksMatch
      || proposal.reviewStatus !== "review-ready" || !review.humanReviewRequired || review.approvalStatus !== "pending-preview"
      || compatibility.proposedOperation !== "create-file" || compatibility.creationPolicy !== "forbidden"
      || compatibility.filesystemState !== "unknown" || compatibility.safePatchCompatibility !== "unsupported"
      || (origins.includes("worklog") && !dependency("Map", "worklog"))
      || (origins.includes("csv-export") && !dependency("node:stream", "csv-export"))
      || (origins.includes("json-export") && (!dependency("node:stream", "json-export") || !dependency("JSON", "json-export")))
      || !origins.every(id => validationExpectations.some(row => row.checkId === "check-" + id)
        && risks.some(row => row.riskId === "risk-" + id))) {
    return sourceFailure("INVALID_SOURCE_PROPOSAL", "inconsistent-proposal", "target",
      "The calculated proposal no longer matches the reviewed module contract.");
  }
  const input = freezePreview({
    schemaVersion: 1, generatorId, generatorVersion,
    proposalId: proposal.proposalId, proposalApprovalStatus: review.approvalStatus,
    project: { ...project, template, language }, target: target.plannedPath, fileRole: target.fileRole,
    responsibility: target.purpose,
    ...(worklog ? { application: interactive ? worklogCliContract : worklogContract, imports } : {}),
    compatibility, requirements, relatedFiles, dependencies, validationExpectations, risks, restrictions: sourceRestrictions
  } as const);
  return { ok: true, input } as const;
}

export type SourceGenerationInput = Extract<ReturnType<typeof moduleInput>, { ok: true }>["input"];

export function createSourceGenerationInput(proposal: ProjectChangeProposal) {
  if (!isPreviewData(proposal) || !proposal?.ok || !proposal.project || !proposal.target?.plannedPath || !proposal.review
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
  return moduleInput(expected);
}

// The input can cross an in-memory API boundary or be cloned. Recheck the
// complete projection and use only freshly derived data at the point of use.
// The frozen CSV generator uses the original single-argument call. Other
// generators must explicitly name their contract to prevent cross-dispatch.
export function validateSourceGenerationInput(
  input: SourceGenerationInput, generatorId: SourceGenerationInput["generatorId"] = "node-cli-csv-exporter"
) {
  if (!isPreviewData(input)) return invalidGenerationInput();
  const proposal = createProjectChangeProposal(createProjectPlan(input?.project), input?.target);
  if (proposal.ok) {
    const expected = moduleInput(proposal);
    if (expected.ok && expected.input.generatorId === generatorId && isDeepStrictEqual(input, expected.input)) return expected;
  }
  return invalidGenerationInput();
}

export function invalidGenerationInput() {
  return sourceFailure("INVALID_SOURCE_GENERATION_INPUT", "invalid-generation-input", "input",
    "The generation input must match a verified proposal and the current generator.");
}
