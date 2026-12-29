"use strict";

const { consume, pin } = require("./authorization");
const { loadWorklog } = require("./graph");
const { readCsv } = require("../generated-csv/fixtures");
const recordsCases = require("./records");
const jsonCases = require("./json");
const streamingCases = require("./streaming");
const worklogCases = require("./worklog");

// Registration on the host builds only names and callbacks. Only the guest
// invokes a callback, after checking the bytes and observing actual ESM edges.
function register(exports = {}, isolation) {
  const cases = [];
  const add = (group, name, test, timeout = 5000) => cases.push({ group, name, test, timeout });
  function check(condition, reason) {
    if (!condition) throw new Error(reason);
  }
  const same = require("node:util").isDeepStrictEqual;
  const turn = require("node:timers/promises").setImmediate;
  const hash = () => require("node:crypto").createHash("sha256");

  // Only for bounded, small fixtures. Neither parsing nor verification relies
  // on the number, order of delivery events per row or size of chunks.
  function observe(stream) {
    check(stream instanceof require("node:stream").Readable && !stream.readableObjectMode, "readable-bytes");
    return new Promise((resolve, reject) => {
      const chunks = [];
      let error, errors = 0, ends = 0, size = 0;
      stream.on("error", err => { error = err; errors++; });
      stream.on("end", () => { ends++; });
      stream.once("close", () => resolve({ bytes: Buffer.concat(chunks), error, errors, ends, closed: stream.closed }));
      stream.on("data", chunk => {
        if (!Buffer.isBuffer(chunk) || (size += chunk.length) > 32768) {
          stream.destroy();
          reject(new Error("small-fixture-limit"));
        } else chunks.push(chunk);
      });
    });
  }
  async function complete(stream) {
    const result = await observe(stream);
    check(!result.errors && result.ends === 1 && result.closed, "expected-successful-stream");
    return result.bytes;
  }
  async function jsonSuccess(stream, expected, evidence, capture = false) {
    const bytes = await complete(stream);
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    check(bytes.equals(Buffer.from(expected, "utf8")), "unexpected-json-bytes");
    check(text.startsWith("[") && text.endsWith("]\n"), "json-framing");
    if (capture) evidence.output = text;
    const rows = JSON.parse(text);
    check(Array.isArray(rows) && same(rows, JSON.parse(expected)), "json-parse");
    Object.assign(evidence, { bytes: bytes.length, rows: rows.length });
    return rows;
  }
  async function failed(stream, prefix, evidence, marker) {
    const { bytes, errors, ends, error, closed } = await observe(stream);
    Object.assign(evidence, { partial: bytes.toString("utf8"), error: error?.name, errors, ends, closed });
    check(errors === 1 && !ends && closed, "false-success");
    check(marker ? error === marker : error instanceof TypeError, "wrong-stream-error");
    check(bytes.equals(Buffer.from(prefix)) && !evidence.partial.endsWith("]\n"), "unexpected-partial");
  }
  async function gather(records) {
    const rows = [];
    for await (const row of records) {
      check(rows.length < 32 && Object.getPrototypeOf(row) === null, "projected-record");
      rows.push(row);
    }
    return rows;
  }
  const api = { ...exports, add, check, same, gather, turn, hash, observe, complete, jsonSuccess, failed, readCsv, isolation };
  recordsCases(api);
  jsonCases(api);
  streamingCases(api);
  worklogCases(api);
  return cases;
}

function catalog() {
  return [...register().map(({ group, name }) => ({ group, name })), { group: "runtime", name: "settled" }];
}

async function exercise(isolation, encoded, allowed) {
  let unhandled = 0;
  process.on("unhandledRejection", () => { unhandled++; });
  const api = await loadWorklog(encoded, allowed);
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
    const index = remaining.indexOf(type);
    if (index >= 0) remaining.splice(index, 1);
  }
  const settled = !unhandled && !remaining.length;
  results.push({ group: "runtime", name: "settled", status: settled ? "PASS" : "FAIL",
    reason: settled ? undefined : "pending-resources", evidence: { unhandled, before, remaining } });
  return { isolation, graph: api.graph, results };
}

function program(ticket) {
  const payload = consume(ticket);
  const functions = [loadWorklog, readCsv, recordsCases, jsonCases, streamingCases, worklogCases, register, exercise];
  return "async isolation => {\n" + functions.map(fn => fn.toString()).join("\n") +
    "\nreturn exercise(isolation," + JSON.stringify(payload) + "," + JSON.stringify(pin) + ");\n}";
}

module.exports = { catalog, program };
