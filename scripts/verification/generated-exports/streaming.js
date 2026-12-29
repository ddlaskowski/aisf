"use strict";

module.exports = function streamingCases({ add, check, same, hash, prepare, json, csv, failed, turn, isolation }) {
  function composed(columns, input) {
    const data = prepare(columns, input);
    return csv(data.columns, data.records);
  }

  // These fixture cells contain neither LF nor "}". Count complete rows
  // trivially across byte boundaries, even when several arrive in one read.
  for (const [format, create] of [["json", json], ["csv", composed]]) {
    const isJson = format === "json";
    const header = isJson ? "[" : '"x"\r\n';
    const footer = isJson ? "]\n" : "";
    const count = chunk => {
      let n = 0;
      for (const byte of chunk) if (byte === (isJson ? 125 : 10)) n++;
      return n;
    };

    for (const asyncMode of [false, true]) {
      const kind = format + (asyncMode ? "-async" : "-sync");
      add("backpressure", kind, async evidence => {
        const total = 4096, value = "x".repeat(1024);
        const row = isJson ? '{"x":"' + value + '"}' : '"' + value + '"\r\n';
        const expected = hash().update(header), actual = hash();
        let requested = 0, consumed = isJson ? 0 : -1, pauseAt, error;
        function* sync() {
          while (requested < total) {
            requested++;
            yield { x: value };
          }
        }
        async function* asyncRows() { yield* sync(); }
        const stream = create(["x"], asyncMode ? asyncRows() : sync());
        const highWaterMark = stream.readableHighWaterMark;
        const snapshot = () => ({ requested, consumed, outstanding: requested - consumed, bufferedBytes: stream.readableLength });
        const closed = new Promise(resolve => stream.once("close", resolve));
        stream.on("error", err => { error = err; });
        const gate = new Promise(resolve => {
          stream.on("data", chunk => {
            actual.update(chunk);
            consumed += count(chunk);
            if (!pauseAt && consumed >= 8) {
              stream.pause();
              pauseAt = snapshot();
              resolve();
            }
          });
        });
        try {
          await Promise.race([gate, closed]);
          await turn();
          const paused = snapshot();
          await turn();
          await turn();
          const held = snapshot();
          Object.assign(evidence, { total, highWaterMark, pauseAt, paused, held });
          check(pauseAt && stream.isPaused() && held.requested < total, "eager-exhaustion");
          check(same(paused, held) && held.consumed === pauseAt.consumed, "paused-progress");
          check(held.outstanding >= 0 && held.outstanding <= Math.ceil(highWaterMark / row.length) + 2 &&
            held.bufferedBytes <= highWaterMark + row.length + 1, "excessive-read-ahead");
          stream.resume();
          await closed;
          evidence.resumed = snapshot();
          for (let i = 0; i < total; i++) expected.update((isJson && i ? "," : "") + row);
          check(!error && stream.readableEnded && requested === total && consumed === total &&
            actual.digest("hex") === expected.update(footer).digest("hex"), "resume-output");
        } finally { stream.destroy(); }
      });

      for (const stop of ["destroy", "break"]) for (const after of [0, 6]) {
        add("cancellation", kind + "-" + stop + "-after-" + after, async evidence => {
          const cap = 4096;
          let opens = 0, requests = 0, returns = 0, finalized = 0, exhausted = false;
          let consumed = isJson ? 0 : -1, bytes = 0, partial = "";
          function* sync() {
            try {
              for (let x = 0; x < cap; x++) yield { x };
              exhausted = true;
            } finally { finalized++; }
          }
          async function* delayed() {
            try {
              for (let x = 0; x < cap; x++) {
                await turn();
                yield { x };
              }
              exhausted = true;
            } finally { finalized++; }
          }
          const iterator = asyncMode ? delayed() : sync();
          const producer = {
            [asyncMode ? Symbol.asyncIterator : Symbol.iterator]() { opens++; return this; },
            next() { requests++; return iterator.next(); },
            return() { returns++; return iterator.return(); }
          };
          const stream = create(["x"], producer);
          check(!opens && !requests, "eager-open");
          const errors = [], events = [];
          stream.on("error", e => errors.push(e.code || e.name));
          stream.on("end", () => events.push("end"));
          const closed = new Promise(resolve => stream.once("close", () => { events.push("close"); resolve(); }));
          function reached(chunk) {
            bytes += chunk.length;
            consumed += count(chunk);
            if (bytes <= 2048) partial += chunk.toString("utf8");
            return bytes >= header.length && consumed >= after;
          }
          if (stop === "destroy") {
            stream.on("data", chunk => { if (reached(chunk)) stream.destroy(); });
          } else {
            for await (const chunk of stream) if (reached(chunk)) break;
          }
          await closed;
          const atClose = requests;
          await turn();
          await turn();
          Object.assign(evidence, { after, consumed, bytes, partial, opens, requests, atClose, returns, finalized, errors,
            destroyed: stream.destroyed, closed: stream.closed, exhausted, readableEnded: stream.readableEnded, events });
          check(stream.destroyed && stream.closed && !exhausted && consumed >= after && consumed < cap &&
            requests < cap && requests === atClose, "cancellation-progress");
          check(bytes === partial.length && partial.startsWith(header) && (!isJson || !partial.endsWith("]\n")),
            "unexpected-partial");
          if (stop === "destroy") {
            const control = isolation.controls.find(c => c.stopAt === after + 1);
            check(stream.readableEnded === control.readableEnded && same(events, control.events), "destroy-events");
            if (!after) check(!consumed && partial === header, "late-cancellation");
          } else check(!stream.readableEnded && events.join() === "close", "early-break-ended");
          check(errors.every(code => stop === "break" && code === "ABORT_ERR"), "cancel-error");
          check(requests === 0 ? !after && !opens && !returns && !finalized :
            opens === 1 && returns === 1 && finalized === 1, "iterator-cleanup");
        });
      }

      add("cleanup", kind + "-invalid-later", async evidence => {
        let requests = 0, returns = 0;
        const result = v => asyncMode ? Promise.resolve(v) : v;
        const producer = {
          [asyncMode ? Symbol.asyncIterator : Symbol.iterator]() { return this; },
          next() {
            requests++;
            return result({ value: { x: requests === 2 ? NaN : 1 }, done: false });
          },
          return() { returns++; return result({ done: true }); }
        };
        await failed(create(["x"], producer), isJson ? '[{"x":1}' : '"x"\r\n"1"\r\n', evidence);
        Object.assign(evidence, { requests, returns });
        check(requests === 2 && returns === 1, "iterator-cleanup");
      });
    }

    add("streaming", format + "-slow-consumer", async evidence => {
      let release, produced = 0, consumed = isJson ? 0 : -1, finalized = 0;
      const gate = new Promise(resolve => { release = resolve; });
      const expected = hash().update(header), actual = hash();
      async function* delayed() {
        try {
          for (let x = 0; x < 128; x++) {
            if (x === 48) await gate;
            await turn();
            produced++;
            yield { x };
          }
        } finally { finalized++; }
      }
      const stream = create(["x"], delayed());
      for await (const chunk of stream) {
        actual.update(chunk);
        consumed += count(chunk);
        await turn();
        await turn();
        check(produced >= consumed, "consumption-ahead");
        if (consumed === 48 && !evidence.gated) {
          evidence.gated = { produced, consumed };
          check(produced === 48, "gate");
          release();
        }
      }
      for (let i = 0; i < 128; i++) {
        expected.update(isJson ? (i ? "," : "") + '{"x":' + i + "}" : '"' + i + '"\r\n');
      }
      Object.assign(evidence, { produced, consumed, finalized });
      check(evidence.gated && stream.readableEnded && produced === 128 && consumed === 128 && finalized === 1 &&
        expected.update(footer).digest("hex") === actual.digest("hex"), "slow-output");
    });

    // Incremental reference vectors for ids 1..n and the literal UTF-8 "é".
    // CSV uses the unchanged Program V vectors. JSON uses exact handwritten
    // object syntax and a single final LF, independent of JSON.stringify.
    const vectors = isJson ? [
      [1000, 21895, "04686b5d354362d8fca06b37f72038883dc0510071ae1caabf9dff7260c0a0ac"],
      [10000, 228896, "d708ca556d68c622ed96c5daafa62400c91b9b62255eb202d66c6725b9f4af9c"],
      [100000, 2388897, "fe3231ad32b0c102b14df357f7b05b37f77bc178d418c12685a6f55173d44c28"]
    ] : [
      [1000, 11905, "7d4b9bd9194c3c9f74ef170445ca7781e17dd0103bd5b6d6c85b31686b7fdff3"],
      [10000, 128906, "38c58295d4229a7a8cd8e6b70feae7527c7c31fdd31b9baa739fa4411bd4517e"],
      [100000, 1388907, "67d6076e2520e0dd9b8217790a3defc66f2a5b2a0f7589840b851e544ad43445"]
    ];
    for (const [n, size, digest] of vectors) {
      add("scale", format + "-" + n, async evidence => {
        let produced = 0, consumed = isJson ? 0 : -1, bytes = 0, rss = 0, heap = 0, next = n / 4;
        let maxOutstanding = 0;
        const progress = [], checksum = hash();
        function* lazy() {
          for (let id = 1; id <= n; id++) {
            produced++;
            maxOutstanding = Math.max(maxOutstanding, produced - Math.max(0, consumed));
            yield { id, tag: "é" };
          }
        }
        function sample() {
          const current = process.memoryUsage();
          rss = Math.max(rss, current.rss);
          heap = Math.max(heap, current.heapUsed);
        }
        sample();
        const cpuStart = process.cpuUsage(), start = process.hrtime.bigint();
        function timing() {
          const wall = process.hrtime.bigint() - start, cpu = process.cpuUsage(cpuStart);
          return { elapsedMs: Math.round(Number(wall) / 1000) / 1000, cpuMs: (cpu.user + cpu.system) / 1000 };
        }
        const stream = create(["id", "tag"], lazy());
        for await (const chunk of stream) {
          bytes += chunk.length;
          checksum.update(chunk);
          const previous = consumed;
          consumed += count(chunk);
          check(consumed <= produced, "consumption-ahead");
          if ((previous >> 8) !== (consumed >> 8)) sample();
          if (consumed >= next) {
            progress.push({ produced, consumed, outstanding: produced - consumed, bytes, ...timing() });
            next += n / 4;
          }
        }
        const elapsed = timing();
        sample();
        const peak = isolation.cgroupVersion === 1 ? "memory/memory.max_usage_in_bytes" : "memory.peak";
        const file = "/sys/fs/cgroup/" + peak, fs = require("node:fs");
        const containerPeak = fs.existsSync(file) ? Number(fs.readFileSync(file, "utf8")) : null;
        Object.assign(evidence, { produced, consumed, outstanding: produced - consumed, maxOutstanding,
          bytes, sha256: checksum.digest("hex"), ...elapsed, peakSampledRssBytes: rss,
          peakSampledHeapBytes: heap, containerPeakToDateBytes: containerPeak, progress });
        check(produced === n && consumed === n && stream.readableEnded && bytes === size &&
          evidence.sha256 === digest, "large-output");
        check(rss <= isolation.memoryBytes, "rss-over-limit");
      }, 30000);
    }
  }

  for (const asyncMode of [false, true]) {
    const kind = asyncMode ? "async" : "sync";
    for (const phase of ["direct", "bigint"]) {
      add("cleanup", kind + "-" + phase, async evidence => {
        let calls = 0, returns = 0;
        const result = v => asyncMode ? Promise.resolve(v) : v;
        const producer = {
          [asyncMode ? Symbol.asyncIterator : Symbol.iterator]() { return this; },
          next() { return result({ done: false, value: { x: ++calls === 2 ? 2n : 1 } }); },
          return() { returns++; return result({ done: true }); }
        };
        if (phase === "direct") {
          const { records } = prepare(["x"], producer);
          check((await records.next()).value.x === 1 && (await records.return()).done &&
            (await records.next()).done, "direct-cancellation");
        } else await failed(json(["x"], producer), '[{"x":1}', evidence);
        Object.assign(evidence, { calls, returns });
        check(calls === (phase === "direct" ? 1 : 2) && returns === 1, "iterator-cleanup");
      });
    }
  }
};
