"use strict";

const { catalog } = require("./driver");
const { pin } = require("./authorization");

const limitations = [
  "Evidence applies only to the pinned content and measured Linux environment. Production review is pending.",
  "Missing, null, undefined and empty strings share a cell. CSV text cannot preserve all JavaScript types.",
  "Quoted headers and values retain formula-like text. Spreadsheet safety is unverified.",
  "The exporter consumes sync records directly. An async producer may resolve values before returning them.",
  "Only cooperative producers are tested. Cancellation need not settle an indefinitely pending operation.",
  "Memory figures are observations. Container peaks include earlier checks in the same process."
];

function summarize(data) {
  const planned = catalog();
  if (data?.actual !== pin.contentId || !Array.isArray(data.results) || data.results.length !== planned.length ||
      !planned.every(({ group, name }, i) => {
        const row = data.results[i];
        return row?.group === group && row.name === name && ["PASS", "FAIL"].includes(row.status) &&
          row.evidence && typeof row.evidence === "object";
      })) throw new Error("invalid-guest-evidence");
  function totals(rows) {
    const executed = rows.length;
    const failed = rows.filter(row => row.status === "FAIL").length;
    return { executed, passed: executed - failed, failed };
  }
  const summary = totals(data.results);
  const added = row => row.group === "record-consumption";
  return { status: summary.failed ? "FAIL" : "PASS", execution: "isolated-test-only", guestContentId: data.actual,
    summary: { planned: planned.length, ...summary, blocked: 0 },
    coverage: { original: totals(data.results.filter(row => !added(row))), added: totals(data.results.filter(added)) },
    results: data.results, limitations };
}

function blocked() {
  const planned = catalog().length;
  return { summary: { planned, executed: 0, passed: 0, failed: 0, blocked: planned }, results: [], limitations };
}

function render(report) {
  const lines = ["CSV verification  " + report.status + "  " + report.mode];
  if (report.reason) lines.push("Reason  " + report.reason);
  if (report.identity) lines.push(report.identity.generatorId + " " + report.identity.generatorVersion,
    report.identity.contentId, report.identity.sourceByteCount + " UTF-8 bytes, pending review");
  if (report.environment) lines.push("Linux image  " + report.environment.id,
    "Docker " + report.environment.engine + "  Node " + report.environment.node);
  if (report.preflight) lines.push("Isolation probe  " + JSON.stringify(report.preflight.observed),
    "Enforced limits  " + JSON.stringify(report.preflight.settings.limits));
  if (report.execution) lines.push("Execution  " + report.execution);
  for (const row of report.results || []) {
    const name = row.group ? row.group + "/" + row.name : row.name;
    lines.push(row.status + " " + name + (row.reason ? "  " + row.reason : ""));
    if (row.evidence && (row.status !== "PASS" || row.evidence.csv ||
        ["thenables", "record-consumption", "backpressure", "scale", "errors", "cancellation", "runtime"].includes(row.group))) {
      lines.push("  " + JSON.stringify(row.evidence));
    }
  }
  if (report.coverage) lines.push("Original checks  " + JSON.stringify(report.coverage.original),
    "Additional checks  " + JSON.stringify(report.coverage.added));
  if (report.summary) lines.push("Totals  " + JSON.stringify(report.summary));
  for (const item of report.cleanup) lines.push("Cleanup  " + item.name + (item.absent ? " removed" : " unconfirmed"));
  if (report.limitations) lines.push(...report.limitations);
  return lines.join("\n");
}

module.exports = { summarize, blocked, render };
