import { createProjectChangeProposal, type ProjectChangeProposalResult } from "../planning/projectChangeProposal.js";
import { parseProjectOptions, projectOptionHelp } from "./projectOptions.js";
import { renderCliSection } from "./render/cliRenderers.js";

export const projectProposalHelp = [
  "Usage: node dist/cli.js governance project-proposal --name <id> --template <template> --file <path> [options]",
  "",
  "Print a read-only, preview-only single-file proposal to stdout. The target workspace is never inspected.",
  ...projectOptionHelp(true),
  "Examples",
  "  node dist/cli.js governance project-proposal --name worklog --template node-cli --feature csv-export --file src/export/csv.js",
  "  node dist/cli.js governance project-proposal --name portfolio --template static-site --feature gallery --file gallery.html --json",
  "",
  "No source code generation, patch execution, file creation, approval execution or project generation.",
  "The review identifier grants no authority. No input files, output files, commands or runtime activation.",
  "Exit codes: 0 preview or help, 2 invalid arguments or file selection, 1 inconsistent plan."
].join("\n");

export function renderProjectProposal(result: ProjectChangeProposalResult): string {
  if (!result.ok) {
    return [
      "No single-file proposal produced. Generation and execution are disabled.",
      ...result.error.issues.map(issue => `  [${issue.code}] ${"field" in issue ? issue.field : issue.path} - ${issue.message}`),
      "See node dist/cli.js governance project-proposal --help"
    ].join("\n");
  }
  const { project, target, requirements, review, recovery, compatibility } = result;
  return [
    `${project.name} | ${project.template} | ${project.language} | ${project.testing} testing | read-only preview`,
    `Requested features  ${project.features.join(", ") || "none"}`,
    `${target.plannedPath} [${target.fileRole}, ${target.fileType}] - ${target.purpose}`,
    `Proposal ID  ${result.proposalId}`,
    `${compatibility.proposedOperation} | filesystem ${compatibility.filesystemState} | Safe Patch ${compatibility.safePatchCompatibility}`,
    compatibility.reason,
    `${result.reviewStatus} | human approval ${review.approvalStatus} | no execution or file writes`,
    "",
    renderCliSection("Originating requirements", requirements.flatMap(row =>
      [`[${row.id}] ${row.functional}`, `  ${row.technical}`])),
    renderCliSection("Related files", result.relatedFiles.map(row => `${row.relationship} ${row.plannedPath} - ${row.purpose}`)),
    renderCliSection("Planned capabilities", result.dependencies.map(row => `${row.packageName} [${row.kind}] - ${row.purpose}`)),
    renderCliSection("Validation expectations", result.validationExpectations.map(row => {
      const checks = row.relatedCheckFiles.length ? ` [${row.relatedCheckFiles.join(", ")}]` : "";
      return `${row.checkId}${checks} - ${row.expectedSignal}`;
    })),
    renderCliSection("Risks", result.risks.map(row =>
      `[${row.severity}] ${row.riskId} - ${row.description} ${row.mitigations.join(" ")}`)),
    renderCliSection("Human review required", [review.gates.map(row => row.title).join(", "), ...review.rejectionCriteria]),
    renderCliSection("Recovery considerations", [...recovery.steps.map(row => `${row.stepId} - ${row.description}`), recovery.onRejection]),
    renderCliSection("Limitations", result.limitations),
    "No generation, patching, installations, approvals or runtime activation. The identifier grants no authority."
  ].join("\n");
}

export function runProjectProposalCommand(args: readonly string[]) {
  const json = args.some(arg => arg === "--json" || arg.startsWith("--json="));
  const options = args.filter(arg => arg !== "--json");
  if (options.length === 1 && (options[0] === "--help" || options[0] === "-h")) {
    return { exitCode: 0, output: json ? JSON.stringify({ help: projectProposalHelp }) : projectProposalHelp };
  }
  const { plan, file } = parseProjectOptions(args, "project-proposal");
  return formatProjectProposalResult(createProjectChangeProposal(plan, file), json);
}

export function formatProjectProposalResult(result: ProjectChangeProposalResult, json: boolean) {
  return {
    exitCode: result.ok ? 0 : ["INVALID_PROJECT_INTENT", "INVALID_FILE_SELECTION"].includes(result.error.code) ? 2 : 1,
    output: json ? JSON.stringify(result, null, 2) : renderProjectProposal(result)
  };
}
