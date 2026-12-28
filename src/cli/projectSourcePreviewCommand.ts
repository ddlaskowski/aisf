import { createSourceGenerationInput, sourceRestrictions } from "../generation/sourceGenerationInput.js";
import { createGeneratedSourcePreview } from "../generation/sourceGenerationReview.js";
import { createProjectChangeProposal } from "../planning/projectChangeProposal.js";
import { parseProjectOptions } from "./projectOptions.js";
import { renderCliSection } from "./render/cliRenderers.js";

export const projectSourcePreviewHelp = [
  "Usage: node dist/cli.js governance project-source-preview --name <id> --template node-cli --feature csv-export --file src/export/csv.js [options]",
  "",
  "Preview one JavaScript CSV exporter in memory. Read-only, offline, stdout only.",
  "Only node-cli in JavaScript with csv-export and the exact planned path src/export/csv.js is supported.",
  "Other compatible features can be planned. No TypeScript or other file is generated.",
  "",
  "Options",
  "  --feature <id>       Repeat for json-export or local-storage alongside csv-export.",
  "  --language <id>      javascript (the only supported language)",
  "  --testing <level>    standard (default) or extended review expectations",
  "  --json               Print one JSON document, including on invalid input",
  "  --help, -h           Show this help",
  "",
  "Examples",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js --json",
  "",
  "The source is never executed, imported, written to disk or applied. No project, patch or dependency installation.",
  "Human review remains pending. Identifiers grant no approval. No input files or output-file options.",
  "Exit codes: 0 preview or help, 2 invalid request or unsupported target, 1 inconsistent proposal or generation failure."
].join("\n");

function preview(args: readonly string[]) {
  const { plan, file } = parseProjectOptions(args, "project-source-preview");
  const proposal = createProjectChangeProposal(plan, file);
  if (!proposal.ok) return { ...proposal, sourcePreviewEligible: false, restrictions: sourceRestrictions } as const;
  const derived = createSourceGenerationInput(proposal);
  return derived.ok ? createGeneratedSourcePreview(derived.input) : derived;
}

type PreviewResult = ReturnType<typeof preview>;

export function renderProjectSourcePreview(result: PreviewResult): string {
  if (!result.ok) {
    return [
      "No source preview produced.",
      ...result.error.issues.map(issue => `  [${issue.code}] ${"field" in issue ? issue.field : issue.path} - ${issue.message}`),
      "See node dist/cli.js governance project-source-preview --help"
    ].join("\n");
  }
  const { project, review, compatibility } = result;
  return [
    `${project.name} | ${project.template} | ${result.language} | ${result.target}`,
    `Generator  ${result.generatorId} v${result.generatorVersion} | ${result.sourceByteCount} UTF-8 bytes | ${result.sourceLineCount} lines`,
    `Proposal ID  ${result.proposalId}`,
    `Content ID   ${result.contentId}`,
    `Review ID    ${result.reviewId}`,
    `Human review ${review.status} | proposal approval ${result.proposalApprovalStatus} | no execution or file writes`,
    `${compatibility.proposedOperation} | filesystem ${compatibility.filesystemState} | Safe Patch ${compatibility.safePatchCompatibility}`,
    "",
    renderCliSection("Originating requirements", result.requirements.map(row => `[${row.id}] ${row.functional} ${row.technical}`)),
    renderCliSection("Assumptions", review.assumptions),
    renderCliSection("Validation expectations", result.validationExpectations.map(row => `${row.checkId} - ${row.expectedSignal}`)),
    renderCliSection("Risks", result.risks.map(row => `[${row.severity}] ${row.description} ${row.mitigations.join(" ")}`)),
    renderCliSection("Limitations", review.limitations),
    "The preview never loads this module, installs dependencies or applies a patch. Identifiers grant no authority.",
    "",
    `--- BEGIN JAVASCRIPT ${result.target} ---`,
    result.source + "--- END JAVASCRIPT ---"
  ].join("\n");
}

export function formatProjectSourcePreview(result: PreviewResult, json: boolean) {
  const requestErrors = ["INVALID_PROJECT_INTENT", "INVALID_FILE_SELECTION", "UNSUPPORTED_SOURCE_GENERATION"];
  return {
    exitCode: result.ok ? 0 : requestErrors.includes(result.error.code) ? 2 : 1,
    output: json ? JSON.stringify(result, null, 2) : renderProjectSourcePreview(result)
  };
}

export function runProjectSourcePreviewCommand(args: readonly string[]) {
  const json = args.some(arg => arg === "--json" || arg.startsWith("--json="));
  const options = args.filter(arg => arg !== "--json");
  if (options.length === 1 && (options[0] === "--help" || options[0] === "-h")) {
    return { exitCode: 0, output: json ? JSON.stringify({ help: projectSourcePreviewHelp }) : projectSourcePreviewHelp };
  }
  return formatProjectSourcePreview(preview(args), json);
}
