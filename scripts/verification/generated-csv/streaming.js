"use strict";

module.exports = function streaming({ add, create, check, isolation }) {
  const turn = require("node:timers/promises").setImmediate;
  const hash = () => require("node:crypto").createHash("sha256");

  for (const asyncMode of [false, true]) {
    const kind = asyncMode ? "async" : "sync";
    add("backpressure", kind, async evidence => {
      const total = 4096, value = "x".repeat(1024), rowBytes = value.length + 4;
      const actual = hash(), expected = hash().update('"x"\r\n');
      let requested = 0, bytes = 0, pauseAt, error;
      function* sync() {
        while (requested < total) {
          requested++;
          yield { x: value };
        }
      }
      async function* asyncRows() { yield* sync(); }
      const stream = create(["x"], asyncMode ? asyncRows() : sync());
      const highWaterMark = stream.readableHighWaterMark;
      const snapshot = () => {
        const consumed = Math.max(0, Math.floor((bytes - 5) / rowBytes));
        return { requested, consumed, outstanding: requested - consumed, bufferedBytes: stream.readableLength };
      };
      const closed = new Promise(resolve => stream.once("close", resolve));
      stream.on("error", err => { error = err; });
      const gate = new Promise(resolve => {
        stream.on("data", chunk => {
          actual.update(chunk);
          bytes += chunk.length;
          if (!pauseAt && snapshot().consumed >= 8) {
            stream.pause();
            pauseAt = snapshot();
            resolve();
          }
        });
      });
      try {
        await Promise.race([gate, closed]);
        // Both producers yield without timers. Give queued reads a chance to fill
        // the stream, then compare progress on separate event-loop turns.
        await turn();
        const paused = snapshot();
        await turn();
        await turn();
        const held = snapshot();
        Object.assign(evidence, { total, highWaterMark, pauseAt, paused, held });
        check(pauseAt && stream.isPaused() && held.requested < total, "eager-exhaustion");
        check(paused.requested === held.requested && held.consumed === pauseAt.consumed, "paused-progress");
        check(held.outstanding >= 0 && held.outstanding <= Math.ceil(highWaterMark / rowBytes) + 2 &&
          held.bufferedBytes <= highWaterMark + rowBytes, "excessive-read-ahead");
        stream.resume();
        await closed;
        evidence.resumed = snapshot();
        for (let i = 0; i < total; i++) expected.update('"' + value + '"\r\n');
        check(!error && stream.readableEnded && requested === total && evidence.resumed.consumed === total &&
          actual.digest("hex") === expected.digest("hex"), "resume-output");
      } finally { stream.destroy(); }
    });

    for (const stop of ["destroy", "break"]) for (const after of [0, 6]) {
      add("cancellation", kind + "-" + stop + "-after-" + after, async evidence => {
        const cap = 4096;
        let requests = 0, returns = 0, finalized = 0, lines = 0, exhausted = false;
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
          [asyncMode ? Symbol.asyncIterator : Symbol.iterator]() { return this; },
          next() { requests++; return iterator.next(); },
          return() { returns++; return iterator.return(); }
        };
        const stream = create(["x"], producer);
        const errors = [], events = [];
        stream.on("error", e => errors.push(e.code || e.name));
        stream.on("end", () => events.push("end"));
        const closed = new Promise(resolve => stream.once("close", () => { events.push("close"); resolve(); }));
        // These particular cells are decimal integers, so each LF ends a row.
        function reached(chunk) {
          for (const byte of chunk) if (byte === 10) lines++;
          return lines >= after + 1;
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
        Object.assign(evidence, { after, consumed: lines - 1, requests, atClose, returns, finalized, errors,
          destroyed: stream.destroyed, closed: stream.closed, exhausted, readableEnded: stream.readableEnded, events });
        check(stream.destroyed && stream.closed && !exhausted && lines >= after + 1 &&
          lines < cap && requests < cap && requests === atClose, "cancellation-progress");
        // Node can emit end when destroy() closes the wrapper early. Check
        // against the same-runtime control and separately verify producer exit.
        if (stop === "destroy") {
          const control = isolation.controls.find(c => c.stopAt === after + 1);
          check(stream.readableEnded === control.readableEnded &&
            require("node:util").isDeepStrictEqual(events, control.events), "destroy-events");
        } else check(!stream.readableEnded && events.join() === "close", "early-break-ended");
        check(errors.every(code => stop === "break" && code === "ABORT_ERR"), "cancel-error");
        // Header-only destruction can precede opening the producer entirely.
        check(requests === 0 ? !after && !returns && !finalized : returns === 1 && finalized === 1, "iterator-cleanup");
      });
    }
  }

  // Independent reference vectors for the exact header "id","tag" followed by
  // integer IDs 1..n and the literal UTF-8 character é. All rows end in CRLF.
  for (const [n, size, digest] of [
    [1000, 11905, "7d4b9bd9194c3c9f74ef170445ca7781e17dd0103bd5b6d6c85b31686b7fdff3"],
    [10000, 128906, "38c58295d4229a7a8cd8e6b70feae7527c7c31fdd31b9baa739fa4411bd4517e"],
    [100000, 1388907, "67d6076e2520e0dd9b8217790a3defc66f2a5b2a0f7589840b851e544ad43445"]
  ]) {
    add("scale", String(n), async evidence => {
      let produced = 0, lines = 0, bytes = 0, rss = 0, heap = 0, next = n / 4;
      const progress = [], checksum = hash();
      function* lazy() {
        for (let id = 1; id <= n; id++) {
          produced++;
          yield { id, tag: "é" };
        }
      }
      function sample() {
        const current = process.memoryUsage();
        rss = Math.max(rss, current.rss);
        heap = Math.max(heap, current.heapUsed);
      }
      sample();
      // Report cumulative wall and process CPU time separately. Scheduling
      // delays and GC can vary between runs. Neither value gates correctness.
      const cpuStart = process.cpuUsage();
      const start = process.hrtime.bigint();
      function timing() {
        const wall = process.hrtime.bigint() - start;
        const cpu = process.cpuUsage(cpuStart);
        return { elapsedMs: Math.round(Number(wall) / 1000) / 1000, cpuMs: (cpu.user + cpu.system) / 1000 };
      }
      const stream = create(["id", "tag"], lazy());
      for await (const chunk of stream) {
        bytes += chunk.length;
        checksum.update(chunk);
        const previous = lines;
        for (const byte of chunk) if (byte === 10) lines++;
        if ((previous >> 8) !== (lines >> 8)) sample();
        if (lines - 1 >= next) {
          progress.push({ produced, consumed: lines - 1, outstanding: produced - (lines - 1), bytes, ...timing() });
          next += n / 4;
        }
      }
      const elapsed = timing();
      sample();
      const peak = isolation.cgroupVersion === 1 ? "memory/memory.max_usage_in_bytes" : "memory.peak";
      const peakFile = "/sys/fs/cgroup/" + peak;
      const fs = require("node:fs");
      const containerPeak = fs.existsSync(peakFile) ? Number(fs.readFileSync(peakFile, "utf8")) : null;
      Object.assign(evidence, { produced, completed: lines - 1, bytes, sha256: checksum.digest("hex"),
        ...elapsed, peakSampledRssBytes: rss, peakSampledHeapBytes: heap,
        containerPeakToDateBytes: containerPeak, progress });
      check(produced === n && lines === n + 1 && stream.readableEnded && bytes === size &&
        evidence.sha256 === digest, "large-output");
      check(rss <= isolation.memoryBytes, "rss-over-limit");
    }, 30000);
  }
};
