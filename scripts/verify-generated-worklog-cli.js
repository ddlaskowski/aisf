"use strict";

const { parse, request } = require("./verification/generated-worklog-cli/authorization");

const help = [
  "Usage: node scripts/verify-generated-worklog-cli.js <option> [--json]",
  "  --help             Show help (default). No generated execution.",
  "  --self-test        Check the verifier without Docker or generated execution.",
  "  --probe-isolation  Run trusted isolation and timeout cleanup probes only.",
  "  --run-pinned-cli   Verify the exact isolated seven-module application.",
  "  --interactive      Open one bounded terminal for synthetic data only. Use alone.",
  "  --json             Print one report for non-interactive options.",
  "The demo requires the local pinned image and desktop-linux. No files or overrides.",
  "Use help inside the session. Exit with exit, EOF or Ctrl+C. Nothing is saved.",
  "Exit codes: 0 pass or help, 1 failed assertions, 2 blocked, 130 interrupted."
].join("\n");

async function main(args) {
  const mode = parse(args);
  const report = { schemaVersion: 1, mode, status: "NOT_RUN", execution: "none", cleanup: [] };
  if (mode === "help") return { ...report, help };
  if (mode === "invalid") return { ...report, status: "BLOCKED", reason: "invalid-options" };
  try {
    if (mode === "self-test") {
      Object.assign(report, require("./verification/generated-worklog-cli/self-test").run());
    } else if (mode === "probe") {
      await require("./verification/generated-csv/container").sessionCampaign(report);
      report.status = "PASS";
    } else {
      await request(args, async ticket => {
        report.identity = ticket;
        const data = await require("./verification/generated-csv/container").cliCampaign(report, ticket);
        if (mode === "interactive") report.status = "PASS";
        else Object.assign(report, data);
      });
    }
  } catch (error) {
    report.status = "BLOCKED";
    // Never echo user input, native diagnostics, environment, stack or paths.
    report.reason = /^[a-z][a-z-]{0,60}$/.test(error?.message) ? error.message : "verification-unavailable";
  }
  return report;
}

function render(report) {
  if (report.help) return report.help;
  if (report.mode === "interactive") {
    if (report.status === "PASS") return "";
    const message = {
      interrupted: "Interrupted.",
      "session-timeout": "Session lifetime reached.",
      "idle-timeout": "Idle limit reached.",
      "frame-limit": "Command too long.",
      "transport-limit": "Input limit reached.",
      "cleanup-unconfirmed": "Could not confirm container cleanup."
    }[report.reason];
    return "\n" + (message || "Isolated demonstration unavailable or connection lost.") +
      (report.cleanup.length && report.cleanup.every(item => item.absent) ? " Session closed." : "");
  }
  const counts = report.summary;
  return [report.status, report.mode, report.reason,
    counts && (counts.passed + "/" + counts.executed + " checks passed")].filter(Boolean).join(" ");
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  process.stdout.on("error", () => { process.exitCode = 2; });
  main(args).then(result => {
    process.exitCode = result.reason === "interrupted" ? 130 :
      { PASS: 0, FAIL: 1, BLOCKED: 2, NOT_RUN: 0 }[result.status];
    const output = json ? JSON.stringify(result) : render(result);
    if (output && process.stdout.writable) console.log(output);
  }).catch(() => {
    process.exitCode = 2;
    if (process.stdout.writable) console.log(json ? '{"status":"BLOCKED","reason":"internal-error"}' : "BLOCKED");
  });
}

module.exports = { main };
