"use strict";

module.exports = function functional({ add, create, check, complete, fixtures, readCsv }) {
  for (const fixture of fixtures()) {
    add(fixture.group, fixture.name, async evidence => {
      const expected = Buffer.from(fixture.expected, "utf8");
      const bytes = await complete(create(fixture.columns, fixture.records));
      evidence.bytes = bytes.length;
      evidence.bom = bytes.subarray(0, 3).equals(Buffer.from([239, 187, 191]));
      evidence.finalCRLF = bytes.subarray(-2).equals(Buffer.from("\r\n"));
      if (fixture.example) evidence.csv = bytes.toString("utf8");
      check(!evidence.bom && evidence.finalCRLF && bytes.equals(expected), "exact-utf8");
      const rows = readCsv(bytes);
      check(require("node:util").isDeepStrictEqual(rows, [fixture.columns, ...fixture.rows]), "text-round-trip");
      evidence.roundTripRows = rows.length - 1;
    });
  }

  add("serialization", "repeatable-bytes", async evidence => {
    const example = fixtures().find(f => f.name === "mixed-scripts");
    const bytes = await complete(create(example.columns, example.records));
    const repeat = await complete(create(example.columns, example.records));
    evidence.bytes = bytes.length;
    check(bytes.equals(repeat) && bytes.equals(Buffer.from(example.expected)), "repeat");
  });

  add("order", "copied-column-order", async () => {
    const columns = ["b", "a"];
    const stream = create(columns, [{ a: "1", b: "2" }]);
    columns.reverse();
    check((await complete(stream)).equals(Buffer.from('"b","a"\r\n"2","1"\r\n')), "column-snapshot");
  });

  for (const kind of ["array", "generator", "async-generator", "delayed", "empty-async"]) {
    add("producers", kind, async evidence => {
      const requests = [];
      function* sync() {
        for (const n of [3, 1, 2]) {
          requests.push(n);
          yield { n };
        }
      }
      async function* asyncRows() {
        if (kind === "empty-async") return;
        for (const row of sync()) {
          if (kind === "delayed") await require("node:timers/promises").setImmediate();
          yield row;
        }
      }
      const records = kind === "array" ? [...sync()] : kind === "generator" ? sync() : asyncRows();
      const expected = kind === "empty-async" ? '"n"\r\n' : '"n"\r\n"3"\r\n"1"\r\n"2"\r\n';
      const bytes = await complete(create(["n"], records));
      Object.assign(evidence, { requests, bytes: bytes.length });
      check(bytes.equals(Buffer.from(expected)), "producer-order");
    });
  }
};
