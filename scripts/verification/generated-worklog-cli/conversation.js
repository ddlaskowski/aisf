"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { digest } = require("../generated-worklog/contract");
const { parserTests } = require("./parser");
const { render } = require("./terminal");
const cases = require("./cases");

function matches({ value, raw }, expected, length) {
  const shape = expected.ok === false ? expected : { ok: true, data: expected };
  // Exact error envelopes exclude echoes, private fields, traces and paths.
  return same(value, shape) && raw === JSON.stringify(shape) + "\n" &&
    (length === undefined || Buffer.byteLength(value.data.text) === length);
}

function conversation() {
  const results = [], fingerprints = {};
  const stages = ["reference", "repeat", "boundaries", "privacy", "large", "framing", "corruption"];
  let original;
  function record(group, name, pass) {
    results.push({ group, name, status: pass === true ? "PASS" : "FAIL" });
  }

  async function exercise(stage, channel, parser) {
    if (stage === "reference") parserTests().forEach((label, i) => record("parser", label, parser[i]));
    else record(stage, "parser-confirmed", parser.every(Boolean));

    // Separate stress test. The required conversation is strictly lockstep.
    if (stage === "framing") {
      const fixture = cases.large().slice(0, 3);
      await channel.sendLines(fixture.map(row => row[1]), true);
      for (const [label, , expected] of fixture) {
        record(stage, "split-and-batched-" + label, matches(await channel.receive(), expected));
      }
      const rows = fixture.map(row => row[2]);
      await channel.sendLines(Array(10).fill("list"));
      await delay(250);
      for (let i = 0; i < 10; i++) {
        record(stage, "slow-consumer-" + i, matches(await channel.receive(), rows));
      }
      record(stage, "max-line", matches(await channel.exchange("remove 1".padEnd(4096)), { removed: 1 }));
      record(stage, "ordered", matches(await channel.exchange("list"), rows.slice(1)));
      return "eof";
    }

    const steps = stage === "repeat" ? cases.reference() : cases[stage]();
    const wire = [];
    for (const [name, line, expected, length] of steps) {
      // Send, await and check before the next write. Never replay a prefix
      // to rebuild state and never close stdin to solicit a response.
      const reply = await channel.exchange(line);
      record(stage, name, matches(reply, expected, length));
      if (stage === "reference" || stage === "repeat") wire.push(Buffer.from(reply.raw));
      if (stage === "privacy" && name === "inert-text") {
        const rendered = render(reply.value, false);
        record(stage, "terminal-escaped", !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202e]/u.test(rendered) &&
          ["001b", "009b", "0007", "202e", "000a", "0009"].every(s => rendered.includes("\\u" + s)));
      }
    }
    if (wire.length) {
      const bytes = Buffer.concat(wire);
      fingerprints[stage] = digest(bytes);
      if (stage === "reference") original = bytes;
      else record("repeat", "identical-responses", original.equals(bytes));
    }
    return "exit";
  }

  function result() {
    const executed = results.length, failed = results.filter(r => r.status === "FAIL").length;
    if (new Set(results.map(r => r.group + "/" + r.name)).size !== executed) throw new Error("duplicate-results");
    return { status: failed ? "FAIL" : "PASS", fingerprints, results,
      summary: { planned: executed, executed, passed: executed - failed, failed, blocked: 0 } };
  }
  return { stages, exercise, record, result };
}

module.exports = { conversation };
