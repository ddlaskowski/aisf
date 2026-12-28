"use strict";

// Specify bytes and logical text independently of the exporter. Keep the
// examples small enough to compare the complete output, including the last CRLF.
function fixtures() {
  return [
    { group: "serialization", name: "one-column", columns: ["x"], records: [{ x: "a" }],
      expected: '"x"\r\n"a"\r\n', rows: [["a"]] },
    { group: "empty", name: "empty-array", columns: ["before", "after"], records: [],
      expected: '"before","after"\r\n', rows: [] },
    { group: "order", name: "caller-order", columns: ["z", "a"],
      records: [{ a: "first", z: "1", other: 9 }, { z: "2", a: "second" }],
      expected: '"z","a"\r\n"1","first"\r\n"2","second"\r\n', rows: [["1", "first"], ["2", "second"]] },
    { group: "empty", name: "four-empty-cells", columns: ["missing", "null", "undef", "empty"],
      records: [{ null: null, undef: undefined, empty: "" }],
      expected: '"missing","null","undef","empty"\r\n"","","",""\r\n', rows: [["", "", "", ""]] },
    { group: "numbers", name: "finite-and-bigint", columns: ["zero", "negative", "decimal", "large"],
      records: [{ zero: 0, negative: -12, decimal: 0.125, large: 900719925474099312345n }],
      expected: '"zero","negative","decimal","large"\r\n"0","-12","0.125","900719925474099312345"\r\n',
      rows: [["0", "-12", "0.125", "900719925474099312345"]] },
    { group: "numbers", name: "boolean-text", columns: ["active"], records: [{ active: true }, { active: false }],
      expected: '"active"\r\n"true"\r\n"false"\r\n', rows: [["true"], ["false"]] },
    { group: "serialization", name: "quoted-name-and-note", example: true, columns: ["name", "note"],
      records: [{ name: "Łódź", note: 'a,"b"' }],
      expected: '"name","note"\r\n"Łódź","a,""b"""\r\n', rows: [["Łódź", 'a,"b"']] },
    { group: "serialization", name: "header-and-repeated-quotes", example: true, columns: ['say "hi"', "a,b"],
      records: [{ 'say "hi"': '""', "a,b": "1,2" }],
      expected: '"say ""hi""","a,b"\r\n"""""","1,2"\r\n', rows: [['""', "1,2"]] },
    { group: "serialization", name: "embedded-newlines", example: true, columns: ["line\nbreak", "memo"],
      records: [{ "line\nbreak": "a\nb", memo: "c\r\nd" }, { "line\nbreak": "a\rb", memo: "\r\n" }],
      expected: '"line\nbreak","memo"\r\n"a\nb","c\r\nd"\r\n"a\rb","\r\n"\r\n',
      rows: [["a\nb", "c\r\nd"], ["a\rb", "\r\n"]] },
    { group: "serialization", name: "preserve-spaces", columns: [" a ", "b", "c"],
      records: [{ " a ": " left", b: "right ", c: " \t " }],
      expected: '" a ","b","c"\r\n" left","right "," \t "\r\n', rows: [[" left", "right ", " \t "]] },
    { group: "unicode", name: "mixed-scripts", example: true, columns: ["sted", "tekst"],
      records: [{ sted: "Tromsø", tekst: "blåbær Łódź café 東京" }, { sted: "東京", tekst: "مرحبا 👋 𝄞" }],
      expected: '"sted","tekst"\r\n"Tromsø","blåbær Łódź café 東京"\r\n"東京","مرحبا 👋 𝄞"\r\n',
      rows: [["Tromsø", "blåbær Łódź café 東京"], ["東京", "مرحبا 👋 𝄞"]] },
    { group: "unicode", name: "no-normalization", columns: ["é", "e\u0301"],
      records: [{ é: "e\u0301", "e\u0301": "é" }],
      expected: '"é","e\u0301"\r\n"e\u0301","é"\r\n', rows: [["e\u0301", "é"]] },
    { group: "spreadsheet", name: "literal-prefixes", example: true, columns: ["=heading", "+plus", "-minus", "@label"],
      records: [{ "=heading": "=1+1", "+plus": "+2", "-minus": "-3", "@label": "@text" },
        { "=heading": "  =1", "+plus": "\t+2", "-minus": "\r-3", "@label": "\n@text" }],
      expected: '"=heading","+plus","-minus","@label"\r\n"=1+1","+2","-3","@text"\r\n"  =1","\t+2","\r-3","\n@text"\r\n',
      rows: [["=1+1", "+2", "-3", "@text"], ["  =1", "\t+2", "\r-3", "\n@text"]] }
  ];
}

// Independent strict reader for the fully quoted dialect. Consume CRLF only
// outside fields and reject malformed UTF-8, dangling quotes and partial rows.
function readCsv(bytes) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const rows = [];
  let i = 0;
  while (i < text.length) {
    const row = [];
    for (;;) {
      if (text[i++] !== '"') throw new Error("expected opening quote");
      let field = "";
      for (;;) {
        if (i >= text.length) throw new Error("unfinished field");
        const ch = text[i++];
        if (ch !== '"') field += ch;
        else if (text[i] === '"') { i++; field += '"'; }
        else break;
      }
      row.push(field);
      if (text[i] === ",") { i++; continue; }
      if (!text.startsWith("\r\n", i)) throw new Error("expected CRLF");
      i += 2;
      break;
    }
    if (rows.length && row.length !== rows[0].length) throw new Error("inconsistent column count");
    rows.push(row);
  }
  if (!rows.length) throw new Error("missing header");
  return rows;
}

module.exports = { fixtures, readCsv };
