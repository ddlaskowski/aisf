"use strict";

module.exports = function exportCases({ add, create, input, check, same, summary, inspectExport, turn }) {
  const marker = 'PRIVATE-Łódź "Tromsø"\nsecond line 🛠️';
  const original = input({ privateNote: marker, description: "Initial" });
  const changed = input({ minutes: 1, project: "Other", description: "Later" });
  const header = '"date","project","minutes","description"\r\n';
  add("privacy", "public-results-and-private-edit", () => {
    const app = create();
    const first = app.add({ ...original });
    const updated = app.update(first.id, { privateNote: marker + "-NEW" });
    const fields = ["id", "date", "project", "minutes", "description"];
    check([first, updated, ...app.list()].every(row => same(Reflect.ownKeys(row), fields)), "public-fields");
    const result = summary(app, [original]);
    check(!/privateNote|PRIVATE-/.test(JSON.stringify([first, updated, app.list(), result])), "private-result");
    check(app.getForEdit(1).privateNote === marker + "-NEW", "missing-edit-note");
  });

  for (const format of ["csv", "json"]) {
    const csv = format === "csv";
    const stream = (app, ...args) => csv ? app.exportCsv(...args) : app.exportJson(...args);
    add(format, "empty", async evidence => {
      const result = await inspectExport(format, stream(create()), []);
      check(result.text === (csv ? header : "[]\n"), "empty-bytes");
      Object.assign(evidence, result);
    });
    add(format, "unicode-quotes-newlines", async evidence => {
      const app = create();
      const row = input({ project: 'Łódź, "Przystań"', description: "Tromsø\r\nLine 2\n👷", privateNote: marker });
      app.add(row);
      const result = await inspectExport(format, stream(app), [row]);
      const expected = csv ? header + '"2026-12-01","Łódź, ""Przystań""","480","Tromsø\r\nLine 2\n👷"\r\n'
        : '[{"date":"2026-12-01","project":"Łódź, \\"Przystań\\"","minutes":480,"description":"Tromsø\\r\\nLine 2\\n👷"}]\n';
      check(result.text === expected, "escaped-bytes");
      Object.assign(evidence, result);
    });
    add(format, "literal-formulas", async evidence => {
      const app = create();
      const rows = ["=1+1", "+2", "-3", "@value"].map(description => input({ description }));
      for (const row of rows) app.add(row);
      const result = await inspectExport(format, stream(app), rows);
      check(rows.every(row => result.text.includes('"' + row.description + '"')), "altered-formula");
      evidence.count = result.count;
    });
    add("privacy", format + "-fixed-fields", async evidence => {
      const app = create();
      app.add({ ...original });
      const result = await inspectExport(format, stream(app, ["privateNote", "id"], [app.getForEdit(1)]), [original]);
      const plain = await inspectExport(format, stream(app), [original]);
      check(same(result, plain) && !result.text.includes('"id"'), "overridden-columns");
      app.update(1, { privateNote: "PRIVATE-new" });
      check(same(plain, await inspectExport(format, stream(app), [original])), "note-disclosure");
      Object.assign(evidence, { bytes: result.bytes, identical: true });
    });
    add("snapshot", format + "-edit-remove-add", async evidence => {
      const app = create();
      app.add({ ...original });
      app.add(input({ project: "Removed", minutes: 61, privateNote: marker }));
      const first = stream(app);
      check(!first.readableDidRead, "already-read");
      app.update(1, { ...changed });
      app.remove(2);
      app.add(input({ project: "New", minutes: 90 }));
      const later = stream(app);
      const initial = await inspectExport(format, first, [original, input({ project: "Removed", minutes: 61 })]);
      const current = await inspectExport(format, later, [changed, input({ project: "New", minutes: 90 })]);
      check(initial.totalMinutes === 541 && current.totalMinutes === 91 && initial.text !== current.text, "snapshot");
      Object.assign(evidence, { before: initial.totalMinutes, after: current.totalMinutes, firstBytes: initial.bytes,
        laterBytes: current.bytes });
    });
    add("snapshot", format + "-empty-before-add", async () => {
      const app = create(), before = stream(app);
      app.add({ ...original });
      await inspectExport(format, before, []);
      await inspectExport(format, stream(app), [original]);
    });
    add("streaming", format + "-two-simultaneous-consumers", async () => {
      const app = create();
      const rows = Array.from({ length: 64 }, (_, i) => input({ minutes: 1 + i, privateNote: marker }));
      for (const row of rows) app.add(row);
      const [a, b] = await Promise.all([inspectExport(format, stream(app), rows), inspectExport(format, stream(app), rows)]);
      check(same(a, b), "stream-interference");
      summary(app, rows);
    });
    add("streaming", format + "-pause-resume", async evidence => {
      const app = create();
      const rows = Array.from({ length: 64 }, (_, i) => input({ minutes: i + 1, description: "é".repeat(32) }));
      for (const row of rows) app.add(row);
      const expected = await inspectExport(format, stream(app), rows);
      const actual = stream(app);
      let bytes = 0, paused = false, chunks = [], failed = false;
      const closed = new Promise(resolve => actual.once("close", resolve));
      actual.once("error", () => { failed = true; });
      const gate = new Promise(resolve => actual.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > 32768) return actual.destroy();
        chunks.push(chunk);
        if (!paused && bytes >= 300) {
          paused = true;
          actual.pause();
          resolve();
        }
      }));
      try {
        await Promise.race([gate, closed]);
        const held = bytes;
        await turn();
        await turn();
        check(paused && actual.isPaused() && bytes === held && held < expected.bytes, "pause");
        actual.resume();
        await closed;
        check(!failed && actual.readableEnded && Buffer.concat(chunks).equals(Buffer.from(expected.text)), "resume");
        Object.assign(evidence, { pausedBytes: held, bytes });
      } finally { actual.destroy(); }
    });
    for (const stop of ["break", "destroy"]) {
      add("cleanup", format + "-" + stop, async evidence => {
        const app = create();
        const rows = Array.from({ length: 64 }, (_, i) => input({ minutes: i + 1 }));
        for (const row of rows) app.add(row);
        const partial = stream(app), errors = [];
        const closed = new Promise(resolve => partial.once("close", resolve));
        partial.on("error", error => errors.push(error.code));
        let consumed = 0;
        if (stop === "break") {
          for await (const chunk of partial) { consumed += chunk.length; if (consumed > 100) break; }
        } else {
          partial.on("data", chunk => { consumed += chunk.length; if (consumed > 100) partial.destroy(); });
        }
        await closed;
        await turn();
        const result = await inspectExport(format, stream(app), rows);
        check(partial.closed && partial.destroyed && consumed > 100 && consumed < result.bytes &&
          errors.every(code => stop === "break" && code === "ABORT_ERR"), "cancel");
        summary(app, rows);
        Object.assign(evidence, { consumed, closed: partial.closed, errors, freshBytes: result.bytes });
      });
    }
  }
};
