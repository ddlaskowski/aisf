"use strict";

// Fixed synthetic inputs and independent expected outcomes. No reference
// parser, mutable application model, or export implementation on the host.
const empty = { count: 0, totalMinutes: 0, totalTime: "0:00", byDate: [], byProject: [] };
const closed = { closed: true };
const syntax = { ok: false, error: "invalid-command" };
const domain = { ok: false, error: "invalid-entry" };
const tooLarge = { ok: false, error: "output-limit" };

function reference() {
  const oslo = { id: 1, date: "2026-12-01", project: "Oslo Apartment", minutes: 480, description: "" };
  const office = { id: 2, date: "2026-12-02", project: "Fornebu Office", minutes: 450, description: "" };
  const updated = { ...office, minutes: 510 };
  const third = { id: 3, date: "2026-12-03", project: "Łódź – Przystań", minutes: 90,
    description: "Installation, inspection and cleanup" };
  const first = {
    count: 2, totalMinutes: 930, totalTime: "15:30",
    byDate: [{ date: oslo.date, minutes: 480 }, { date: office.date, minutes: 450 }],
    byProject: [{ project: office.project, minutes: 450 }, { project: oslo.project, minutes: 480 }]
  };
  const edited = {
    count: 2, totalMinutes: 990, totalTime: "16:30",
    byDate: [{ date: oslo.date, minutes: 480 }, { date: office.date, minutes: 510 }],
    byProject: [{ project: office.project, minutes: 510 }, { project: oslo.project, minutes: 480 }]
  };
  const single = {
    count: 1, totalMinutes: 510, totalTime: "8:30",
    byDate: [{ date: office.date, minutes: 510 }], byProject: [{ project: office.project, minutes: 510 }]
  };
  const last = {
    count: 2, totalMinutes: 600, totalTime: "10:00",
    byDate: [{ date: office.date, minutes: 510 }, { date: third.date, minutes: 90 }],
    byProject: [{ project: office.project, minutes: 510 }, { project: third.project, minutes: 90 }]
  };
  const csv = '"date","project","minutes","description"\r\n"2026-12-01","Oslo Apartment","480",""\r\n"2026-12-02","Fornebu Office","450",""\r\n';
  const json = '[{"date":"2026-12-01","project":"Oslo Apartment","minutes":480,"description":""},{"date":"2026-12-02","project":"Fornebu Office","minutes":450,"description":""}]\n';
  const finalJson = '[{"date":"2026-12-02","project":"Fornebu Office","minutes":510,"description":""},' +
    '{"date":"2026-12-03","project":"Łódź – Przystań","minutes":90,"description":"Installation, inspection and cleanup"}]\n';
  return [
    ["empty", "summary", empty],
    ["add-first", 'add --date 2026-12-01 --project "Oslo Apartment" --hours 8', oslo],
    ["add-second", 'add --date 2026-12-02 --project "Fornebu Office" --hours 7.5', office],
    ["total-1530", "summary", first],
    ["insertion-order", "list", [oslo, office]],
    ["exact-csv", "export --format csv", { format: "csv", text: csv }, 122],
    ["exact-json", "export --format json", { format: "json", text: json }, 162],
    ["edit", "edit 2 --minutes 510", updated],
    ["total-1630", "summary", edited],
    ["reject-negative", "edit 1 --minutes -30", syntax],
    ["unchanged", "summary", edited],
    ["remove-first", "remove 1", { removed: 1 }],
    ["total-0830", "summary", single],
    ["international", 'add --date 2026-12-03 --project "Łódź – Przystań" --minutes 90 --description "Installation, inspection and cleanup"', third],
    ["total-1000", "summary", last],
    ["updated-json", "export --format json", { format: "json", text: finalJson }],
    ["exit", "exit", closed]
  ];
}

