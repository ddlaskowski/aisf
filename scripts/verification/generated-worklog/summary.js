"use strict";

module.exports = function summaryCases({ add, create, input, check, same, summary, rejects, stored }) {
  for (const [parts, totalMinutes, totalTime] of [
    [[], 0, "0:00"], [[1], 1, "0:01"], [[59], 59, "0:59"], [[60], 60, "1:00"], [[61], 61, "1:01"],
    [[450], 450, "7:30"], [[480], 480, "8:00"], [[480, 450], 930, "15:30"], [[1440], 1440, "24:00"],
    [[1440, 60], 1500, "25:00"], [[1440, 1440, 1440, 1440, 241], 6001, "100:01"]
  ]) {
    add("time", String(totalMinutes), evidence => {
      const app = create(), rows = parts.map(minutes => input({ minutes }));
      for (const row of rows) app.add(row);
      const value = summary(app, rows);
      check(value.totalMinutes === totalMinutes && value.totalTime === totalTime, "time-format");
      Object.assign(evidence, { minutes: value.totalMinutes, time: value.totalTime });
    });
  }

  const projects = ["Oslo Apartment", "Fornebu Office", "Łódź – Przystań", "Tromsø – Sørøya", "constructor",
    "__proto__", "Ålesund", "Zürich", "oslo apartment", "10", "2", "İzmir", "Istanbul", "e\u0301", "é", "🛠️"];
  const dates = ["2026-12-03", "2026-12-01", "0001-01-01", "2026-12-02", "9999-12-31"];
  add("grouping", "date-project-intersections", evidence => {
    const app = create();
    const rows = [
      input({ date: dates[0] }), input({ project: projects[1], minutes: 25 }), input({ minutes: 30 }),
      input({ date: dates[0], minutes: 1440 }), input({ date: dates[0], project: projects[1], minutes: 15 })
    ];
    for (const row of rows) app.add(row);
    evidence.initial = summary(app, rows);
    const patch = { project: projects[2], date: dates[2], minutes: 61 };
    app.update(1, patch);
    rows[0] = { ...rows[0], ...patch };
    evidence.edited = summary(app, rows);
    app.remove(1);
    evidence.removed = summary(app, rows.slice(1));
    check(!evidence.removed.byProject.some(v => v.project === projects[2]), "retained-empty-group");
  });
  add("grouping", "trim-case-and-unicode", evidence => {
    const rows = projects.flatMap(project => [input({ project }), input({ project, minutes: 1 })]);
    const app = create();
    for (const row of rows) app.add({ ...row, project: " " + row.project + "\t" });
    const result = summary(app, rows);
    check(result.byProject.length === projects.length && result.byProject.every(group => group.minutes === 481),
      "conflated-projects");
    evidence.keys = result.byProject.map(g => g.project);
  });
  add("grouping", "different-locale-input-orders", evidence => {
    // Feed the same entries in genuinely different ICU collation orders.
    // The pinned implementation must use code units for the returned groups.
    const rows = projects.map((project, i) => input({ project, minutes: i + 1, date: dates[i % dates.length] }));
    const orders = new Set(), locales = ["en-US", "pl-PL", "sv-SE", "tr-TR"];
    let first;
    for (const locale of locales) {
      const collator = new Intl.Collator(locale);
      const ordered = [...rows].sort((a, b) => collator.compare(a.project, b.project));
      orders.add(JSON.stringify(ordered.map(r => r.project)));
      const app = create();
      for (const row of ordered) app.add(row);
      const result = summary(app, rows);
      first ??= result;
      check(same(result, first), "locale-sensitive");
    }
    check(orders.size > 1, "no-order-variation");
    Object.assign(evidence, { locales, distinctOrders: orders.size, result: first });
  });

  // An ordered array is the oracle for a deterministic series of mixed edits.
  // Never use the session's own list or computed sums to fill expected rows.
  add("grouping", "mixed-operation-reference", evidence => {
    const rows = [], app = create();
    let state = 17431, nextId = 1, updated = 0, removed = 0, rejected = 0;
    const pick = n => {
      state = (state * 48271) % 2147483647;
      return state % n;
    };
    for (let i = 0; i < 512; i++) {
      const action = pick(8), index = pick(rows.length || 1);
      const fields = { project: projects[pick(projects.length)], date: dates[pick(dates.length)], minutes: 1 + pick(1440) };
      if (!rows.length || action < 3) {
        const data = { ...fields, description: "entry " + i, privateNote: "PRIVATE-" + i };
        rows.push({ id: nextId, ...data });
        check(app.add(data).id === nextId, "unexpected-id");
        nextId++;
      } else if (action < 5) {
        app.update(rows[index].id, fields);
        Object.assign(rows[index], fields);
        updated++;
      } else if (action === 5) {
        app.remove(rows[index].id);
        rows.splice(index, 1);
        removed++;
      } else {
        const invalid = { ...fields, minutes: 1441 };
        if (action === 6) rejects(() => app.add(invalid), RangeError);
        else rejects(() => app.update(rows[index].id, invalid), RangeError);
        rejected++;
      }
      check(same(stored(app), rows), "model-state");
      summary(app, rows);
    }
    Object.assign(evidence, { created: nextId - 1, updated, removed, rejected, count: rows.length, checks: 512 });
  }, 15000);
};
