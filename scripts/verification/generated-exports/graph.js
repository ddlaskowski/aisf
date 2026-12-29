"use strict";

// Inspect syntax without importing generated code on the host. This literal
// edge list also rejects cycles, re-exports and resolution via other paths.
function checkImports(source, target) {
  const ts = require("typescript");
  const file = ts.createSourceFile(target, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const expected = new Map([
    ["src/export/records.js", []],
    ["src/export/json.js", ["node:buffer Buffer", "node:stream Readable", "./records.js prepareRecords"]],
    ["src/export/csv.js", ["node:buffer Buffer", "node:stream Readable"]]
  ]);
  const imports = [];
  function reject() { throw new Error("invalid-module-graph"); }
  if (!expected.has(target) || file.parseDiagnostics.length) reject();
  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause, bindings = clause?.namedBindings;
      if (!ts.isStringLiteral(node.moduleSpecifier) || clause?.name || node.attributes ||
          !bindings || !ts.isNamedImports(bindings) || bindings.elements.length !== 1 || bindings.elements[0].propertyName) reject();
      imports.push(node.moduleSpecifier.text + " " + bindings.elements[0].name.text);
    }
    if (ts.isExportDeclaration(node) || ts.isImportEqualsDeclaration(node) ||
        node.kind === ts.SyntaxKind.ImportKeyword || ts.isMetaProperty(node) ||
        (ts.isIdentifier(node) && ["require", "eval", "Function"].includes(node.text))) reject();
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (!require("node:util").isDeepStrictEqual(imports, expected.get(target))) reject();
}

// Embedded verbatim in the isolated fixed driver. Each URL identifies a
// verified byte buffer in this guest. No general resolver or fallback path.
async function loadWorklog(payload, pin) {
  const { createHash } = require("node:crypto");
  const { registerHooks } = require("node:module");
  const driver = require("node:url").pathToFileURL(__filename).href;
  const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");
  function check(ok, reason) { if (!ok) throw new Error("probe-" + reason); }
  check(process.platform === "linux" && process.getuid() === 1000 && process.env.HOSTNAME === "aisf-csv" &&
    typeof registerHooks === "function", "loader");
  const files = ["src/export/records.js", "src/export/json.js", "src/export/csv.js"];
  const memory = new Map();
  let manifest = "aisf/worklog-exports/v1\n";
  check(payload.length === files.length && pin.modules.length === files.length, "length");
  for (const [i, file] of files.entries()) {
    const expected = pin.modules[i], bytes = Buffer.from(payload[i], "base64");
    const id = digest(bytes);
    check(expected.target === file && bytes.length === expected.sourceByteCount &&
      bytes.toString("base64") === payload[i] && id === expected.contentId, "source-integrity");
    memory.set("aisf:" + file, { file, bytes, id });
    manifest += file + " " + id + "\n";
  }
  const sourceSetId = digest(manifest);
  check(sourceSetId === pin.sourceSetId, "manifest-integrity");

  const [recordsURL, jsonURL, csvURL] = [...memory.keys()];
  const edges = [], loaded = [], builtin = name => name === "node:buffer" || name === "node:stream";
  function resolve(specifier, { parentURL }) {
    if (parentURL === driver && memory.has(specifier)) return { url: specifier, shortCircuit: true };
    const parent = memory.get(parentURL);
    let url;
    if (parentURL === jsonURL && specifier === "./records.js") url = recordsURL;
    else if ((parentURL === csvURL || parentURL === jsonURL) && builtin(specifier)) url = specifier;
    else throw new Error("probe-unauthorized-edge");
    const child = memory.get(url);
    if (child) check(digest(child.bytes) === pin.modules[0].contentId, "import-integrity");
    edges.push({ importer: parent.file, specifier, resolved: child?.file || url, contentId: child?.id || null });
    return { url, shortCircuit: true };
  }

  function load(url, context, next) {
    if (builtin(url)) return next(url, context);
    const item = memory.get(url);
    check(item && digest(item.bytes) === item.id, "load-integrity");
    loaded.push({ target: item.file, contentId: item.id });
    return { format: "module", source: item.bytes, shortCircuit: true };
  }

  // Exercise the fixed resolver without attempting to import rejected inputs.
  let denied = 0;
  for (const [from, spec] of [[csvURL, "./records.js"], [recordsURL, "node:stream"], [jsonURL, "node:fs"],
    [jsonURL, "../records.js"], [jsonURL, "file:///records.js"], [driver, "aisf:extra"]]) {
    try { resolve(spec, { parentURL: from }); }
    catch (error) { if (error.message !== "probe-unauthorized-edge") throw error; denied++; }
  }
  check(denied === 6 && !edges.length, "negative-edges");
  const hooks = registerHooks({ resolve, load });
  try {
    // Load JSON first. Its own unmodified import must cause the records load.
    const json = await import(jsonURL);
    check(loaded.length === 2 && loaded.some(x => x.target === files[0]), "relative-import");
    const records = await import(recordsURL);
    const csv = await import(csvURL);
    check(loaded.length === 3 && new Set(loaded.map(m => m.target)).size === 3, "module-count");
    check(edges.length === 5 && pin.modules.every(m => m.imports.every(s =>
      edges.some(e => e.importer === m.target && e.specifier === s))), "dependency-graph");
    for (const [namespace, name] of [[records, "prepareRecords"], [json, "createJsonStream"], [csv, "createCsvStream"]]) {
      check(typeof namespace[name] === "function" && Object.keys(namespace).length === 1, "exports");
    }
    return { prepare: records.prepareRecords, json: json.createJsonStream, csv: csv.createCsvStream,
      graph: { sourceSetId, loaded, edges, denied, recordsLoadedByJson: true } };
  } catch (error) {
    if (/^probe-[a-z-]+$/.test(error?.message)) throw error;
    throw new Error("probe-module-load");
  } finally {
    // The pinned AST contains no dynamic imports. Remove hooks before the
    // trusted tests use their own built-ins.
    hooks.deregister();
  }
}

module.exports = { checkImports, loadWorklog };
