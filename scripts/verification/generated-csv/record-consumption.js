"use strict";

// Fixed guest-only cases. The original cases, including all eight then
// controls, stay in the original groups so reports can compare the campaigns.
module.exports = function recordConsumption({ add, create, check, complete, observe, isolation }) {
  const turn = require("node:timers/promises").setImmediate;
  const test = (name, run) => add("record-consumption", name, run);
  const header = '"x"\r\n';

  function expectOutput(result, evidence, expected, failure = false) {
    const { bytes, ended, closed, error, errors } = result;
    Object.assign(evidence, { output: bytes.toString("utf8"), ended, closed, errors, error: error?.name || null });
    check(bytes.equals(Buffer.from(expected)), "unexpected-output");
    check(closed && ended === !failure, "unexpected-termination");
    if (failure) check(errors === 1 && error instanceof TypeError, "expected-stream-TypeError");
    else check(!errors && !error, "unexpected-stream-error");
  }

  for (const [name, value, text] of [
    ["string", "plain", "plain"], ["empty", "", ""], ["null", null, ""], ["undefined", undefined, ""],
    ["number", -2.5, "-2.5"], ["boolean", false, "false"], ["bigint", 9007199254740993n, "9007199254740993"],
    ["non-enumerable", "hidden", "hidden"], ["null-prototype", "own", "own"]
  ]) {
    test("then-data-" + name, async evidence => {
      const row = name === "null-prototype" ? Object.create(null) : {};
      Object.defineProperty(row, "then", { value, enumerable: name !== "non-enumerable" });
      expectOutput(await observe(create(["then"], [row])), evidence, '"then"\r\n"' + text + '"\r\n');
    });
  }

  for (const field of ["then", "ordinary"]) for (const selected of [true, false]) {
    test("throwing-" + field + (selected ? "-selected" : "-unselected"), async evidence => {
      let reads = 0;
      const row = Object.defineProperty({ x: "original" }, field, {
        get() { reads++; throw new Error("unexpected-getter"); }
      });
      const result = await observe(create([selected ? field : "x"], [row]));
      evidence.reads = reads;
      expectOutput(result, evidence, selected ? '"' + field + '"\r\n' : header + '"original"\r\n', selected);
      check(reads === 0, "getter-invoked");
    });
  }

  for (const mode of ["sync-first", "sync-later", "wrapped-async", "producer-resolved"]) {
    test("promise-" + mode, async evidence => {
      const settled = Promise.resolve({ x: "resolved" });
      let sent = false;
      const wrapped = {
        [Symbol.asyncIterator]() { return this; },
        async next() {
          if (sent) return { done: true };
          sent = true;
          return { done: false, value: settled };
        }
      };
      // Only this control resolves the row inside the producer.
      async function* resolved() { yield await settled; }
      const later = mode === "sync-later";
      const producerResolved = mode === "producer-resolved";
      const rows = producerResolved ? resolved() : mode === "wrapped-async" ? wrapped :
        later ? [{ x: 1 }, { x: 2 }, settled, { x: "never" }] : [settled];
      const prefix = header + (later ? '"1"\r\n"2"\r\n' : "");
      expectOutput(await observe(create(["x"], rows)), evidence,
        producerResolved ? header + '"resolved"\r\n' : prefix, !producerResolved);
    });
  }

  // Check method selection at construction, then check invocation after the
  // header. Counters track lookups separately from calls and preserve the receiver.
  for (const [name, useAsync] of [
    ["dual", true], ["throwing-sync-getter", true], ["null-async", false], ["undefined-async", false],
    ["changing-sync", false], ["changing-async", true]
  ]) {
    test("protocol-" + name, async evidence => {
      let asyncReads = 0, syncReads = 0, opens = 0, delivered = 0, receiver = false, beforeOpen = -1;
      function* sync() { yield { x: "sync" }; }
      async function* asyncRows() { yield { x: "async" }; }
      function method(iterator) {
        return function () {
          opens++;
          receiver = this === producer;
          if (!receiver) throw new Error("wrong-iterator-receiver");
          beforeOpen = delivered;
          return iterator();
        };
      }
      const producer = {
        get [Symbol.asyncIterator]() {
          asyncReads++;
          if (name === "changing-async" && asyncReads > 1) return null;
          if (useAsync) return method(asyncRows);
          return name === "null-async" ? null : undefined;
        },
        get [Symbol.iterator]() {
          syncReads++;
          if (name === "throwing-sync-getter") throw new Error("unexpected-sync-lookup");
          if (name === "changing-sync" && syncReads > 1) return null;
          return method(sync);
        }
      };
      const stream = create(["x"], producer);
      evidence.atConstruction = { asyncReads, syncReads, opens };
      check(asyncReads === 1 && syncReads === (useAsync ? 0 : 1) && opens === 0, "initial-selection");
      stream.on("data", bytes => { delivered += bytes.length; });
      const bytes = await complete(stream);
      Object.assign(evidence, { asyncReads, syncReads, opens, receiver, beforeOpen, output: bytes.toString("utf8") });
      check(asyncReads === 1 && syncReads === (useAsync ? 0 : 1), "repeated-method-lookup");
      check(opens === 1 && receiver && beforeOpen === header.length, "iterator-opening");
      check(bytes.equals(Buffer.from(header + (useAsync ? '"async"\r\n' : '"sync"\r\n'))), "protocol-precedence");
    });
  }

  for (const value of [0, "present"]) {
    test("protocol-noncallable-async-" + typeof value, evidence => {
      let asyncReads = 0, syncReads = 0, error, stream;
      try {
        stream = create(["x"], {
          get [Symbol.asyncIterator]() { asyncReads++; return value; },
          get [Symbol.iterator]() { syncReads++; return [][Symbol.iterator]; }
        });
      } catch (caught) { error = caught; }
      if (stream) stream.destroy();
      Object.assign(evidence, { asyncReads, syncReads, error: error?.name });
      check(error instanceof TypeError && asyncReads === 1 && syncReads === 0, "invalid-async-fallback");
    });
  }

  for (const asyncMode of [false, true]) {
    const protocol = asyncMode ? Symbol.asyncIterator : Symbol.iterator;
    const kind = asyncMode ? "async" : "sync";
    test(kind + "-opening-failure", async evidence => {
      const marker = new Error("opening-failure");
      let opens = 0;
      const stream = create(["x"], { [protocol]() { opens++; throw marker; } });
      check(opens === 0, "opened-at-construction");
      const result = await observe(stream);
      Object.assign(evidence, { opens, output: result.bytes.toString("utf8"), errors: result.errors });
      check(opens === 1 && result.error === marker && result.errors === 1 && result.closed && !result.ended &&
        result.bytes.equals(Buffer.from(header)), "opening-error-propagation");
    });

    for (const cancel of [false, true]) for (const after of [0, cancel ? 6 : 2]) {
      test(kind + (cancel ? "-cancel-" : "-invalid-") + after, async evidence => {
        let opens = 0, requests = 0, returns = 0, finalized = 0, exhausted = false;
        function* rows() {
          try {
            for (let x = 1; x <= 32; x++) yield !cancel && x === after + 1 ? null : { x };
            exhausted = true;
          } finally { finalized++; }
        }
        async function* delayed() {
          for (const row of rows()) { await turn(); yield row; }
        }
        const producer = {
          [protocol]() {
            opens++;
            const it = asyncMode ? delayed() : rows();
            return {
              next() { requests++; return it.next(); },
              return() { returns++; return it.return(); }
            };
          }
        };
        const prefix = header + (after === 0 ? "" : after === 2 ? '"1"\r\n"2"\r\n' :
          '"1"\r\n"2"\r\n"3"\r\n"4"\r\n"5"\r\n"6"\r\n');
        const stream = create(["x"], producer);
        const observed = observe(stream);
        let delivered = 0;
        if (cancel) stream.on("data", bytes => {
          delivered += bytes.length;
          if (delivered >= prefix.length) stream.destroy();
        });
        const result = await observed;
        const atClose = requests;
        await turn();
        await turn();
        Object.assign(evidence, { opens, requests, atClose, returns, finalized, exhausted });
        if (cancel) {
          const control = isolation.controls.find(c => c.stopAt === after + 1);
          Object.assign(evidence, { ended: result.ended, closed: result.closed, errors: result.errors, delivered });
          check(stream.destroyed && result.closed && !result.errors && result.ended === control.readableEnded &&
            result.bytes.equals(Buffer.from(prefix)), "cancelled-stream");
        } else {
          expectOutput(result, evidence, prefix, true);
          check(requests === after + 1, "read-after-invalid");
        }
        const opened = cancel && !after ? 0 : 1;
        check(opens === opened && returns === opened && finalized === opened, "cleanup-count");
        check(requests === atClose && requests < 32 && !exhausted, "continued-consumption");
      });
    }
  }
};
