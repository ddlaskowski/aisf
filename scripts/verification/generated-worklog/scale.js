"use strict";

module.exports = function scaleCases({ add, create, check, same, hash, reference, isolation }) {
  const names = ["Oslo Apartment", "Fornebu Office", "Łódź – Przystań", "Tromsø – Sørøya", "__proto__", "constructor"];
  const header = '"date","project","minutes","description"\r\n';
  // The chosen public text contains no embedded quotes, line breaks or braces.
  // Reference and actual consumers can count rows independently across chunks.
  function row(i) {
    return { date: "2026-12-" + String(i % 28 + 1).padStart(2, "0"), project: names[i % names.length],
      minutes: (37 * i) % 1440 + 1, description: "Entry " + i };
  }
  function expected(n, changed) {
    const csv = hash().update(header), json = hash().update("[");
    let csvBytes = header.length, jsonBytes = 3, count = 0;
    function* records() {
      for (let i = 0; i < n; i++) {
        if (changed && i % 20 === 1) continue;
        const value = row(i);
        if (changed && i % 10 === 0) Object.assign(value, { project: "Edited", minutes: 1440 });
        const line = '"' + [value.date, value.project, value.minutes, value.description].join('","') + '"\r\n';
        const object = (count ? "," : "") + JSON.stringify(value);
        csv.update(line);
        json.update(object);
        csvBytes += Buffer.byteLength(line);
        jsonBytes += Buffer.byteLength(object);
        count++;
        yield value;
      }
    }
    const summary = reference({ length: changed ? n - n / 20 : n, [Symbol.iterator]: records });
    check(summary.count === count, "reference-count");
    return { summary, csv: { bytes: csvBytes, sha256: csv.digest("hex") },
      json: { bytes: jsonBytes, sha256: json.update("]\n").digest("hex") } };
  }

  for (const n of [100, 1000, 10000]) {
    add("scale", String(n), async evidence => {
      const ms = start => Math.round(Number(process.hrtime.bigint() - start) / 1000) / 1000;
      let heap = 0, rss = 0;
      const sample = () => {
        const usage = process.memoryUsage();
        heap = Math.max(heap, usage.heapUsed);
        rss = Math.max(rss, usage.rss);
      };
      sample();
      const app = create();
      const start = process.hrtime.bigint();
      for (let i = 0; i < n; i++) {
        const record = app.add({ ...row(i), privateNote: "PRIVATE-" + i });
        check(record.id === i + 1, "scale-id");
        if (!(i % 256)) sample();
      }
      evidence.insertMs = ms(start);
      sample();

      async function consume(format, expected, length) {
        const csv = format === "csv", actual = hash();
        let bytes = 0, count = csv ? -1 : 0, chunks = 0;
        const begin = process.hrtime.bigint();
        const stream = csv ? app.exportCsv() : app.exportJson();
        sample();
        for await (const chunk of stream) {
          check(Buffer.isBuffer(chunk), "non-byte-stream");
          bytes += chunk.length;
          actual.update(chunk);
          for (const byte of chunk) if (byte === (csv ? 10 : 125)) count++;
          if (!(++chunks % 256)) sample();
        }
        const elapsedMs = ms(begin), sha256 = actual.digest("hex");
        sample();
        check(stream.readableEnded && stream.closed && count === length && same({ bytes, sha256 }, expected),
          "scale-serialization");
        return { count, bytes, sha256, elapsedMs };
      }
      async function verify(changed) {
        const start = process.hrtime.bigint();
        const actual = app.summary();
        const summaryMs = ms(start);
        sample();
        const validation = expected(n, changed);
        check(same(actual, validation.summary), "scale-summary");
        const csv = await consume("csv", validation.csv, actual.count);
        const json = await consume("json", validation.json, actual.count);
        return { count: actual.count, totalMinutes: actual.totalMinutes, expectedMinutes: validation.summary.totalMinutes,
          totalTime: actual.totalTime, summaryMs, csv, json };
      }
      evidence.initial = await verify(false);
      const editStart = process.hrtime.bigint();
      let edited = 0, removed = 0;
      for (let id = 1; id <= n; id += 10) {
        const result = app.update(id, { project: "Edited", minutes: 1440 });
        check(result.id === id && result.minutes === 1440 && result.project === "Edited", "scale-edit");
        edited++;
      }
      for (let id = 2; id <= n; id += 20) {
        app.remove(id);
        removed++;
      }
      Object.assign(evidence, { edited, removed, mutationMs: ms(editStart) });
      evidence.final = await verify(true);
      const fs = require("node:fs");
      const file = "/sys/fs/cgroup/" + (isolation.cgroupVersion === 1 ? "memory/memory.max_usage_in_bytes" : "memory.peak");
      const peak = fs.existsSync(file) ? Number(fs.readFileSync(file, "utf8")) : null;
      Object.assign(evidence, { peakSampledHeapBytes: heap, peakSampledRssBytes: rss, containerPeakToDateBytes: peak });
    }, 30000);
  }
};
