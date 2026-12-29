import { createSourceGenerationInput, sourceRestrictions } from "../generation/sourceGenerationInput.js";
import { createGeneratedSourcePreview } from "../generation/sourceGenerationReview.js";
import { createProjectChangeProposal } from "../planning/projectChangeProposal.js";
import { parseProjectOptions } from "./projectOptions.js";
import { renderCliSection } from "./render/cliRenderers.js";

export const projectSourcePreviewHelp = [
  "Usage: node dist/cli.js governance project-source-preview --name <id> --template node-cli --feature <id> --file <path> [options]",
  "",
  "Preview one planned JavaScript node-cli module. Read-only, offline, stdout only.",
  "  src/export/records.js   csv-export, json-export or both. Projects selected public fields.",
  "  src/export/json.js      json-export. Imports prepareRecords from ./records.js.",
  "  src/export/csv.js       csv-export. Accepts an iterable of records.",
  "  src/worklog/entry.js    Validate entry fields and partial edits.",
  "  src/worklog/session.js  Manage entries in memory, summarize time and export public snapshots.",
  "Worklog requires --feature worklog, csv-export and json-export together without local-storage.",
  "  src/cli.js             Parse commands without a session. Requires worklog-cli and Worklog.",
  "  src/index.js           Dispatch lines against one session. Requires worklog-cli and Worklog.",
  "No TypeScript or other file is generated.",
  "",
  "Options",
  "  --feature <id>       Repeat for csv-export, json-export, local-storage, worklog or worklog-cli.",
  "  --language <id>      javascript (the only supported language)",
  "  --testing <level>    standard (default) or extended review expectations",
  "  --json               Print one JSON document, including on invalid input",
  "  --help, -h           Show this help",
  "",
  "Examples",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js --json",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/records.js --json",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/json.js --json",
  "",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/session.js --json",
  "",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/cli.js --json",
  "  node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/index.js --json",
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
    ...(result.application ? [
      renderCliSection("ESM imports", result.imports?.length ? [...result.imports] : ["None"]),
      renderCliSection("Worklog session", [
        ...("protocol" in result.application
          ? ["One session per main call. Private notes have no CLI command. No storage or authentication.",
            "One JSON reply per line. Maximum 4096 input code units and 16384 response bytes before LF."]
          : ["Session memory only. Private notes are available for editing without authentication."]),
        "Public export fields in order  " + result.application.exportColumns
      ])
    ] : []),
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
