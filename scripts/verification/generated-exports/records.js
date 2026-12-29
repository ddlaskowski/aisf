"use strict";

module.exports = function recordsCases({ add, check, same, gather, prepare, json, failed, jsonSuccess }) {
  // A custom iterator wraps values without implicitly awaiting them. This is
  // intentionally different from a producer that resolves its own Promises.
  function wrapped(rows) {
    return {
      [Symbol.asyncIterator]() {
        let i = 0;
        return { async next() { return i < rows.length ? { done: false, value: rows[i++] } : { done: true }; } };
      }
    };
  }
  async function invalid(producer, key = "x") {
    const rows = prepare([key], producer).records;
    let error;
    try { await rows.next(); } catch (caught) { error = caught; }
    check(error instanceof TypeError && (await rows.next()).done, "invalid-projection");
  }

  for (const [name, values, expected] of [
    ["empty-sync", [], []], ["empty-async", wrapped([]), []],
    ["single", [{ x: "a" }], ["a"]], ["multiple", [{ x: 2 }, { x: 1 }], [2, 1]],
    ["missing-null-undefined", [{}, { x: null }, { x: undefined }], [null, null, null]],
    ["finite-numbers", [{ x: 0 }, { x: -0 }, { x: -2.5 }, { x: Number.MAX_VALUE }], [0, -0, -2.5, Number.MAX_VALUE]],
    ["booleans", [{ x: true }, { x: false }], [true, false]],
    ["bigint", [{ x: 9007199254740993n }], [9007199254740993n]],
    ["null-prototype", [Object.assign(Object.create(null), { x: "own" })], ["own"]],
    ["non-enumerable", [Object.defineProperty({}, "x", { value: 17 })], [17]]
  ]) {
    add("records", name, async evidence => {
      const prepared = prepare(["x"], values);
      const rows = await gather(prepared.records);
      check(same(rows.map(r => r.x), expected) && rows.every(r => same(Reflect.ownKeys(r), ["x"])), "values");
      evidence.rows = rows.length;
    });
  }

  add("records", "ordered-private-projection", async evidence => {
    const columns = ["b", "a", "missing"];
    const row = Object.freeze({ a: 2, hidden: "private-marker", b: 1, [Symbol("hidden")]: 9 });
    const data = prepare(columns, [row]);
    columns.reverse();
    columns[0] = "hidden";
    check(Object.isFrozen(data.columns) && same(data.columns, ["b", "a", "missing"]), "mutable-columns");
    const [copy] = await gather(data.records);
    check(copy !== row && same(Reflect.ownKeys(copy), data.columns) && copy.missing === null &&
      copy.a === 2 && copy.b === 1 && !("hidden" in copy), "private-field");
    copy.a = 99;
    check(row.a === 2 && row.hidden === "private-marker", "original-changed");
    evidence.publicKeys = Reflect.ownKeys(copy);
  });

  add("unicode", "records-text", async () => {
    const text = "Łódź Tromsø 東京 👋 𝄞 e\u0301";
    const [copy] = await gather(prepare(["Å"], [{ Å: text }]).records);
    check(copy["Å"] === text, "normalized-text");
  });

  for (const [name, columns, rows] of [
    ["non-array", "x", []], ["empty", [], []], ["duplicate", ["x", "x"], []],
    ["blank", [" \t"], []], ["non-string", [3], []], ["unicode-high", ["\uD800"], []],
    ["unicode-low", ["\uDC00"], []], ["null", ["x"], null], ["non-iterable", ["x"], {}],
    ["primitive-iterable", ["x"], "abc"], ["non-callable", ["x"], { [Symbol.iterator]: true }]
  ]) {
    add("invalid-input", name, evidence => {
      for (const create of [prepare, json]) {
        let error;
        try { create(columns, rows); } catch (caught) { error = caught; }
        check(error instanceof TypeError, "expected-construction-error");
      }
      Object.assign(evidence, { phase: "construction", error: "TypeError", checked: ["records", "json"] });
    });
  }

  const cycle = {};
  cycle.self = cycle;
  for (const [name, value] of [
    ["null", null], ["undefined", undefined], ["string", "text"], ["number", 3], ["boolean", true],
    ["array", []], ["date", new Date(0)], ["function", () => 1], ["instance", new (class Entry {})()],
    ["symbol", Symbol("entry")], ["promise", Promise.resolve({ x: "replacement" })]
  ]) {
    add("invalid-record", name, async evidence => {
      await invalid([value]);
      await failed(json(["x"], [value]), "[", evidence);
    });
  }
  for (const [name, value] of [
    ["nested", {}], ["cycle", cycle], ["array", []], ["date", new Date(0)],
    ["function", () => 1], ["symbol", Symbol("cell")], ["promise", Promise.resolve(1)],
    ["nan", NaN], ["positive-infinity", Infinity], ["negative-infinity", -Infinity],
    ["unicode-high", "\uD800"], ["unicode-low", "\uDC00"]
  ]) {
    add("invalid-cell", name, async evidence => {
      await invalid([{ x: value }]);
      await failed(json(["x"], [{ x: value }]), "[", evidence);
    });
  }

  for (const field of ["ordinary", "then", "toJSON"]) {
    const group = field === "ordinary" ? "properties" : field === "then" ? "thenables" : "toJSON";
    for (const protocol of ["sync", "wrapped-async"]) {
      for (const kind of ["getter", "throwing-getter", "callable"]) for (const selected of [true, false]) {
        add(group, [protocol, kind, selected ? "selected" : "unselected"].join("-"), async evidence => {
          let reads = 0, calls = 0;
          const row = { x: "original" };
          const descriptor = kind === "callable" ? {
            value(resolve) {
              calls++;
              if (typeof resolve === "function") resolve({ x: "replacement" });
              return { x: "replacement" };
            }
          } : {
            get() {
              reads++;
              if (kind === "throwing-getter") throw new Error("unwanted-access");
              return undefined;
            }
          };
          Object.defineProperty(row, field, descriptor);
          const fresh = () => protocol === "sync" ? [row] : wrapped([row]);
          try {
            if (selected) {
              await invalid(fresh(), field);
              await failed(json([field], fresh()), "[", evidence);
            } else {
              const rows = await gather(prepare(["x"], fresh()).records);
              check(rows.length === 1 && rows[0].x === "original" && !Object.hasOwn(rows[0], field), "record-substitution");
              await jsonSuccess(json(["x"], fresh()), '[{"x":"original"}]\n', evidence);
            }
          } finally { Object.assign(evidence, { reads, calls }); }
          check(!reads && !calls && row.x === "original", "property-invoked");
        });
      }
    }
  }

  for (const field of ["then", "toJSON", "constructor", "__proto__"]) {
    add("properties", "data-" + field, async evidence => {
      const row = Object.create(null);
      Object.defineProperty(row, field, { value: "public" });
      const [copy] = await gather(prepare([field], [row]).records);
      check(copy[field] === "public" && same(Reflect.ownKeys(copy), [field]), "special-key");
      await jsonSuccess(json([field], [row]), '[{"' + field + '":"public"}]\n', evidence);
    });
  }
  add("properties", "inherited-fields-ignored", async evidence => {
    const columns = ["constructor", "__proto__", "toString"];
    const [row] = await gather(prepare(columns, [{}]).records);
    check(columns.every(key => row[key] === null), "inherited-value");
    await jsonSuccess(json(columns, [{}]), '[{"constructor":null,"__proto__":null,"toString":null}]\n', evidence);
  });

  add("protocol", "raw-promise-in-async-result", async evidence => {
    const fresh = () => wrapped([Promise.resolve({ x: "replacement" })]);
    await invalid(fresh());
    await failed(json(["x"], fresh()), "[", evidence);
  });
  add("protocol", "producer-resolved-promise", async evidence => {
    async function* input() { yield await Promise.resolve({ x: "resolved" }); }
    check((await gather(prepare(["x"], input()).records))[0].x === "resolved", "resolved-producer");
    await jsonSuccess(json(["x"], input()), '[{"x":"resolved"}]\n', evidence);
  });

  for (const [name, asyncMode] of [
    ["dual", true], ["throwing-sync-getter", true], ["changing-async", true],
    ["null-async", false], ["undefined-async", false], ["changing-sync", false]
  ]) {
    add("protocol", name, async evidence => {
      let a = 0, s = 0, opens = 0, receiver = false;
      function method() {
        opens++;
        receiver = this === producer;
        return asyncMode ? wrapped([{ x: "async" }])[Symbol.asyncIterator]() : [{ x: "sync" }][Symbol.iterator]();
      }
      const producer = {
        get [Symbol.asyncIterator]() {
          a++;
          if (name === "changing-async" && a > 1) return null;
          return asyncMode ? method : name === "null-async" ? null : undefined;
        },
        get [Symbol.iterator]() {
          s++;
          if (name === "throwing-sync-getter") throw new Error("unexpected-lookup");
          return name === "changing-sync" && s > 1 ? null : method;
        }
      };
      const data = prepare(["x"], producer);
      evidence.atConstruction = { a, s, opens };
      check(a === 1 && s === +!asyncMode && !opens, "eager-open");
      const [copy] = await gather(data.records);
      Object.assign(evidence, { a, s, opens, receiver });
      check(copy.x === (asyncMode ? "async" : "sync") && a === 1 && s === +!asyncMode &&
        opens === 1 && receiver, "protocol-selection");
    });
  }
  for (const invalid of [0, "present"]) {
    add("protocol", "non-callable-async-" + typeof invalid, evidence => {
      let a = 0, s = 0, error;
      try {
        prepare(["x"], {
          get [Symbol.asyncIterator]() { a++; return invalid; },
          get [Symbol.iterator]() { s++; return [][Symbol.iterator]; }
        });
      } catch (caught) { error = caught; }
      Object.assign(evidence, { a, s, error: error?.name });
      check(error instanceof TypeError && a === 1 && s === 0, "invalid-async-fallback");
    });
  }
};
