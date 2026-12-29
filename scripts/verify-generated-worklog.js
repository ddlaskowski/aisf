"use strict";

const { parse, request } = require("./verification/generated-worklog/authorization");

const help = [
  "Usage: node scripts/verify-generated-worklog.js <option> [--json]",
  "  --help                Show this help (also the default).",
  "  --self-test           Test the verifier without Docker or generated execution.",
  "  --probe-isolation     Run trusted Docker probes and timeout cleanup only.",
  "  --run-pinned-session  Test only the pinned five-module Worklog session in isolated Linux containers.",
  "  --json                Print one JSON document.",
  "Requires an existing local image. No pull, input files, digest overrides or project writes.",
  "Exit codes: 0 pass or help, 1 failed checks, 2 invalid request or blocked verification."
].join("\n");

async function main(args) {
  const mode = parse(args);
  const report = { schemaVersion: 1, mode, status: "NOT_RUN", cleanup: [] };
  if (mode === "help") return { ...report, help };
  if (mode === "invalid") return { ...report, status: "BLOCKED", reason: "invalid-options" };
  try {
    if (mode === "self-test") {
      Object.assign(report, require("./verification/generated-worklog/self-test").run());
    } else if (mode === "probe") {
      await require("./verification/generated-csv/container").sessionCampaign(report);
      report.status = "PASS";
    } else {
      await request(args, async identity => {
        report.identity = identity;
        const data = await require("./verification/generated-csv/container").sessionCampaign(report, identity);
        Object.assign(report, require("./verification/generated-worklog/report").summarize(data));
      });
    }
  } catch (error) {
    report.status = "BLOCKED";
    report.reason = /^[a-z][a-zA-Z0-9-]{0,60}$/.test(error?.message) ? error.message : "verification-unavailable";
    if (mode === "run") Object.assign(report, require("./verification/generated-worklog/report").blocked());
  }
  return report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  main(args).then(result => {
    process.exitCode = { PASS: 0, FAIL: 1, BLOCKED: 2, NOT_RUN: 0 }[result.status];
    console.log(json ? JSON.stringify(result) : result.help || require("./verification/generated-worklog/report").render(result));
  }).catch(() => {
    process.exitCode = 2;
    console.log(json ? '{"schemaVersion":1,"status":"BLOCKED","reason":"internal-error"}' : "BLOCKED internal-error");
  });
}
