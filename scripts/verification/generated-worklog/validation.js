"use strict";

module.exports = function validationCases({ add, read, create, input, check, same, rejects, stored }) {
  // Exercise the standalone validator and both mutation paths with the same
  // bad field. Verify that even the hidden notes and next ID are unchanged.
  function badField(group, label, patch, Type) {
    add(group, "reject-" + label, evidence => {
      const row = input(patch), app = create();
      app.add(input({ privateNote: "PRIVATE-original" }));
      const before = stored(app);
      rejects(() => read(row), Type);
      rejects(() => read(patch, true), Type);
      rejects(() => app.add(row), Type);
      rejects(() => app.update(1, patch), Type);
      check(same(before, stored(app)) && app.add(input()).id === 2, "rejection-mutated-session");
      evidence.error = Type.name;
    });
  }

  for (const date of ["0001-01-01", "1900-02-28", "2000-02-29", "2024-02-29", "2026-12-31", "9999-12-31"]) {
    add("calendar", "accept-" + date, () => {
      check(read(input({ date })).date === date && create().add(input({ date })).date === date, "changed-date");
    });
  }
  for (const date of ["0000-01-01", "1900-02-29", "2023-02-29", "2026-02-29", "2026-04-31", "2026-00-01",
    "2026-13-01", "2026-01-00", "2026-01-32", "2026-1-1", "10000-01-01"]) {
    badField("calendar", date, { date }, RangeError);
  }
  for (const [label, date] of [["timestamp", "2026-12-01T00:00:00Z"], ["timestamp-invalid", "2026-12-01T25:79"],
    ["leading-space", " 2026-12-01"], ["trailing-space", "2026-12-01 "], ["newline", "2026-12-01\n"],
    ["slashes", "2026/12/01"], ["empty", ""], ["date-object", new Date(0)], ["number", 20261201], ["null", null]]) {
    badField("calendar", label, { date }, typeof date === "string" ? RangeError : TypeError);
  }
  add("calendar", "all-leap-years", evidence => {
    // UTC normalization in a separate oracle avoids the Date constructor's
    // special treatment of numeric years in 0..99. No text parsing is involved.
    let accepted = 0;
    const probe = new Date(0);
    for (let year = 1; year <= 9999; year++) {
      probe.setUTCFullYear(year, 1, 29);
      const date = String(year).padStart(4, "0") + "-02-29";
      if (probe.getUTCMonth() === 1) {
        check(read(input({ date })).date === date, "missed-leap");
        accepted++;
      } else rejects(() => read(input({ date })), RangeError);
    }
    check(accepted === 2424, "leap-count");
    Object.assign(evidence, { years: 9999, accepted, rejected: 9999 - accepted });
  });
  add("calendar", "month-ends-across-gregorian-cycle", evidence => {
    const probe = new Date(0);
    let months = 0;
    for (let y = 1801; y <= 2200; y++) for (let m = 1; m <= 12; m++) {
      probe.setUTCFullYear(y, m, 0);
      const prefix = y + "-" + String(m).padStart(2, "0") + "-";
      const end = probe.getUTCDate();
      check(read(input({ date: prefix + end })).date === prefix + end, "month-end");
      rejects(() => read(input({ date: prefix + (end + 1) })), RangeError);
      months++;
    }
    evidence.months = months;
  });

  for (const minutes of [1, 15, 59, 60, 450, 480, 1440]) {
    add("duration", "accept-" + minutes, () => {
      const value = input({ minutes });
      check(read(value).minutes === minutes && create().add(value).minutes === minutes, "changed-duration");
    });
  }
  for (const [label, minutes] of [["zero", 0], ["negative-zero", -0], ["negative", -1], ["fraction", 7.5],
    ["above-day", 1441], ["text", "480"], ["nan", NaN], ["infinity", Infinity], ["negative-infinity", -Infinity],
    ["null", null], ["undefined", undefined], ["bigint", 480n], ["true", true], ["false", false], ["object", {}],
    ["boxed", new Number(60)], ["array", [60]]]) {
    badField("duration", label, { minutes }, RangeError);
  }
  add("duration", "no-coercion", evidence => {
    let calls = 0;
    const minutes = { valueOf() { calls++; return 60; }, toString() { calls++; return "60"; } };
    rejects(() => read(input({ minutes })), RangeError);
    evidence.calls = calls;
    check(!calls, "coerced-value");
  });

  for (const [label, project, expected] of [
    ["ordinary", "Oslo Apartment", "Oslo Apartment"], ["trim", "\t  Oslo Apartment \u00A0", "Oslo Apartment"],
    ["internal", "  A   b\tC ", "A   b\tC"], ["polish", "Łódź – Przystań", "Łódź – Przystań"],
    ["norwegian", "Tromsø – Sørøya", "Tromsø – Sørøya"], ["emoji", "🛠️ Team 👷", "🛠️ Team 👷"],
    ["quotes", '"North"', '"North"'], ["comma", "A,B", "A,B"], ["combining", "e\u0301", "e\u0301"]
  ]) {
    add("project", "accept-" + label, () => {
      const row = input({ project });
      check(read(row).project === expected && create().add(row).project === expected && row.project === project,
        "project-normalization");
    });
  }
  for (const [label, project] of [["empty", ""], ["blank", " \t\n\u00A0"], ["high-surrogate", "A\uD800"],
    ["low-surrogate", "\uDC00B"], ["number", 3], ["array", []], ["object", {}], ["null", null], ["boolean", true]]) {
    badField("project", label, { project }, TypeError);
  }

  for (const key of ["description", "privateNote"]) {
    for (const [label, value] of [["high-surrogate", "a\uD800"], ["low-surrogate", "\uDC00"], ["null", null],
      ["undefined", undefined], ["number", 42], ["nested", {}]]) {
      badField("invalid-input", key + "-" + label, { [key]: value }, TypeError);
    }
  }
  for (const [label, row] of [
    ["array", []], ["instance", new (class Entry {})()], ["date", new Date(0)], ["string", "entry"], ["number", 1],
    ["boolean", false], ["null", null], ["undefined", undefined], ["function", () => 1], ["symbol", Symbol("entry")],
    ["promise", Promise.resolve(input())], ["empty", {}], ["inherited", Object.create(input())],
    ["unknown", input({ extra: 1 })], ["symbol-field", input({ [Symbol("secret")]: 9 })],
    ["manual-id", input({ id: 1 })], ["prototype-key", input({ ["__proto__"]: "x" })],
    ["hidden-unknown", Object.defineProperty(input(), "internal", { value: 1 })]
  ]) {
    add("invalid-input", "reject-" + label, () => {
      const app = create();
      rejects(() => read(row), TypeError);
      rejects(() => app.add(row), TypeError);
      check(app.add(input()).id === 1, "invalid-id");
      const before = stored(app);
      rejects(() => app.update(1, row), TypeError);
      check(same(before, stored(app)), "changed-on-error");
    });
  }
  for (const key of ["date", "project", "minutes"]) {
    add("invalid-input", "missing-" + key, () => {
      const row = input();
      delete row[key];
      rejects(() => read(row), TypeError, "Missing required field.");
      rejects(() => create().add(row), TypeError);
      check(same({ ...read(row, true) }, row), "valid-partial");
    });
  }
  for (const key of ["project", "minutes", "date", "description", "privateNote", "then", "unknown"]) {
    add("invalid-input", "accessor-" + key, evidence => {
      let reads = 0;
      const row = Object.defineProperty(input(), key, { get() { reads++; return "never"; } });
      const app = create();
      app.add(input());
      const before = stored(app);
      rejects(() => read(row), TypeError);
      rejects(() => app.add(row), TypeError);
      rejects(() => app.update(1, row), TypeError);
      evidence.reads = reads;
      check(!reads && same(stored(app), before), "accessor-invoked");
    });
  }
  add("creation", "null-prototype-and-hidden-data", () => {
    const row = Object.assign(Object.create(null), input());
    Object.defineProperty(row, "description", { value: "  hidden data  " });
    const parsed = read(row), app = create();
    check(Object.getPrototypeOf(parsed) === null && parsed.description === "  hidden data  ", "null-prototype");
    check(app.add(row).description === "  hidden data  ", "hidden-value");
    const patch = Object.assign(Object.create(null), { minutes: 1 });
    check(app.update(1, patch).minutes === 1, "null-patch");
  });
};
