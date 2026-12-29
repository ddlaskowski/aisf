"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { lines, write, frame, command, reply } = require("./frames");
const { checkGraph } = require("./graph");
const { parserTests } = require("./parser");
const { image } = require("../generated-csv/isolation");

// One docker attach process, one pull reader and one bounded writer. Never
// restart after a dropped connection. Capture counts only for owner input.
async function attach(child, signal, bounds, modules, entry, report, campaign) {
  const interactive = entry.stage === "interactive";
  const output = lines(child.stdout, 16384, bounds.stdoutBytes);
  const closed = new Promise(resolve => child.once("close", resolve));
  const diagnostics = [];
  let stopped, abort, idle, errorBytes = 0, ended = false;
  const failed = new Promise((_, reject) => { abort = reject; });
  const wait = task => Promise.race([task, failed]);
  const stop = reason => {
    if (stopped) return;
    stopped = reason;
    abort(new Error(reason));
    child.kill("SIGKILL");
  };
  const interrupt = () => stop("interrupted");
  const disconnected = () => stop("closed-output");
  const inputFailed = () => stop("input-closed");
  const timer = setTimeout(() => stop("session-timeout"), bounds.wallSeconds * 1000);
  signal.addEventListener("abort", interrupt, { once: true });
  if (interactive) {
    process.stdout.on("error", disconnected);
    process.stdin.on("error", inputFailed);
  }
  child.on("error", () => stop("attach-unavailable"));
  child.stdin.on("error", () => stop("input-closed"));
  child.stdout.on("error", () => stop("output-closed"));
  child.stderr.on("error", () => stop("diagnostic-closed"));
  child.stderr.on("data", chunk => {
    errorBytes += chunk.length;
    if (errorBytes > bounds.stderrBytes) return stop("stderr-limit");
    diagnostics.push(chunk);
  });
  const reason = () => Buffer.concat(diagnostics).toString("utf8");

  async function read() {
    const row = await wait(output.next());
    if (row.done) {
      entry.exitCode = await wait(closed);
      // Only a fixed trusted probe error may leave the harness.
      throw new Error(/^probe-[a-z-]+$/.test(reason()) ? reason() : "connection-lost");
    }
    return row.value;
  }
  async function input(task) {
    idle = setTimeout(() => stop("idle-timeout"), bounds.idleSeconds * 1000);
    try {
      return await wait(Promise.race([task, closed.then(() => {
        throw new Error(reason() === "idle-timeout" ? "idle-timeout" : "connection-lost");
      })]));
    } finally { clearTimeout(idle); }
  }
  const send = bytes => wait(write(child.stdin, bytes));
  async function sendLines(values, split = false) {
    if (ended || entry.commands + values.length > 64) throw new Error("command-limit");
    const bytes = Buffer.concat(values.map(command));
    if (split) {
      const first = bytes.findIndex(v => v >= 0xc2);
      if (first < 0) throw new Error("missing-split");
      await send(bytes.subarray(0, first + 1));
      await send(bytes.subarray(first + 1));
    } else await send(bytes);
    entry.commands += values.length;
  }
  async function receive() {
    if (entry.replies >= entry.commands) throw new Error("unexpected-reply");
    const raw = await read();
    const value = reply(raw);
    entry.replies++;
    if (!ended && child.stdin.writable) entry.beforeEof++;
    return { value, raw: raw + "\n" };
  }
  async function exchange(line) {
    await sendLines([line]);
    return receive();
  }

  try {
    if (signal.aborted) throw new Error("interrupted");
    const hello = frame(await read());
    if (hello?.stage !== "bootstrap" || hello.isolation?.node !== image.node ||
        !same(hello.isolation, report.preflight.observed)) throw new Error("invalid-isolation");
    entry.isolationMatched = true;
    await send(JSON.stringify(modules) + "\n");
    const ready = frame(await read());
    if (ready?.stage !== "ready" || !Number.isSafeInteger(ready.pid) || ready.pid <= 0 ||
        !Array.isArray(ready.parser)) throw new Error("invalid-ready");
    checkGraph(ready.graph);
    if (interactive ? ready.parser.length !== 0 : ready.parser.length !== parserTests().length ||
        ready.parser.some(v => typeof v !== "boolean")) throw new Error("invalid-parser-report");
    entry.pid = ready.pid;
    entry.graphVerified = true;
    entry.commands = entry.replies = entry.beforeEof = 0;
    report.graph ??= ready.graph;
    report.execution = "isolated";
    const channel = { exchange, input, wait, sendLines, receive };
    if (interactive) {
      entry.end = await require("./terminal").demonstrate(channel, bounds);
    } else if (entry.stage === "corruption") {
      // A deliberately wrong *data* envelope. Never alter source or allow
      // callers to request raw writes. Require fail-closed guest termination.
      await send("[]\n");
      entry.end = "corruption";
    } else {
      entry.end = await campaign.exercise(entry.stage, channel, ready.parser);
    }
    ended = true;
    child.stdin.end();
    if (!(await wait(output.next())).done || entry.replies !== entry.commands) throw new Error("response-count");
    entry.exitCode = await wait(closed);
    if (entry.stage === "corruption") {
      if (entry.exitCode !== 2 || reason() !== "invalid-command-frame") throw new Error("corruption-accepted");
      campaign.record("transport", "corrupt-frame-closed", true);
    } else if (entry.exitCode !== 0 || errorBytes) throw new Error("unexpected-guest-exit");
    if (entry.replies !== entry.beforeEof) throw new Error("response-after-eof");
  } finally {
    clearTimeout(timer);
    clearTimeout(idle);
    signal.removeEventListener("abort", interrupt);
    if (interactive) {
      process.stdout.off("error", disconnected);
      process.stdin.off("error", inputFailed);
    }
    if (child.exitCode === null && !child.signalCode) child.kill("SIGKILL");
    child.stdin.destroy();
    entry.exitCode = await closed;
  }
}

module.exports = { attach };
