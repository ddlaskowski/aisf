"use strict";

// Runs only in the trusted guest. Calling this with no parser on the host
// enumerates the independent assertions without evaluating application code.
function parserTests(parse) {
  const results = [];
  function test(label, verify) {
    if (!parse) return results.push(label);
    try { results.push(verify() === true); }
    catch { results.push(false); }
  }
  function accepts(label, input, value) {
    test(label, () => {
      const actual = parse(input);
      return JSON.stringify(actual) === JSON.stringify(value) &&
        (!actual.fields || Object.getPrototypeOf(actual.fields) === null);
    });
  }
  function invalid(input) {
    try { parse(input); return false; }
    catch (error) { return error instanceof SyntaxError; }
  }

  for (const name of ["help", "list", "summary", "exit"]) accepts(name, name, { name });
  for (const format of ["csv", "json"]) accepts("export-" + format, "export --format " + format, { name: "export", format });
  accepts("remove", "remove 7", { name: "remove", id: 7 });
  accepts("safe-id", "remove 9007199254740991", { name: "remove", id: 9007199254740991 });
  accepts("add-minutes", "add --date 2026-12-01 --project Office --minutes 31",
    { name: "add", fields: { date: "2026-12-01", project: "Office", minutes: 31 } });
  accepts("add-hours", 'add --hours 1.75 --project "Łódź – Øya 😃" --date 2026-12-01 --description ""',
    { name: "add", fields: { minutes: 105, project: "Łódź – Øya 😃", date: "2026-12-01", description: "" } });
  accepts("quoted-edit", '  edit\t2 --description "a, \\"b\\"\\\\c\\nś" --date 2026-12-03 --project "Ås Øst" --hours 7.25\t',
    { name: "edit", id: 2, fields: { description: 'a, "b"\\c\nś', date: "2026-12-03", project: "Ås Øst", minutes: 435 } });
  accepts("edit-one", "edit 1 --project Oslo", { name: "edit", id: 1, fields: { project: "Oslo" } });
  accepts("unicode-space", "\u2002summary\u00a0", { name: "summary" });
  accepts("max-line", "list".padEnd(4096), { name: "list" });
  accepts("max-field", "edit 2 --project " + "😃".repeat(512), { name: "edit", id: 2, fields: { project: "😃".repeat(512) } });
  accepts("defer-required-fields", "add --minutes 1441", { name: "add", fields: { minutes: 1441 } });
  for (const [raw, minutes] of [["8", 480], ["7.5", 450], ["7.25", 435], ["1.75", 105],
    ["0.5", 30], ["0.1", 6], ["0.05", 3], ["0", 0], ["24.00", 1440], ["24.05", 1443]]) {
    accepts("hours-" + raw, "edit 1 --hours " + raw, { name: "edit", id: 1, fields: { minutes } });
  }
  test("all-hundredths", () => {
    for (let h = 0; h < 10000; h++) {
      const line = "edit 1 --hours " + Math.floor(h / 100) + "." + String(h % 100).padStart(2, "0");
      // 60/100 reduces to 3/5. Compare using independent integer arithmetic.
      if (h % 5 ? !invalid(line) : BigInt(parse(line).fields.minutes) * 5n !== 3n * BigInt(h)) return false;
    }
    return true;
  });
  const denied = {
    blank: ["", " \t", null, 2, {}, [], "list\r", "\nhelp", "add\nlist"],
    grammar: ["unknown", "HELP", "help x", "exit x", "list x", "remove 1 x", "edit 1", "add",
      "add --project", "edit 1 --hours --date", "add --unexpected x", "add 1 --minutes 1", "add --project --x"],
    duplicate: ["add --project x --project y", "edit 1 --date x --date y", "edit 1 --description x --description y",
      ...["--minutes", "--hours"].flatMap(a => ["--minutes", "--hours"].map(b => "add " + a + " 1 " + b + " 2"))],
    quotes: ['add --project "a', 'edit 1 --project "b"x', 'add --project xy"z"', 'edit 1 --project "\\q"',
      'add --project "\\u000x"', "add --description a\\b", 'add --project "a\tb"'],
    format: ["export", "export csv", "export --format xml", "export --format CSV", "export --format csv --file a"],
    private: ["getForEdit 1", "privateNote 1", "edit 1 --privateNote x", "add --private-note y", "edit 1 --__proto__ x"],
    execution: ["import x", "add --eval x", "add --exec x", "require('node:fs')", "add --file x", "add --generator x"],
    length: ["exit".padEnd(4097), "edit 1 --description " + "a".repeat(1025), "add --project " + "😃".repeat(513)],
    id: ["", "0", "-1", "01", "1.5", "1e2", "+2", "9007199254740992", '""', '"1"'].map(x => "remove " + x),
    minutes: ["0", "-1", "01", "+2", "a", "1.5", "1e3", "10000", '"5"'].map(x => "add --minutes " + x),
    hours: ["0.01", "7.333", "2.000", "1e1", ".5", "2.", "00.5", "-1", "100", "NaN"].map(x => "add --hours " + x)
  };
  for (const [kind, values] of Object.entries(denied)) {
    values.forEach((value, i) => test("reject-" + kind + "-" + i, () => invalid(value)));
  }
  return results;
}

module.exports = { parserTests };
