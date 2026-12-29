"use strict";

const { pin } = require("./contract");
const { lines, write, frame } = require("./frames");
const { loadCli } = require("./graph");
const { parserTests } = require("./parser");
const probe = require("../generated-csv/probe");

// Fixed bootstrap only. Nothing here accepts program text, module paths or
// a command string from the owner. Application bytes travel over stdin.
async function start(allowed, limits, node, tests) {
  const { stdin, stdout } = process;
  let bytes = 0, count = 0, sent = 0, timer;
  const fail = () => process.exit(2);
  stdin.on("error", fail);
  stdout.on("error", fail);
  async function send(text) {
    bytes += Buffer.byteLength(text);
    if (bytes > limits.stdoutBytes) throw new Error("transport-limit");
    await write(stdout, text);
  }
  const input = lines(stdin, 24578, 20480 + 64 * 24579);
  async function next() {
    if (limits.idleSeconds) timer = setTimeout(() => process.stderr.write("idle-timeout", fail), limits.idleSeconds * 1000);
    try { return await input.next(); }
    finally { clearTimeout(timer); }
  }
  const isolation = await probe(limits, node);
  await send(JSON.stringify({ stage: "bootstrap", isolation }) + "\n");
  const payload = await next();
  if (payload.done || Buffer.byteLength(payload.value) >= 20480) throw new Error("invalid-payload");
  const app = await loadCli(frame(payload.value), allowed, !!tests);
  try {
    const parser = tests ? tests(app.parseCommand) : [];
    await send(JSON.stringify({ stage: "ready", pid: process.pid, graph: app.graph, parser }) + "\n");

    async function* commands() {
      while (true) {
        const row = await next();
        if (row.done) return;
        const line = frame(row.value);
        if (++count > 64 || typeof line !== "string" || line.includes("\n") || line.length > 4096) {
          throw new Error("invalid-command-frame");
        }
        yield line;
      }
    }

    // Only the generated main dispatches. One instance owns every command.
    await app.main(commands(), async text => {
      if (++sent !== count || !text.endsWith("\n") || Buffer.byteLength(text) > 16385) throw new Error("reply-limit");
      frame(text.slice(0, -1));
      await send(text);
    });
    if (count !== sent) throw new Error("missing-response");
  } finally {
    app.close();
    stdin.destroy();
  }
}

function program(interactive) {
  const { cliLimits, image } = require("../generated-csv/isolation");
  const limits = cliLimits(interactive);
  const allowed = { sourceSetId: pin.sourceSetId,
    modules: pin.modules.map(({ target, contentId, sourceByteCount, imports }) => ({ target, contentId, sourceByteCount, imports })) };
  const functions = [probe, lines, write, frame, loadCli, start, ...(interactive ? [] : [parserTests])];
  const body = functions.map(fn => fn.toString().replace(/\r\n?/g, "\n")).join("\n");
  const args = [allowed, limits, image.node].map(value => JSON.stringify(value)).join(",");
  return '"use strict";\n' + body + "\nstart(" + args + "," + (interactive ? "null" : "parserTests") +
    ').catch(error => { const reason = /^(probe-[a-z-]+|invalid-frame|invalid-command-frame)$/.test(error?.message)' +
    ' ? error.message : "guest-failed"; process.stderr.write(reason, () => process.exit(2)); });\n';
}

module.exports = { program };
