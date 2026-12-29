"use strict";

module.exports = function worklogCases({ add, check, same, complete, prepare, json, csv, failed, readCsv }) {
  // The paths consume separate fresh inputs. Only the test driver calculates
  // totals. No Worklog calculation or domain validation is generated.
  const columns = ["date", "project", "hours"];
  const basic = [
    { date: "2026-12-01", project: "Oslo Apartment", hours: 8, privateNote: "Internal information", costCode: "NOT-PUBLIC-1" },
    { date: "2026-12-02", project: "Fornebu Office", hours: 7.5, privateNote: "Internal information", costCode: "NOT-PUBLIC-2" }
  ];
  const extended = [
    { project: 'Łódź, "Przystań"', date: "2026-12-03", hours: 0, description: "Piętro 1\nPiętro 2 🛠️", costCode: "NOT-PUBLIC-3" },
    { project: "Tromsø – Sørøya", date: "2026-12-04", hours: 2.25, privateNote: "Internal information" }
  ];

  async function compare(input, keys, expectedCsv, expectedJson, expectedHours, evidence) {
    const prepared = prepare(keys, structuredClone(input));
    const csvBytes = await complete(csv(prepared.columns, prepared.records));
    const jsonBytes = await complete(json(keys, structuredClone(input)));
    check(csvBytes.equals(Buffer.from(expectedCsv)), "worklog-csv-bytes");
    check(jsonBytes.equals(Buffer.from(expectedJson)), "worklog-json-bytes");
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(jsonBytes);
    const parsedCsv = readCsv(csvBytes), parsedJson = JSON.parse(text);
    const [header, ...records] = parsedCsv;
    check(same(header, keys) && records.length === input.length && parsedJson.length === input.length, "worklog-structure");
    const converted = records.map(fields => Object.fromEntries(header.map((key, j) => {
      const field = fields[j];
      if (key === "hours") return [key, Number(field)];
      // This particular fixture uses empty descriptions only for absent data.
      return [key, key === "description" && field === "" ? null : field];
    })));
    check(same(converted, parsedJson), "format-disagreement");
    for (const [i, row] of parsedJson.entries()) {
      check(same(Object.keys(row), keys) && keys.every(k => row[k] === (input[i][k] ?? null)), "worklog-fields");
    }
    const markers = ["privateNote", "costCode", "Internal information", "NOT-PUBLIC-"];
    check(markers.every(m => !csvBytes.includes(m) && !jsonBytes.includes(m)), "private-marker");
    const total = rows => rows.reduce((sum, item) => sum + item.hours, 0);
    const csvHours = total(converted), jsonHours = total(parsedJson);
    check(csvHours === expectedHours && jsonHours === expectedHours, "worklog-total");
    Object.assign(evidence, { columns: keys, count: input.length, csv: csvBytes.toString("utf8"), json: text,
      csvBytes: csvBytes.length, jsonBytes: jsonBytes.length, parsedCsv, parsedJson, expectedHours, csvHours, jsonHours,
      privateKeysAndValuesExcluded: true });
  }

  add("worklog", "public-hours", evidence => compare(basic, columns,
    '"date","project","hours"\r\n"2026-12-01","Oslo Apartment","8"\r\n"2026-12-02","Fornebu Office","7.5"\r\n',
    '[{"date":"2026-12-01","project":"Oslo Apartment","hours":8},{"date":"2026-12-02","project":"Fornebu Office","hours":7.5}]\n',
    15.5, evidence));

  add("worklog", "international", evidence => compare(extended, [...columns, "description"],
    '"date","project","hours","description"\r\n"2026-12-03","Łódź, ""Przystań""","0","Piętro 1\nPiętro 2 🛠️"\r\n' +
    '"2026-12-04","Tromsø – Sørøya","2.25",""\r\n',
    '[{"date":"2026-12-03","project":"Łódź, \\"Przystań\\"","hours":0,"description":"Piętro 1\\nPiętro 2 🛠️"},' +
    '{"date":"2026-12-04","project":"Tromsø – Sørøya","hours":2.25,"description":null}]\n',
    2.25, evidence));

  add("integration", "null-vs-empty", async evidence => {
    const fresh = () => [{}, { x: null }, { x: undefined }, { x: "" }];
    const input = prepare(["x"], fresh());
    const csvBytes = await complete(csv(input.columns, input.records));
    const jsonBytes = await complete(json(["x"], fresh()));
    check(csvBytes.equals(Buffer.from('"x"\r\n""\r\n""\r\n""\r\n""\r\n')) &&
      same(readCsv(csvBytes), [["x"], [""], [""], [""], [""]]), "csv-empty");
    check(jsonBytes.equals(Buffer.from('[{"x":null},{"x":null},{"x":null},{"x":""}]\n')) &&
      same(JSON.parse(jsonBytes.toString()).map(row => row.x), [null, null, null, ""]), "json-null");
    Object.assign(evidence, { csv: csvBytes.toString(), json: jsonBytes.toString() });
  });

  add("integration", "bigint", async evidence => {
    const fresh = () => [{ x: 900719925474099312345n }];
    const input = prepare(["x"], fresh());
    const bytes = await complete(csv(input.columns, input.records));
    check(bytes.equals(Buffer.from('"x"\r\n"900719925474099312345"\r\n')) &&
      same(readCsv(bytes), [["x"], ["900719925474099312345"]]), "csv-bigint");
    evidence.csv = bytes.toString();
    await failed(json(["x"], fresh()), "[", evidence);
  });
};
