import { runProjectPlanCommand } from "./projectPlanCommand.js";
import { runProjectProposalCommand } from "./projectProposalCommand.js";
import { runProjectSourcePreviewCommand } from "./projectSourcePreviewCommand.js";
import { inspectControlledRuntime } from "../governance/controlledRuntimeConsistency.js";
import type { ControlledRuntimeDiagnosticsPreview } from "../governance/controlledRuntimeDiagnosticsPreview.js";
import { renderCliSection, renderReadonlyNotice } from "./render/cliRenderers.js";

export function renderRuntimeDiagnostics(preview: ControlledRuntimeDiagnosticsPreview): string {
  const { summary, checks, findings } = preview;
  return [
    preview.title,
    preview.scope,
    `${summary.totalChecks} checks, ${summary.blockedChecks} blocked, ${summary.structuralFindings} structural findings, ${summary.exampleFindings} examples.`,
    renderCliSection("Checks", checks.map(check =>
      `${check.category} - ${check.description}${check.blockedReason === null ? "" : " Blocked: " + check.blockedReason}`)),
    renderCliSection("Findings", findings.map(item =>
      `[${item.kind}] ${item.severity} ${item.findingId} - ${item.explanation} ${item.recommendedCorrection}`)),
    "Project generation and execution are disabled. No events, logs, traces or metrics are produced.",
    renderReadonlyNotice()
  ].join("\n");
}

const diagnosticsHelp = [
  "Usage: node dist/cli.js governance controlled-runtime-diagnostics [--json]",
  "Inspect v12 contracts and v13 architecture definitions in memory.",
  "Read-only, stdout-only preview. No live observations, activation, execution or project generation.",
  "  --json      Print one JSON document",
  "  --help, -h  Show help"
].join("\n");

export function runPreviewCommand(args: readonly string[]): { output: string; exitCode: number } | undefined {
  if (args[0] !== "governance") return;
  const options = args.slice(2);
  if (args[1] === "project-plan") return runProjectPlanCommand(options);
  if (args[1] === "project-proposal") return runProjectProposalCommand(options);
  if (args[1] === "project-source-preview") return runProjectSourcePreviewCommand(options);
  if (args[1] === "controlled-runtime-diagnostics") {
    const json = options.includes("--json");
    if (options.some(arg => !["--json", "--help", "-h"].includes(arg))) {
      const error = "Expected only --json, --help or -h for controlled-runtime-diagnostics.";
      return { output: json ? JSON.stringify({ error }) : error, exitCode: 1 };
    }
    if (options.includes("--help") || options.includes("-h")) {
      return { output: json ? JSON.stringify({ help: diagnosticsHelp }) : diagnosticsHelp, exitCode: 0 };
    }
    const { diagnostics } = inspectControlledRuntime();
    return { output: json ? JSON.stringify(diagnostics, null, 2) : renderRuntimeDiagnostics(diagnostics), exitCode: 0 };
  }
}
