"use strict";

module.exports = function demonstration({ add, create, check, same, stored, summary, inspectExport, rejects, project }) {
  // Literal fixtures are independent of all five generators.
  const header = '"date","project","minutes","description"\r\n';
  const originalCsv = header + '"2026-12-01","Oslo Apartment","480",""\r\n"2026-12-02","Fornebu Office","450",""\r\n';
  const originalJson = '[{"date":"2026-12-01","project":"Oslo Apartment","minutes":480,"description":""},' +
    '{"date":"2026-12-02","project":"Fornebu Office","minutes":450,"description":""}]\n';
  const finalCsv = header + '"2026-12-02","Fornebu Office","510",""\r\n' +
    '"2026-12-03","Łódź – Przystań","90","Installation, inspection and cleanup"\r\n';
  const finalJson = '[{"date":"2026-12-02","project":"Fornebu Office","minutes":510,"description":""},' +
    '{"date":"2026-12-03","project":"Łódź – Przystań","minutes":90,"description":"Installation, inspection and cleanup"}]\n';

  async function scenario() {
    const app = create();
    const empty = summary(app, []);
    const oslo = { date: "2026-12-01", project: "Oslo Apartment", minutes: 480, privateNote: "PRIVATE-OSLO-001" };
    const office = { date: "2026-12-02", project: "Fornebu Office", minutes: 450, privateNote: "PRIVATE-FORNEBU-002" };
    const first = app.add({ ...oslo }), second = app.add({ ...office });
    check(same([first, second], [{ id: 1, ...project(oslo) }, { id: 2, ...project(office) }]), "created-entries");
    const initial = summary(app, [oslo, office]);
    async function compare(rows, expectedCsv, expectedJson, actual) {
      const csv = await inspectExport("csv", app.exportCsv(), rows);
      const json = await inspectExport("json", app.exportJson(), rows);
      check(csv.text === expectedCsv && json.text === expectedJson && csv.totalMinutes === actual.totalMinutes &&
        json.totalMinutes === actual.totalMinutes && csv.count === actual.count && json.count === actual.count,
        "serialization-disagreement");
      return { csv, json };
    }
    const original = await compare([oslo, office], originalCsv, originalJson, initial);
    check(original.csv.bytes === 122 && original.json.bytes === 162 && initial.totalMinutes === 930 &&
      initial.totalTime === "15:30", "initial-values");

    const edit = app.update(second.id, { minutes: 510 });
    const later = { ...office, minutes: 510 };
    check(same(edit, { id: 2, ...project(later) }), "incorrect-edit");
    const updated = summary(app, [oslo, later]);
    check(updated.totalMinutes === 990 && updated.totalTime === "16:30" &&
      app.getForEdit(1).privateNote === oslo.privateNote && app.getForEdit(2).privateNote === office.privateNote,
      "updated-values");
    const before = stored(app);
    const error = rejects(() => app.update(first.id, { minutes: -30 }), RangeError, "Expected 1 to 1440 whole minutes.");
    const afterRejection = summary(app, [oslo, later]);
    check(same(before, stored(app)) && same(afterRejection, updated), "invalid-edit-mutated-state");

    app.remove(first.id);
    rejects(() => app.getForEdit(first.id), RangeError);
    const removed = summary(app, [later]);
    check(removed.totalMinutes === 510 && removed.totalTime === "8:30" && removed.count === 1, "removal-values");
    const lodz = { date: "2026-12-03", project: "Łódź – Przystań", minutes: 90,
      description: "Installation, inspection and cleanup" };
    const third = app.add({ ...lodz });
    check(same(third, { id: 3, ...project(lodz) }) && same(app.list(), [edit, third]), "new-entry");
    const final = summary(app, [later, lodz]);
    const exported = await compare([later, lodz], finalCsv, finalJson, final);
    check(final.totalMinutes === 600 && final.totalTime === "10:00" &&
      !/Oslo Apartment|PRIVATE-OSLO-001/.test(JSON.stringify(stored(app))), "final-values");
    const result = { empty, first, second, initial, original, edit, updated,
      rejection: { error: error.name, message: error.message, allStoredFieldsPreserved: true },
      afterRejection, removed, third, final, exported };
    check(!/privateNote|PRIVATE-/.test(JSON.stringify(result)), "private-demonstration");
    return result;
  }

  add("demonstration", "complete-and-repeat", async evidence => {
    const first = await scenario();
    const repeat = await scenario();
    check(same(first, repeat), "nonrepeatable");
    Object.assign(evidence, first, { repeated: true, identicalBytesAndResults: true });
  });
};
