import type { ProjectPlanResult } from "../planning/projectPlan.js";
import { parseProjectOptions, projectOptionHelp } from "./projectOptions.js";
import { renderCliSection, renderCliWarnings } from "./render/cliRenderers.js";

export const projectPlanHelp = [
  "Usage: node dist/cli.js governance project-plan --name <id> --template <template> [options]",
  "",
  "Print a deterministic, read-only project plan to stdout. Project generation and execution are disabled.",
  ...projectOptionHelp(),
  "Examples",
  "  node dist/cli.js governance project-plan --name worklog --template node-cli --feature csv-export",
  "  node dist/cli.js governance project-plan --name portfolio --template static-site --feature gallery --json",
  "",
  "Human review is required. No file input, writes, installations, command execution or approvals.",
  "Exit codes: 0 plan or help, 2 invalid requirements, 1 inconsistent file plan."
].join("\n");

export function renderProjectPlan(result: ProjectPlanResult): string {
  if (!result.ok) {
    return [
      "No project plan produced. Project generation and execution are disabled.",
      ...result.error.issues.map(issue => `  [${issue.code}] ${"field" in issue ? issue.field : issue.path} - ${issue.message}`),
      "See node dist/cli.js governance project-plan --help"
    ].join("\n");
  }
  const { intent, blueprint, summary } = result;
  const architecture = blueprint.sections.find(section => section.sectionType === "architecture");
  return [
    `${result.title} | read-only preview`,
    summary.description,
    `Language: ${intent.language} | Testing: ${intent.testing} | Features: ${intent.features.join(", ") || "none"}`,
    "Project generation and execution are disabled. This plan only describes proposed work.",
    "",
    renderCliSection("Blueprint", [
      architecture?.summary ?? blueprint.title,
      ...blueprint.requirements.flatMap(row => [`[${row.id}] ${row.functional}`, `  ${row.technical}`])
    ]),
    renderCliSection("Proposed files (no writes)", result.filePlan.entries.map(row =>
      `${row.plannedPath} [${row.fileRole}, ${row.riskLevel} risk] - ${row.purpose}`)),
    renderCliSection("Dependencies (no installation)", result.dependencyPlan.entries.map(row =>
      `${row.packageName} [${row.kind}] - ${row.purpose}`)),
    renderCliSection("Validation (not run)", result.validationPlan.checks.map(row => `${row.checkId} - ${row.expectedSignal}`)),
    renderCliSection("Required human reviews", result.approvalPlan.gates.map(row => `[pending] ${row.title} - ${row.purpose}`)),
    renderCliSection("Risks", result.riskPlan.risks.map(row => `[${row.severity}] ${row.riskId} - ${row.description}`)),
    renderCliSection("Rollback and recovery (not executed)", result.rollbackPlan.steps.map(row => `${row.stepId} - ${row.description}`)),
    renderCliWarnings(result.warnings),
    renderCliSection("Recommendations", result.recommendations.map(row => row.message)),
    "No automatic approvals or runtime activation. Any future patch proposal must stay within the single-file Safe Patch Engine boundary."
  ].join("\n");
}

export function runProjectPlanCommand(args: readonly string[]) {
  const json = args.some(arg => arg === "--json" || arg.startsWith("--json="));
  const options = args.filter(arg => arg !== "--json");
  if (options.length === 1 && (options[0] === "--help" || options[0] === "-h")) {
    return { exitCode: 0, output: json ? JSON.stringify({ help: projectPlanHelp }) : projectPlanHelp };
  }
  const { plan: result } = parseProjectOptions(args, "project-plan");
  return {
    exitCode: result.ok ? 0 : result.error.code === "INVALID_PROJECT_INTENT" ? 2 : 1,
    output: json ? JSON.stringify(result, null, 2) : renderProjectPlan(result)
  };
}
