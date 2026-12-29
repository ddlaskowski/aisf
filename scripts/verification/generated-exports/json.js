"use strict";

module.exports = function jsonCases({ add, check, json, jsonSuccess, failed, turn }) {
  // Handwritten JSON. Byte equality is required before independently parsing,
  // especially for integer-like keys whose object enumeration order can differ.
  for (const [name, columns, rows, expected] of [
    ["empty", ["x"], [], "[]\n"],
    ["single", ["x"], [{ x: "one", internal: "exclude" }], '[{"x":"one"}]\n'],
    ["ordered", ["z", "a"], [{ a: 10, z: 2 }, { z: 1, a: 9 }], '[{"z":2,"a":10},{"z":1,"a":9}]\n'],
    ["integer-keys", ["10", "2", "1"], [{ 1: "a", 2: "b", 10: "j" }], '[{"10":"j","2":"b","1":"a"}]\n'],
    ["missing-values", ["a", "b", "c", "d"], [{ b: undefined, c: null, d: "" }], '[{"a":null,"b":null,"c":null,"d":""}]\n'],
    ["numbers", ["x"], [{ x: 0 }, { x: -0 }, { x: -1 }, { x: 4.25 }], '[{"x":0},{"x":0},{"x":-1},{"x":4.25}]\n'],
    ["finite-limits", ["x"], [{ x: Number.MAX_VALUE }, { x: Number.MIN_VALUE }], '[{"x":1.7976931348623157e+308},{"x":5e-324}]\n'],
    ["booleans", ["x"], [{ x: true }, { x: false }], '[{"x":true},{"x":false}]\n'],
    ["escaped-strings", ["x"], [{ x: 'a"b\\c\td\ne\r\nf' }], '[{"x":"a\\"b\\\\c\\td\\ne\\r\\nf"}]\n'],
    ["control-characters", ["x"], [{ x: "\0\b\f\u001f" }], '[{"x":"\\u0000\\b\\f\\u001f"}]\n'],
    ["escaped-keys", ['a"b', "c\\d", "e\nf"], [{ 'a"b': 1, "c\\d": true, "e\nf": "x" }],
      '[{"a\\"b":1,"c\\\\d":true,"e\\nf":"x"}]\n'],
    ["unicode-mixed", ["Å"], [{ Å: "Łódź blåbær 東京 مرحبا" }], '[{"Å":"Łódź blåbær 東京 مرحبا"}]\n'],
    ["unicode-non-bmp", ["𝄞"], [{ "𝄞": "👩‍💻 𝄞" }], '[{"𝄞":"👩‍💻 𝄞"}]\n'],
    ["unicode-combining", ["x"], [{ x: "e\u0301" }, { x: "é" }], '[{"x":"e\u0301"},{"x":"é"}]\n']
  ]) {
    add(name.startsWith("unicode") ? "unicode" : "json", name, async evidence => {
      const keys = [...columns];
      const stream = json(keys, rows);
      keys.fill("internal");
      await jsonSuccess(stream, expected, evidence, name === "integer-keys" || name === "numbers");
    });
  }

  for (const [name, invalid] of [
    ["bigint", { x: 9007199254740993n }], ["invalid-record", null],
    ["invalid-cell", { x: NaN }], ["promise-record", Promise.resolve({ x: 3 })]
  ]) {
    for (const later of [false, true]) {
      add("json-errors", name + (later ? "-later" : "-first"), async evidence => {
        const input = later ? [{ x: 1 }, { x: 2 }, invalid, { x: 4 }] : [invalid, { x: 2 }];
        await failed(json(["x"], input), later ? '[{"x":1},{"x":2}' : "[", evidence);
      });
    }
  }

  for (const asyncMode of [false, true]) {
    const protocol = asyncMode ? Symbol.asyncIterator : Symbol.iterator;
    const label = asyncMode ? "async" : "sync";
    add("json-errors", label + "-opening-failure", async evidence => {
      let opens = 0;
      const marker = new Error("producer-opening");
      const stream = json(["x"], { [protocol]() { opens++; throw marker; } });
      check(opens === 0, "producer-opened-early");
      await failed(stream, "[", evidence, marker);
      check(opens === 1, "multiple-opens");
    });

    for (const after of [0, 3]) {
      add("json-errors", label + "-iteration-after-" + after, async evidence => {
        const marker = new Error("producer-failure");
        let finalized = 0;
        function* sync() {
          try {
            for (let x = 1; x <= after; x++) yield { x };
            throw marker;
          } finally { finalized++; }
        }
        async function* delayed() {
          await turn();
          for (const row of sync()) { await turn(); yield row; }
        }
        const prefix = after ? '[{"x":1},{"x":2},{"x":3}' : "[";
        await failed(json(["x"], asyncMode ? delayed() : sync()), prefix, evidence, marker);
        await turn();
        evidence.finalized = finalized;
        check(finalized === 1, "iteration-finalization");
      });
    }
  }
};
