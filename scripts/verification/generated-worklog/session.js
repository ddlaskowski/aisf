"use strict";

module.exports = function sessionCases({ add, create, input, check, same, rejects, stored, project, summary, inspectExport }) {
  const full = input({ description: "Installation of wooden flooring", privateNote: "PRIVATE-internal" });
  const second = input({ date: "2026-12-02", project: "Fornebu Office", minutes: 450 });
  const visible = (id, fields) => ({ id, ...project(fields) });
  const withEntries = () => {
    const app = create();
    app.add({ ...full });
    app.add({ ...second });
    return app;
  };

  add("creation", "empty-and-frozen-api", () => {
    const app = create();
    check(Object.isFrozen(app) && same(Reflect.ownKeys(app),
      ["add", "update", "remove", "getForEdit", "list", "summary", "exportCsv", "exportJson"]), "session-api");
    check(same(app.list(), []), "nonempty");
    summary(app, []);
    rejects(() => app.getForEdit(1), RangeError);
  });
  add("creation", "optional-defaults", () => {
    const app = create();
    const first = app.add(input());
    check(same(first, visible(1, input())) && same(app.getForEdit(1), { ...first, privateNote: "" }), "defaults");
  });
  add("creation", "equal-entries-preserve-order", () => {
    const app = withEntries();
    check(same(app.add({ ...full }), visible(3, full)), "duplicate");
    check(same(app.list(), [visible(1, full), visible(2, second), visible(3, full)]), "insertion-order");
    summary(app, [full, second, full]);
  });
  add("creation", "copy-on-insert", () => {
    const app = create(), supplied = { ...full };
    app.add(supplied);
    Object.assign(supplied, second, { privateNote: "changed", description: "changed" });
    check(same(app.getForEdit(1), { id: 1, ...full }), "input-alias");
  });
  add("identifiers", "only-successful-add-advances", evidence => {
    const app = create();
    rejects(() => app.add({}), TypeError);
    const ids = [app.add(input()).id];
    rejects(() => app.add(input({ id: 10 })), TypeError);
    rejects(() => app.add(input({ minutes: -1 })), RangeError);
    ids.push(app.add(input()).id);
    rejects(() => app.update(1, { id: 4 }), TypeError);
    app.remove(2);
    app.remove(1);
    ids.push(app.add(input()).id);
    check(same(ids, [1, 2, 3]), "id-sequence");
    evidence.ids = ids;
  });
  add("identifiers", "exact-id-lookup", () => {
    const app = withEntries(), before = stored(app);
    for (const id of ["1", 1n, new Number(1), 0, -0, -1, 1.5, 3, Infinity, NaN, undefined, null, true, {}]) {
      for (const op of [() => app.getForEdit(id), () => app.update(id, { minutes: 1 }), () => app.remove(id)]) {
        rejects(op, RangeError, "Unknown entry.");
      }
    }
    check(same(stored(app), before), "coerced-id");
  });

  for (const [label, patch] of [
    ["date", { date: "2000-02-29" }], ["project", { project: "  Łódź – Przystań " }],
    ["minutes", { minutes: 510 }], ["description", { description: '  "Changed",\nsecond line  ' }],
    ["private-note", { privateNote: "PRIVATE-edited" }],
    ["several", { ...second, description: "Install", privateNote: "PRIVATE-changed" }],
    ["clear-optional", { privateNote: "", description: "" }]
  ]) {
    add("editing", label, () => {
      const app = withEntries(), supplied = { ...patch };
      const edited = app.update(1, supplied);
      check(same(supplied, patch), "changed-patch");
      Object.assign(supplied, { minutes: 1, description: "changed" });
      const expected = { ...full, ...patch, project: (patch.project ?? full.project).trim() };
      check(same(app.getForEdit(1), { id: 1, ...expected }) && same(edited, visible(1, expected)), "incorrect-edit");
      check(same(app.list(), [edited, visible(2, second)]), "unstable-edit-order");
      summary(app, [expected, second]);
    });
  }
  for (const [label, id, patch, Type] of [
    ["empty", 1, {}, TypeError], ["unknown-field", 1, { project: "partial", unknown: 1 }, TypeError],
    ["replace-id", 1, { minutes: 1, id: 3 }, TypeError], ["missing-id", 9, { minutes: 30 }, RangeError],
    ["invalid-date", 1, { project: "partial", date: "2001-02-29" }, RangeError],
    ["invalid-minutes", 1, { privateNote: "", minutes: -30 }, RangeError],
    ["invalid-project", 2, { minutes: 1, project: " " }, TypeError],
    ["invalid-note", 1, { minutes: 1, privateNote: null }, TypeError]
  ]) {
    add("editing", "reject-" + label, () => {
      const app = withEntries(), before = stored(app);
      rejects(() => app.update(id, patch), Type);
      check(same(before, stored(app)) && same(app.list(), [visible(1, full), visible(2, second)]), "partial-update");
      summary(app, [full, second]);
    });
  }

  add("removal", "only-selected-row", () => {
    const app = withEntries();
    app.add(input({ project: "Last" }));
    const [first, , last] = stored(app);
    check(app.remove(2) === undefined && same(stored(app), [first, last]), "wrong-removal");
    rejects(() => app.getForEdit(2), RangeError);
    rejects(() => app.update(2, { project: "Revived" }), RangeError);
    summary(app, [first, last]);
  });
  add("removal", "missing-and-repeated", () => {
    const app = withEntries();
    rejects(() => app.remove(9), RangeError);
    app.remove(1);
    rejects(() => app.remove(1), RangeError);
    check(same(app.list(), [visible(2, second)]), "collateral-removal");
  });
  add("removal", "remove-last", () => {
    const app = create();
    app.add(input());
    app.remove(1);
    check(same(app.list(), []), "nonempty");
    summary(app, []);
    check(app.add(input()).id === 2, "reused-id");
  });

  add("privacy", "immutable-edit-view", () => {
    const app = withEntries(), initial = app.getForEdit(1);
    check(Object.isFrozen(initial) && !Reflect.set(initial, "minutes", 4) &&
      !Reflect.deleteProperty(initial, "privateNote") && initial.privateNote === full.privateNote, "mutable-edit-view");
    app.update(1, { privateNote: "PRIVATE-new" });
    const updated = app.getForEdit(1);
    check(initial.privateNote === full.privateNote && initial !== updated && Object.isFrozen(updated) &&
      updated.privateNote === "PRIVATE-new", "retained-edit-view");
  });
  add("privacy", "detached-public-copies", () => {
    const app = create(), first = app.add({ ...full }), updated = app.update(1, { minutes: 61 });
    const expected = { ...full, minutes: 61 };
    first.project = updated.project = "changed";
    const list = app.list();
    list[0].minutes = -1;
    list[0].privateNote = "changed";
    list.splice(0, 1, { id: 2 });
    const totals = app.summary();
    totals.totalMinutes = -1;
    totals.byProject[0].project = "changed";
    totals.byDate.length = 0;
    check(same(app.getForEdit(1), { id: 1, ...expected }) && same(app.list(), [visible(1, expected)]), "public-alias");
    summary(app, [expected]);
  });
  add("sessions", "interleaved-collections-and-counters", () => {
    const left = withEntries(), right = create();
    check(right.add(second).id === 1, "shared-id");
    left.update(1, { minutes: 61 });
    left.remove(2);
    check(right.add(second).id === 2 && left.add(full).id === 3, "id-leak");
    right.remove(1);
    check(same(right.list(), [visible(2, second)]) && left.getForEdit(1).privateNote === full.privateNote, "shared-state");
    summary(left, [{ ...full, minutes: 61 }, full]);
    summary(right, [second]);
  });
  for (const format of ["csv", "json"]) {
    add("sessions", format + "-independent-exports", async evidence => {
      const a = withEntries(), b = create();
      b.add(second);
      const stream = app => format === "csv" ? app.exportCsv() : app.exportJson();
      const [left, right] = await Promise.all([
        inspectExport(format, stream(a), [full, second]), inspectExport(format, stream(b), [second])
      ]);
      check(left.text !== right.text && left.totalMinutes === 930 && right.totalMinutes === 450, "shared-exports");
      evidence.totals = [left.totalMinutes, right.totalMinutes];
    });
  }
};
