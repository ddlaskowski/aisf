"use strict";

const { consume } = require("./authorization");
const { pin } = require("./contract");
const { loadApplication } = require("./graph");
const { readCsv } = require("../generated-csv/fixtures");
const validationCases = require("./validation");
const sessionCases = require("./session");
const summaryCases = require("./summary");
const exportCases = require("./exports");
const demonstration = require("./demonstration");
const scaleCases = require("./scale");

// This independent oracle uses exact bigint arithmetic and null-prototype
// buckets. Its input is a trusted fixture, never the application's group output.
function reference(rows) {
  const dates = Object.create(null), projects = Object.create(null);
  let minutes = 0n;
  for (const row of rows) {
    const n = BigInt(row.minutes);
    minutes += n;
    dates[row.date] = (dates[row.date] || 0n) + n;
    projects[row.project] = (projects[row.project] || 0n) + n;
  }
  function groups(bucket, field) {
    return Object.entries(bucket).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([name, value]) => ({ [field]: name, minutes: Number(value) }));
  }
  return {
    count: rows.length, totalMinutes: Number(minutes),
    totalTime: String(minutes / 60n) + ":" + String(100n + minutes % 60n).slice(1),
    byDate: groups(dates, "date"), byProject: groups(projects, "project")
  };
}

// Host registration builds a catalog only. Tests and generated functions
// meet exclusively in the isolated guest after source and graph checks.
function register(api = {}, isolation) {
  const cases = [];
  const add = (group, name, test, timeout = 5000) => cases.push({ group, name, test, timeout });
  const same = require("node:util").isDeepStrictEqual;
  const turn = require("node:timers/promises").setImmediate;
  const hash = () => require("node:crypto").createHash("sha256");
  function check(condition, reason) {
    if (!condition) throw new Error(reason);
  }
  function rejects(action, Type, message) {
    let error;
    try { action(); } catch (caught) { error = caught; }
    check(error instanceof Type && (!message || error.message === message), "unexpected-rejection");
    return error;
  }
  function summary(app, expected) {
    const value = app.summary();
    check(same(value, reference(expected)), "summary-disagreement");
    check(value.count === app.list().length && Number.isSafeInteger(value.totalMinutes), "summary-count");
    for (const group of [value.byDate, value.byProject]) {
      check(group.every(row => Number.isSafeInteger(row.minutes)) &&
        group.reduce((n, row) => n + row.minutes, 0) === value.totalMinutes, "inconsistent-groups");
    }
    return value;
  }
  const input = (overrides = {}) => ({ date: "2026-12-01", project: "Oslo Apartment", minutes: 480, ...overrides });
  const stored = app => app.list().map(row => ({ ...app.getForEdit(row.id) }));
  const columns = ["date", "project", "minutes", "description"];
  const project = ({ date, project, minutes, description = "" }) => ({ date, project, minutes, description });

  // Small fixtures only. Larger cases use incremental hashing and counting.
  async function complete(stream) {
    check(stream instanceof require("node:stream").Readable && !stream.readableObjectMode, "readable-bytes");
    const chunks = [];
    let size = 0, ends = 0, closes = 0;
    stream.on("end", () => { ends++; });
    stream.on("close", () => { closes++; });
    for await (const chunk of stream) {
      size += chunk.length;
      check(Buffer.isBuffer(chunk) && size <= 32768, "small-fixture-limit");
      chunks.push(chunk);
    }
    check(ends === 1 && closes === 1 && stream.closed && stream.readableEnded, "incomplete-stream");
    return Buffer.concat(chunks);
  }
  async function inspectExport(format, stream, expected) {
    const bytes = await complete(stream);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    check(!text.startsWith("\uFEFF") && !/privateNote|PRIVATE-/.test(text), "private-output");
    let rows;
    if (format === "csv") {
      const [header, ...fields] = readCsv(bytes);
      check(same(header, columns), "csv-header");
      rows = fields.map(([date, project, minutes, description]) => {
        check(/^[1-9]\d*$/.test(minutes), "csv-integer");
        return { date, project, minutes: Number(minutes), description };
      });
    } else {
      check(text.startsWith("[") && text.endsWith("]\n"), "json-format");
      rows = JSON.parse(text);
      check(Array.isArray(rows) && rows.every(r => same(Object.keys(r), columns)), "json-columns");
    }
    check(same(rows, expected.map(project)), "public-projection");
    const total = rows.reduce((n, row) => n + row.minutes, 0);
    check(total === reference(expected).totalMinutes, "export-time");
    return { text, bytes: bytes.length, count: rows.length, totalMinutes: total };
  }
  const tools = { ...api, add, same, check, rejects, input, stored, project, summary, reference,
    complete, inspectExport, turn, hash, isolation };
  validationCases(tools);
  sessionCases(tools);
  summaryCases(tools);
  exportCases(tools);
  demonstration(tools);
  scaleCases(tools);
  return cases;
}

function catalog() {
  return [...register().map(({ group, name }) => ({ group, name })), { group: "cleanup", name: "settled" }];
}

async function exercise(isolation, encoded, allowed) {
  let unhandled = 0;
  process.on("unhandledRejection", () => { unhandled++; });
  const api = await loadApplication(encoded, allowed);
  const turn = require("node:timers/promises").setImmediate;
  const resources = () => process.getActiveResourcesInfo().filter(type => !["PipeWrap", "TTYWrap"].includes(type));
  await turn();
  const before = resources(), results = [];
  for (const { group, name, test, timeout } of register(api, isolation)) {
    const evidence = {};
    let timer;
    try {
      await Promise.race([
        Promise.resolve().then(() => test(evidence)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("case-timeout")), timeout); })
      ]);
      results.push({ group, name, status: "PASS", evidence });
    } catch (error) {
      const reason = /^[a-z][a-zA-Z0-9-]{0,60}$/.test(error?.message) ? error.message : "unexpected-error";
      results.push({ group, name, status: "FAIL", reason, evidence });
    } finally { clearTimeout(timer); }
  }
  await turn();
  await turn();
  const remaining = resources();
  for (const type of before) {
    const i = remaining.indexOf(type);
    if (i !== -1) remaining.splice(i, 1);
  }
  const settled = !unhandled && !remaining.length;
  results.push({ group: "cleanup", name: "settled", status: settled ? "PASS" : "FAIL",
    reason: settled ? undefined : "pending-resources", evidence: { unhandled, before, remaining } });
  return { isolation, graph: api.graph, results };
}

function program(ticket) {
  const payload = consume(ticket);
  const functions = [loadApplication, readCsv, reference, validationCases, sessionCases, summaryCases, exportCases,
    demonstration, scaleCases, register, exercise];
  return "async isolation => {\n" + functions.map(fn => fn.toString()).join("\n") +
    "\nreturn exercise(isolation," + JSON.stringify(payload) + "," + JSON.stringify(pin) + ");\n}";
}

module.exports = { catalog, program };
