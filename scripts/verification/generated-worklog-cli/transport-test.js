"use strict";

// Trusted stream doubles only. No generated source, Docker or child runner.
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough, Readable, Writable } = require("node:stream");
const { setImmediate: tick } = require("node:timers/promises");
const { lines, command, reply, write } = require("./frames");
const { attach } = require("./transport");
const { pin } = require("./contract");
const { parserTests } = require("./parser");
const { limits, image } = require("../generated-csv/isolation");

function sampleGraph() {
  const modules = pin.modules;
  return { sourceSetId: pin.sourceSetId, entryLoaded: true, denied: 24,
    loaded: [1, 0, 3, 2, 4, 6, 5].map(i => ({ target: modules[i].target, contentId: modules[i].contentId })),
    edges: modules.flatMap(m => m.imports.map(specifier => {
      const file = modules.find(row => row.target.endsWith("/" + specifier.split("/").pop()));
      return { importer: m.target, specifier, resolved: file?.target || specifier, contentId: file?.contentId || null };
    })) };
}

async function decoder() {
  async function collect(input, terminal = true, max = 12288, total = 65536) {
    const results = [];
    for await (const row of lines(Readable.from(input), max, total, terminal)) results.push(row);
    return results;
  }
  const bytes = Buffer.from("Łódź\r\nå😃\n\nsummary");
  for (let i = 0; i <= bytes.length; i++) {
    assert.deepEqual(await collect([bytes.subarray(0, i), bytes.subarray(i)]), ["Łódź", "å😃", "", "summary"]);
  }
  assert.deepEqual(await collect(Array.from(bytes, b => Buffer.from([b]))), ["Łódź", "å😃", "", "summary"]);
  assert.deepEqual(await collect([]), []);
  const max = "界".repeat(4096);
  assert.deepEqual(await collect([Buffer.from(max + "\r"), Buffer.from("\n")]), [max]);
  assert.deepEqual(await collect([command("Łódź")], false), ['"Łódź"']);
  await assert.rejects(collect([Buffer.from(max + "a")]), /frame-limit/);
  await assert.rejects(collect([Buffer.from("a\nb\nc\n")], true, 5, 5), /transport-limit/);
  await assert.rejects(collect([Buffer.from([0xd0])]));
  await assert.rejects(collect([Buffer.from([0xf0, 0x80, 0x80, 0x80])]));
  await assert.rejects(collect([Buffer.from("help")], false), /truncated-frame/);
  await assert.rejects(collect([Buffer.from([3])]), /interrupted/);
  let release, resolved = false;
  const sink = new Writable({ highWaterMark: 1, write(bytes, enc, done) { release = done; } });
  const slow = write(sink, "summary\n").then(() => { resolved = true; });
  await tick();
  assert.equal(resolved, false);
  release();
  await slow;
  assert.equal(resolved, true);
  sink.end();
  await assert.rejects(write(sink, "x"), /closed-output/);
}

async function session(fault) {
  const child = new EventEmitter(), controller = new AbortController();
  const entry = { stage: "reference" }, isolation = { node: image.node };
  const report = { preflight: { observed: isolation } };
  const hello = { stage: "bootstrap", isolation };
  const ready = { stage: "ready", pid: 7, graph: sampleGraph(), parser: parserTests().map(() => true) };
  child.exitCode = null;
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = () => {
    if (child.exitCode === null) {
      child.exitCode = 137;
      child.stdout.end();
      child.emit("close", 137);
    }
  };
  if (fault === "graph") ready.graph.edges.pop();
  if (fault === "parser") ready.parser.push(true);
  if (fault === "isolation") hello.isolation = { node: "wrong" };
  const writes = [];
  child.stdin.on("data", data => {
    writes.push(data.toString());
    if (writes.length === 1) child.stdout.write(JSON.stringify(ready) + "\n");
    else if (fault === "interrupt") controller.abort();
    else if (fault === "disconnect") child.kill();
    else if (fault === "stderr") child.stderr.write(Buffer.alloc(limits.stderrBytes + 1));
    else if (fault === "oversize") child.stdout.write("x".repeat(16385) + "\n");
    else if (fault === "malformed") child.stdout.write("invalid\n");
    else if (fault === "timeout") return;
    else {
      child.stdout.write('{"ok":true,"data":[]}\n');
      if (fault === "extra") child.stdout.write("{}\n");
    }
  });
  child.stdin.on("end", () => {
    child.stdout.end();
    child.exitCode = fault === "exit" ? 9 : 0;
    child.emit("close", child.exitCode);
  });
  const campaign = {
    async exercise(stage, channel) {
      const result = await channel.exchange("list");
      assert.deepEqual(result.value, reply('{"ok":true,"data":[]}'));
      return "eof";
    }
  };
  const started = attach(child, controller.signal, { ...limits, wallSeconds: fault === "timeout" ? 0.1 : 5 },
    ["metadata-only"], entry, report, campaign);
  child.stdout.write(JSON.stringify(hello) + "\n");
  const failures = {
    graph: "invalid-guest-graph", parser: "invalid-parser-report", isolation: "invalid-isolation",
    interrupt: "interrupted", disconnect: "connection-lost", stderr: "stderr-limit", oversize: "frame-limit",
    malformed: "invalid-frame", timeout: "session-timeout", extra: "response-count", exit: "unexpected-guest-exit"
  };
  if (fault) await assert.rejects(started, { message: failures[fault] });
  else {
    await started;
    assert.deepEqual(writes, ['["metadata-only"]\n', '"list"\n']);
    assert.equal(entry.beforeEof, 1);
    assert.equal(entry.exitCode, 0);
  }
  assert.notEqual(child.exitCode, null);
  if (["graph", "parser", "isolation"].includes(fault)) assert.ok(writes.length <= 1);
}

async function tests() {
  await decoder();
  await session();
  for (const fault of ["graph", "parser", "isolation", "interrupt", "disconnect", "stderr", "oversize", "malformed",
    "timeout", "extra", "exit"]) await session(fault);
}

if (require.main === module) {
  const deadline = setTimeout(() => process.exit(1), 12000);
  tests().then(() => console.log("PASS"), error => {
    console.error(error.message);
    process.exitCode = 1;
  }).finally(() => clearTimeout(deadline));
}

module.exports = { sampleGraph };