function boundaries() {
  const a = { id: 1, date: "2024-02-29", project: "Ås", minutes: 1440, description: "" };
  const b = { id: 2, date: "2024-01-01", project: "Ås", minutes: 435, description: "" };
  const c = { id: 3, date: "2024-01-01", project: "Gdańsk", minutes: 6, description: "" };
  const edited = { ...c, description: 'Inspection,\n"North" \\ 😃' };
  const grouped = {
    count: 3, totalMinutes: 1881, totalTime: "31:21",
    byDate: [{ date: b.date, minutes: 441 }, { date: a.date, minutes: 1440 }],
    byProject: [{ project: c.project, minutes: 6 }, { project: a.project, minutes: 1875 }]
  };
  return [
    ["empty-command", "", syntax], ["still-empty", "list", []],
    ["missing-field", "add --project Oslo --minutes 5", domain],
    ["bad-date", "add --date 2023-02-29 --project Ås --minutes 8", domain],
    ["bad-project", 'add --date 2024-02-29 --project " " --minutes 8', domain],
    ["zero-hours", "add --date 2024-02-29 --project Ås --hours 0", domain],
    ["above-day", "add --date 2024-02-29 --project Ås --minutes 1441", domain],
    ["no-id-consumed", 'add --project " Ås " --date 2024-02-29 --hours 24 --description ""', a],
    ["missing-id", "remove 9", domain],
    ["invalid-edit", "edit 1 --project Changed --minutes 1441", domain],
    ["invalid-minute", "edit 1 --project Changed --hours 0.01", syntax],
    ["atomic", "list", [a]],
    ["duplicate-name", 'add --date 2024-01-01 --project Ås --hours 7.25', b],
    ["international", 'add --project Gdańsk --hours 0.1 --date 2024-01-01', c],
    ["edit-description", 'edit 3 --description "Inspection,\\n\\"North\\" \\\\ 😃"', edited],
    ["edit-many", 'edit 3 --date 2024-01-01 --hours 0.10 --project Gdańsk --description ""', c],
    ["over-a-day", "summary", grouped], ["deterministic", "summary", grouped],
    ["remove", "remove 3", { removed: 3 }], ["repeat-remove", "remove 3", domain],
    ["order-retained", "list", [a, b]], ["exit", "exit", closed]
  ];
}

function privacy() {
  const description = '$(inert) ; | & \u001b[31m\u009b\u0007\u202e\n\t"\\';
  const date = "2026-12-01", project = "=1+2";
  const record = { id: 1, date, project, minutes: 1, description };
  const attempts = [
    "privateNote 1", "getForEdit 1", "edit 1 --privateNote TEST_ONLY", "add --privateNote TEST_ONLY",
    "edit 1 --private-note TEST_ONLY", "book.getForEdit(1)", "exportJson", "constructor",
    "__proto__", "edit 1 --__proto__ TEST_ONLY", "edit 1 --constructor TEST_ONLY", "toString",
    'import("node:fs")', "node -e synthetic", "list ./notes", "export --format json --file ./notes",
    "export --format csv --output /tmp/other", "help && synthetic", "$(synthetic)", "exit --force",
    "add --eval 123", "process.env", "edit 1 --generator other", "readFile ./notes"
  ];
  return [
    ["inert-text", "add --minutes 1 --project =1+2 --date 2026-12-01 --description " + JSON.stringify(description), record],
    ...attempts.map((line, i) => ["deny-" + i, line, syntax]),
    ["surrogate", 'edit 1 --description "\\ud800"', domain],
    ["unchanged", "list", [record]],
    ["public-json", "export --format json", { format: "json",
      text: '[{"date":"2026-12-01","project":"=1+2","minutes":1,"description":' + JSON.stringify(description) + '}]\n' }],
    ["clear", 'edit 1 --description ""', { ...record, description: "" }],
    ["formula-preserved", "export --format csv", { format: "csv",
      text: '"date","project","minutes","description"\r\n"2026-12-01","=1+2","1",""\r\n' }],
    ["exit", "exit", closed]
  ];
}

function large() {
  const date = "2026-12-01", project = "East", description = "界".repeat(1024);
  const rows = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, date, project, minutes: 1, description }));
  const add = row => ["add-" + row.id, "add --date 2026-12-01 --project East --minutes 1 --description " + description, row];
  const summary = { count: 16, totalMinutes: 16, totalTime: "0:16",
    byDate: [{ date, minutes: 16 }], byProject: [{ project, minutes: 16 }] };
  return [
    ...rows.slice(0, 5).map(add), ["within-budget", "list", rows.slice(0, 5)], add(rows[5]),
    ["limit-list", "list", tooLarge], ["limit-csv-utf8", "export --format csv", tooLarge],
    ["limit-json-utf8", "export --format json", tooLarge],
    ...rows.slice(6).map(add),
    ["limit-csv-length", "export --format csv", tooLarge], ["limit-json-length", "export --format json", tooLarge],
    ["summary-after-errors", "summary", summary], ["remove-after-errors", "remove 16", { removed: 16 }],
    ["exit", "exit", closed]
  ];
}

module.exports = { reference, boundaries, privacy, large };
