"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { pin } = require("./contract");

// The export-only checker remains restricted to its three original ASTs.
function checkImports(source, target) {
  const [entry, session] = pin.modules;
  if (target !== entry.target && target !== session.target) {
    return require("../generated-exports/graph").checkImports(source, target);
  }
  verifyImports(source, target, target === entry.target ? [] : [
    ["./entry.js", "readFields"], ["../export/records.js", "prepareRecords"],
    ["../export/csv.js", "createCsvStream"], ["../export/json.js", "createJsonStream"]
  ]);
}

function verifyImports(source, target, expected) {
  const ts = require("typescript");
  const file = ts.createSourceFile(target, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const imports = [];
  function reject() { throw new Error("invalid-module-graph"); }
  if (file.parseDiagnostics.length) reject();
  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause, bindings = clause?.namedBindings;
      if (!ts.isStringLiteral(node.moduleSpecifier) || clause?.name || node.attributes ||
          !bindings || !ts.isNamedImports(bindings) || bindings.elements.length !== 1 || bindings.elements[0].propertyName) reject();
      imports.push([node.moduleSpecifier.text, bindings.elements[0].name.text]);
    }
    if (ts.isExportDeclaration(node) || ts.isImportEqualsDeclaration(node) || ts.isMetaProperty(node) ||
        node.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node) && ["require", "eval", "Function"].includes(node.text))) reject();
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (!same(imports, expected)) reject();
}

// Embedded only in the trusted guest program. These are exact strings, never
// inputs to file, URL or package resolution. Unlisted pairs have no fallback.
async function loadApplication(payload, allowed) {
  const { createHash } = require("node:crypto");
  const { registerHooks } = require("node:module");
  const driver = require("node:url").pathToFileURL(__filename).href;
  const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");
  function check(condition, reason) { if (!condition) throw new Error("probe-" + reason); }
  check(process.platform === "linux" && process.getuid() === 1000 && process.env.HOSTNAME === "aisf-csv" &&
    process.version === "v24.24.0" && typeof registerHooks === "function", "loader");
  const files = ["src/worklog/entry.js", "src/worklog/session.js", "src/export/records.js",
    "src/export/json.js", "src/export/csv.js"];
  check(payload.length === files.length && allowed.modules.length === files.length, "length");
  let manifest = "aisf/worklog-session/v1\n";
  const memory = new Map();
  for (const [i, file] of files.entries()) {
    const m = allowed.modules[i], bytes = Buffer.from(payload[i], "base64");
    const id = digest(bytes);
    check(m.target === file && m.contentId === id && bytes.length === m.sourceByteCount &&
      bytes.toString("base64") === payload[i], "source-integrity");
    memory.set("aisf:" + file, { file, bytes, id });
    manifest += file + " " + id + "\n";
  }
  const sourceSetId = digest(manifest);
  check(sourceSetId === allowed.sourceSetId, "manifest-integrity");
  const [entry, session, records, json, csv] = memory.keys();
  const routes = new Map([
    [session, new Map([["./entry.js", entry], ["../export/records.js", records],
      ["../export/csv.js", csv], ["../export/json.js", json]])],
    [json, new Map([["./records.js", records], ["node:buffer", "node:buffer"], ["node:stream", "node:stream"]])],
    [csv, new Map([["node:buffer", "node:buffer"], ["node:stream", "node:stream"]])]
  ]);
  const loaded = [], edges = [];
  let sessionLoaded = false;
  function resolve(specifier, { parentURL }) {
    if (parentURL === driver && (specifier === session || (sessionLoaded && specifier === entry))) {
      return { url: specifier, shortCircuit: true };
    }
    const url = routes.get(parentURL)?.get(specifier);
    if (!url) throw new Error("probe-unauthorized-edge");
    const child = memory.get(url);
    if (child) check(digest(child.bytes) === child.id, "import-integrity");
    edges.push({ importer: memory.get(parentURL).file, specifier, resolved: child?.file || url, contentId: child?.id || null });
    return { url, shortCircuit: true };
  }
  function load(url, context, next) {
    if (url === "node:stream" || url === "node:buffer") return next(url, context);
    const item = memory.get(url);
    check(item && digest(item.bytes) === item.id, "load-integrity");
    loaded.push({ target: item.file, contentId: item.id });
    return { format: "module", source: item.bytes, shortCircuit: true };
  }

  let denied = 0;
  for (const [from, spec] of [[session, "../export/other.js"], [session, "../../export/json.js"],
    [session, "./../export/csv.js"], [session, "node:stream"], [session, "file:///src/worklog/entry.js"],
    [session, "/src/export/json.js"], [session, "./entry.js?copy"], [entry, "./session.js"],
    [json, "../export/records.js"], [csv, "./records.js"], [records, "node:buffer"], [json, "node:fs"],
    [driver, entry], [driver, "aisf:extra"]]) {
    try { resolve(spec, { parentURL: from }); }
    catch (error) { if (error.message !== "probe-unauthorized-edge") throw error; denied++; }
  }
  check(denied === 14 && !edges.length, "negative-edges");
  const hooks = registerHooks({ resolve, load });
  try {
    // The session alone must transitively load all five pinned byte buffers.
    const app = await import(session);
    check(loaded.length === 5 && new Set(loaded.map(m => m.target)).size === 5 &&
      loaded[0].target === files[1], "transitive-load");
    check(edges.length === 9 && allowed.modules.every(m => m.imports.every(s =>
      edges.some(e => e.importer === m.target && e.specifier === s))), "dependency-graph");
    sessionLoaded = true;
    const validation = await import(entry);
    check(loaded.length === 5 && Object.keys(app).length === 1 && typeof app.createWorklog === "function" &&
      Object.keys(validation).length === 1 && typeof validation.readFields === "function", "exports");
    return { create: app.createWorklog, read: validation.readFields,
      graph: { sourceSetId, loaded, edges, denied, sessionLoaded } };
  } catch (error) {
    if (/^probe-[a-z-]+$/.test(error?.message)) throw error;
    throw new Error("probe-module-load");
  } finally { hooks.deregister(); }
}

module.exports = { checkImports, loadApplication, verifyImports };
