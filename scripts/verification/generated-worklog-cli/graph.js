"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { posix } = require("node:path");
const historical = require("../generated-worklog/graph");
const { pin } = require("./contract");

function checkImports(source, target) {
  if (target === "src/cli.js") return historical.verifyImports(source, target, []);
  if (target === "src/index.js") return historical.verifyImports(source, target, [
    ["node:buffer", "Buffer"], ["./cli.js", "parseCommand"], ["./worklog/session.js", "createWorklog"]
  ]);
  return historical.checkImports(source, target);
}

// Embedded only in the trusted guest program. These are exact strings, never
// inputs to file, URL or package resolution. Unlisted pairs have no fallback.
async function loadCli(payload, allowed, testParser) {
  const { createHash } = require("node:crypto");
  const { registerHooks } = require("node:module");
  const driver = require("node:url").pathToFileURL(__filename).href;
  const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");
  function check(condition, reason) { if (!condition) throw new Error("probe-" + reason); }
  check(process.platform === "linux" && process.getuid() === 1000 && process.env.HOSTNAME === "aisf-csv" &&
    process.version === "v24.24.0" && typeof registerHooks === "function", "loader");
  const files = ["src/cli.js", "src/index.js", "src/worklog/entry.js", "src/worklog/session.js", "src/export/records.js",
    "src/export/json.js", "src/export/csv.js"];
  check(Array.isArray(payload) && payload.length === files.length && allowed.modules.length === files.length, "length");
  let manifest = "aisf/worklog-cli/v1\n";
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
  const [cli, index, entry, session, records, json, csv] = memory.keys();
  const routes = new Map([
    [index, new Map([["node:buffer", "node:buffer"], ["./cli.js", cli], ["./worklog/session.js", session]])],
    [session, new Map([["./entry.js", entry], ["../export/records.js", records],
      ["../export/csv.js", csv], ["../export/json.js", json]])],
    [json, new Map([["./records.js", records], ["node:buffer", "node:buffer"], ["node:stream", "node:stream"]])],
    [csv, new Map([["node:buffer", "node:buffer"], ["node:stream", "node:stream"]])]
  ]);
  const loaded = [], edges = [];
  let entryLoaded = false;
  function resolve(specifier, { parentURL }) {
    if (parentURL === driver && (specifier === index || (testParser && entryLoaded && specifier === cli))) {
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
    [driver, entry], [driver, "aisf:extra"], [driver, cli], [driver, session], [cli, "node:buffer"],
    [index, "./session.js"], [index, "./cli.js?copy"], [index, "./../src/cli.js"], [index, "node:fs"],
    [index, "/src/cli.js"], [index, "file:///src/cli.js"], [index, "data:text/javascript,0"]]) {
    try { resolve(spec, { parentURL: from }); }
    catch (error) { if (error.message !== "probe-unauthorized-edge") throw error; denied++; }
  }
  check(denied === 24 && !edges.length, "negative-edges");
  const hooks = registerHooks({ resolve, load });
  try {
    // Only the entry point may initiate resolution. Count all twelve real
    // imports before the trusted parser tests may use the cached CLI module.
    const app = await import(index);
    check(loaded.length === 7 && new Set(loaded.map(m => m.target)).size === 7 &&
      loaded[0].target === files[1], "transitive-load");
    check(edges.length === 12 && allowed.modules.every(m => m.imports.every(s =>
      edges.some(e => e.importer === m.target && e.specifier === s))), "dependency-graph");
    entryLoaded = true;
    const parser = testParser ? await import(cli) : null;
    check(loaded.length === 7 && Object.keys(app).length === 1 && typeof app.main === "function" &&
      (!testParser || (Object.keys(parser).length === 1 && typeof parser.parseCommand === "function")), "exports");
    return { main: app.main, parseCommand: parser?.parseCommand,
      graph: { sourceSetId, loaded, edges, denied, entryLoaded }, close: () => hooks.deregister() };
  } catch (error) {
    hooks.deregister();
    if (/^probe-[a-z-]+$/.test(error?.message)) throw error;
    throw new Error("probe-module-load");
  }
}

// Host-side reconstruction uses only the pinned specifiers, never a guest
// path supplied for filesystem resolution. Require exact edges and digests.
function checkGraph(graph) {
  const edges = pin.modules.flatMap(({ target, imports }) => imports.map(specifier => {
    const resolved = specifier.startsWith("node:") ? specifier : posix.join(posix.dirname(target), specifier);
    const child = pin.modules.find(m => m.target === resolved);
    return { importer: target, specifier, resolved, contentId: child?.contentId ?? null };
  }));
  if (graph?.sourceSetId !== pin.sourceSetId || graph.entryLoaded !== true || graph.denied !== 24 ||
      !Array.isArray(graph.loaded) || graph.loaded.length !== 7 || graph.loaded[0]?.target !== "src/index.js" ||
      !pin.modules.every(({ target, contentId }) => graph.loaded.some(row => same(row, { target, contentId }))) ||
      !Array.isArray(graph.edges) || graph.edges.length !== 12 || !edges.every(e => graph.edges.some(row => same(row, e)))) {
    throw new Error("invalid-guest-graph");
  }
}

module.exports = { checkImports, checkGraph, loadCli };
