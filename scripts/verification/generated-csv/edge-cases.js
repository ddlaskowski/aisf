"use strict";

module.exports = function edgeCases({ add, create, check, complete, observe }) {
  function construction(name, build) {
    add("construction", name, async evidence => {
      let stream, thrown;
      try { stream = build(); } catch (error) { thrown = error; }
      if (stream) stream.destroy();
      evidence.phase = thrown ? "synchronous" : "returned-stream";
      evidence.error = thrown?.name;
      check(thrown instanceof TypeError, "expected-synchronous-TypeError");
    });
  }
  construction("missing-columns", () => create());
  for (const [name, columns] of [
    ["null", null], ["scalar", "x"], ["empty", []], ["empty-name", [""]], ["whitespace", [" \t"]],
    ["duplicate", ["a", "a"]], ["non-string", ["a", 9]], ["high-surrogate", ["x\ud800"]], ["low-surrogate", ["\udc00"]]
  ]) construction("columns-" + name, () => create(columns, []));
  for (const [name, records] of [
    ["missing", undefined], ["null", null], ["primitive", 1], ["string", "text"], ["no-iterator", {}]
  ]) construction("records-" + name, () => create(["x"], records));

  const header = '"x"\r\n';
  async function failure(evidence, records, prefix = header, marker) {
    const { bytes, error, ended, closed, errors } = await observe(create(["x"], records));
    Object.assign(evidence, { phase: "stream", error: error?.name, ended, closed, errors,
      partialBytes: bytes.length, partial: bytes.toString("utf8") });
    check(error && !ended && closed && errors === 1, "failed-stream-termination");
    check(marker ? error === marker : error instanceof TypeError, "wrong-stream-error");
    check(bytes.equals(Buffer.from(prefix).subarray(0, bytes.length)), "invalid-partial-output");
  }

  for (const [name, record] of [
    ["null", null], ["undefined", undefined], ["number", 0], ["boolean", true], ["text", "data"], ["array", []],
    ["instance", new (class Record {})()], ["date", new Date(0)], ["function", () => 1],
    ["custom-prototype", Object.create({ x: "inherited" })]
  ]) add("invalid-record", name, e => failure(e, [record]));

  for (const [name, x] of [
    ["nested", {}], ["array", [1]], ["function", () => 3], ["symbol", Symbol("x")], ["date", new Date(0)],
    ["nan", NaN], ["infinity", Infinity], ["negative-infinity", -Infinity],
    ["malformed-unicode", "a\ud800b"], ["lone-high", "\ud800"], ["lone-low", "\udc00"]
  ]) add("invalid-cell", name, e => failure(e, [{ x }]));

  add("properties", "inherited-builtins-ignored", async () => {
    const bytes = await complete(create(["toString", "constructor", "__proto__"], [{}]));
    check(bytes.equals(Buffer.from('"toString","constructor","__proto__"\r\n"","",""\r\n')), "inherited-value");
  });
  add("properties", "null-prototype-own-names", async () => {
    const row = Object.create(null);
    row.constructor = "own";
    row.__proto__ = "literal";
    Object.defineProperty(row, "hidden", { value: 42, enumerable: false });
    const bytes = await complete(create(["constructor", "__proto__", "hidden"], [row]));
    check(bytes.equals(Buffer.from('"constructor","__proto__","hidden"\r\n"own","literal","42"\r\n')), "own-fields");
  });
  for (const selected of [true, false]) {
    add("properties", selected ? "selected-getter" : "unrelated-getter", async evidence => {
      let reads = 0;
      const row = Object.defineProperty({ x: 7 }, selected ? "x" : "other", { get() { reads++; return 99; } });
      if (selected) await failure(evidence, [row]);
      else check((await complete(create(["x"], [row]))).equals(Buffer.from('"x"\r\n"7"\r\n')), "unselected-field");
      evidence.reads = reads;
      check(reads === 0, "getter-called");
    });
  }

  // Distinguish the JS iteration protocol from the exporter's own descriptor
  // checks. This async iterator wraps the value without awaiting the record.
  function oneAsync(row) {
    let sent = false;
    return {
      [Symbol.asyncIterator]() { return this; },
      async next() {
        if (sent) return { done: true };
        sent = true;
        return { done: false, value: row };
      }
    };
  }
  for (const source of ["sync", "wrapped-async"]) {
    for (const kind of ["getter", "callable"]) {
      for (const selected of [true, false]) {
        const name = [source, kind, selected ? "selected" : "unselected"].join("-");
        add("thenables", name, async evidence => {
          let reads = 0, calls = 0;
          const row = { x: "original" };
          if (kind === "getter") {
            Object.defineProperty(row, "then", { get() { reads++; return undefined; } });
          } else {
            // Resolve once to an ordinary value, never this record or a pending task.
            row.then = resolve => { calls++; resolve({ x: "replacement", then: "replacement" }); };
          }
          const stream = create([selected ? "then" : "x"], source === "sync" ? [row] : oneAsync(row));
          const { bytes, ended, error, closed, errors } = await observe(stream);
          Object.assign(evidence, { source, selected, reads, calls, ended, closed, errors, error: error?.name || null,
            output: bytes.toString("utf8"), expected: selected ? "TypeError without invocation" : "original without invocation" });
          check(closed, "unclosed-thenable");
          if (selected) {
            check(error instanceof TypeError && errors === 1 && !ended, "selected-then-bypassed-rejection");
            check(bytes.equals(Buffer.from('"then"\r\n')), "invalid-then-row");
          } else {
            check(ended && !error && !errors && bytes.equals(Buffer.from('"x"\r\n"original"\r\n')), "record-substituted");
          }
          check(row.x === "original", "record-mutated");
          check(!reads && !calls, "then-invoked");
        });
      }
    }
  }

  add("errors", "first-invalid", e => failure(e, [null, { x: "never" }]));
  add("errors", "later-invalid", e => failure(e, [{ x: 1 }, { x: Infinity }, { x: "never" }], header + '"1"\r\n'));
  for (const count of [0, 3]) {
    for (const asyncProducer of [false, true]) {
      const name = (asyncProducer ? "async-rejection" : "sync-throw") + "-after-" + count;
      add("errors", name, async evidence => {
        const marker = new Error("known iteration failure");
        function* sync() {
          for (let x = 1; x <= count; x++) yield { x };
          throw marker;
        }
        async function* delayed() {
          for (let x = 1; x <= count; x++) {
            await require("node:timers/promises").setImmediate();
            yield { x };
          }
          throw marker;
        }
        await failure(evidence, asyncProducer ? delayed() : sync(), count ? header + '"1"\r\n"2"\r\n"3"\r\n' : header, marker);
      });
    }
  }
};
