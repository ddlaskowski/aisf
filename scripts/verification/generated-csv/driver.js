"use strict";

const { pin, consume } = require("./authorization");
const { fixtures, readCsv } = require("./fixtures");
const functional = require("./functional");
const edgeCases = require("./edge-cases");
const streaming = require("./streaming");
const recordConsumption = require("./record-consumption");

// Registration only builds the fixed test list. No generated function exists on
// the host. Callbacks are invoked exclusively by the guest below.
function register(create, isolation) {
  const cases = [];
  function add(group, name, test, timeout = 5000) {
    cases.push({ group, name, test, timeout });
  }
  function check(ok, reason) {
    if (!ok) throw new Error(reason);
  }
  function observe(stream) {
    check(stream instanceof require("node:stream").Readable && !stream.readableObjectMode, "readable-bytes");
    return new Promise((resolve, reject) => {
      const chunks = [];
      let error, errors = 0, ended = false, size = 0;
      stream.on("error", err => { error = err; errors++; });
      stream.once("end", () => { ended = true; });
      stream.once("close", () => resolve({ bytes: Buffer.concat(chunks), error, errors, ended, closed: stream.closed }));
      stream.on("data", chunk => {
        if (!Buffer.isBuffer(chunk) || (size += chunk.length) > 16384) {
          stream.destroy();
          reject(new Error("small-fixture-limit"));
        } else chunks.push(chunk);
      });
    });
  }
  async function complete(stream) {
    const { bytes, error, ended, closed } = await observe(stream);
    check(!error && ended && closed, "expected-successful-stream");
    return bytes;
  }
  const api = { add, create, isolation, check, complete, observe, fixtures, readCsv };
  functional(api);
  edgeCases(api);
  streaming(api);
  recordConsumption(api);
  return cases;
}

function catalog() {
  return [...register().map(({ group, name }) => ({ group, name })), { group: "runtime", name: "settled" }];
}

// This function is included verbatim in the trusted guest program. It is not
// exported or called on the host. A failing guest probe never reaches it.
async function exercise(isolation, encoded, contentId, byteCount) {
  const turn = require("node:timers/promises").setImmediate;
  const bytes = Buffer.from(encoded, "base64");
  const actual = "sha256:" + require("node:crypto").createHash("sha256").update(bytes).digest("hex");
  if (actual !== contentId || bytes.length !== byteCount || bytes.toString("base64") !== encoded ||
      process.platform !== "linux" || process.getuid() !== 1000 || process.env.HOSTNAME !== "aisf-csv") {
    return { blocked: "probe-payload" };
  }
  let unhandled = 0;
  process.on("unhandledRejection", () => { unhandled++; });
  const module = await import("data:text/javascript;base64," + encoded);
  const { createCsvStream } = module;
  if (typeof createCsvStream !== "function" || Object.keys(module).length !== 1) throw new Error("export");
  const results = [];
  const resources = () => process.getActiveResourcesInfo().filter(type => !["PipeWrap", "TTYWrap"].includes(type));
  await turn();
  const before = resources();
  for (const { group, name, test, timeout } of register(createCsvStream, isolation)) {
    const evidence = {};
    let timer;
    try {
      await Promise.race([
        Promise.resolve().then(() => test(evidence)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("case-timeout")), timeout); })
      ]);
      results.push({ group, name, status: "PASS", evidence });
    } catch (error) {
      // Only fixed assertion labels are useful. Never serialize a data-URL stack.
      const reason = /^[a-zA-Z0-9-]{1,60}$/.test(error?.message) ? error.message : "unexpected-error";
      results.push({ group, name, status: "FAIL", reason, evidence });
    } finally { clearTimeout(timer); }
  }
  await turn();
  await turn();
  const after = resources();
  const remaining = [...after];
  for (const type of before) {
    const index = remaining.indexOf(type);
    if (index >= 0) remaining.splice(index, 1);
  }
  const settled = !unhandled && !remaining.length;
  results.push({ group: "runtime", name: "settled", status: settled ? "PASS" : "FAIL",
    reason: settled ? undefined : "pending-resources", evidence: { unhandled, before, after, remaining } });
  return { isolation, actual, results };
}

// Node reads a fixed test program via attached stdin. Only quoted base64 data
// from the one-shot verifier can occupy the payload position. There is no eval,
// input path, script parameter, command construction from a preview or temp file.
function program(identity) {
  const encoded = consume(identity);
  const functions = [fixtures, readCsv, functional, edgeCases, streaming, recordConsumption, register, exercise];
  return "async isolation => {\n" + functions.map(fn => fn.toString()).join("\n") +
    "\nreturn exercise(isolation," + JSON.stringify(encoded) + "," +
    JSON.stringify(pin.contentId) + "," + pin.sourceByteCount + ");\n}";
}

module.exports = { catalog, program };
