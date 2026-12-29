"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { catalog } = require("./driver");
const { pin } = require("./authorization");

const limitations = [
  "Only this exact combined preview was tested. Production review is pending and execution remains disabled.",
  "CSV represents empty, undefined, missing and null cells alike. JSON rejects bigint. CSV preserves formula-like text.",
  "Ordinary inputs and cooperative producers only. An async producer may itself resolve values before returning them.",
  "Observed memory is sampled. The container peak includes previous checks. Timings are descriptive.",
  "The synthetic totals are calculated by the test driver. No application was built or run."
];

function checkGraph(graph) {
  function check(condition) { if (!condition) throw new Error("invalid-guest-graph"); }
  check(graph?.sourceSetId === pin.sourceSetId && graph.recordsLoadedByJson === true && graph.denied === 6 &&
    Array.isArray(graph.loaded) && graph.loaded.length === 3 && Array.isArray(graph.edges) && graph.edges.length === 5);
  for (const { target, contentId, imports } of pin.modules) {
    check(graph.loaded.some(item => same(item, { target, contentId })));
    for (const specifier of imports) {
      const local = specifier === "./records.js" ? pin.modules[0] : null;
      const expected = { importer: target, specifier, resolved: local?.target || specifier, contentId: local?.contentId || null };
      check(graph.edges.some(edge => same(edge, expected)));
    }
  }
}

function totals(rows) {
  const failed = rows.filter(row => row.status === "FAIL").length;
  return { executed: rows.length, passed: rows.length - failed, failed };
}

function summarize(data) {
  checkGraph(data?.graph);
  const planned = catalog();
  if (!Array.isArray(data.results) || data.results.length !== planned.length ||
      !planned.every(({ group, name }, index) => {
        const row = data.results[index];
        return row?.group === group && row.name === name && ["PASS", "FAIL"].includes(row.status) &&
          row.evidence && typeof row.evidence === "object" && !Array.isArray(row.evidence);
      })) throw new Error("invalid-guest-evidence");
  const groups = new Set(planned.map(row => row.group));
  const summary = totals(data.results);
  return { status: summary.failed ? "FAIL" : "PASS", execution: "isolated-test-only", graph: data.graph,
    summary: { planned: planned.length, ...summary, blocked: 0 },
    coverage: Object.fromEntries([...groups].map(group => [group, totals(data.results.filter(row => row.group === group))])),
    results: data.results, limitations };
}

function blocked() {
  const planned = catalog().length;
  return { summary: { planned, executed: 0, passed: 0, failed: 0, blocked: planned }, results: [], limitations };
}

function render(report) {
  const lines = ["Worklog export verification  " + report.status + "  " + report.mode];
  if (report.reason) lines.push("Reason  " + report.reason);
  if (report.identity) lines.push("Pending review  " + report.identity.moduleSetReviewId, report.identity.sourceSetId);
  if (report.environment) lines.push("Linux image  " + report.environment.id,
    "Docker " + report.environment.engine + "  Node " + report.environment.node);
  if (report.preflight) lines.push("Isolation probe  " + JSON.stringify(report.preflight.observed),
    "Enforced limits  " + JSON.stringify(report.preflight.settings.limits));
  if (report.execution) lines.push("Execution  " + report.execution);
  if (report.graph) lines.push("Verified module graph  " + JSON.stringify(report.graph));
  for (const row of report.results || []) {
    const name = row.group ? row.group + "/" + row.name : row.name;
    lines.push(row.status + " " + name + (row.reason ? "  " + row.reason : ""));
    if (row.evidence && Object.keys(row.evidence).length) lines.push("  " + JSON.stringify(row.evidence));
  }
  if (report.summary) lines.push("Totals  " + JSON.stringify(report.summary));
  for (const item of report.cleanup) lines.push("Cleanup  " + item.name + (item.absent ? " removed" : " unconfirmed"));
  if (report.limitations) lines.push(...report.limitations);
  return lines.join("\n");
}

module.exports = { summarize, blocked, render };
