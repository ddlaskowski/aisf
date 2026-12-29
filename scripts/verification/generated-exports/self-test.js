"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { pin, request, parse, readBundle, consume } = require("./authorization");
const { checkImports } = require("./graph");
const { summarize, blocked, render } = require("./report");
const { catalog, program } = require("./driver");

const root = path.resolve(__dirname, "../../..");
const optIn = ["--run-pinned-worklog"];
const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");
const other = "sha256:" + "0".repeat(64);

function checks() {
  let bundle;
  const fresh = () => structuredClone(bundle ??= readBundle());
  function rejected(alter, reason) {
    const data = fresh();
    alter(data.set, data.proposals);
    let launches = 0;
    assert.throws(() => request(optIn, () => launches++, () => data), e => e.message === reason);
    assert.equal(launches, 0);
  }
  return [
    ["one-shot-authorization", () => {
      const data = fresh();
      let launches = 0;
      const ticket = request(optIn, id => { launches++; return id; }, () => data);
      assert.equal(launches, 1);
      assert.ok([ticket, pin, pin.modules, pin.project, pin.project.features, ...pin.modules,
        ...pin.modules.map(item => item.imports)].every(Object.isFrozen));
      assert.equal(ticket.reviewStatus, "pending-preview");
      assert.equal(ticket.productionExecutionAllowed, false);
      assert.equal(ticket.productionBehaviorVerified, false);
      assert.equal(Object.hasOwn(ticket, "previews"), false);
      data.set.previews[0].source = "";
      assert.throws(() => consume({ ...ticket }), /unverified-module-set/);
      const encoded = consume(ticket);
      assert.ok(Object.isFrozen(encoded));
      const manifest = pin.modules.map((m, i) => {
        const bytes = Buffer.from(encoded[i], "base64");
        assert.equal(digest(bytes), m.contentId);
        assert.equal(bytes.length, m.sourceByteCount);
        return m.target + " " + digest(bytes) + "\n";
      }).join("");
      assert.equal(digest("aisf/worklog-exports/v1\n" + manifest), pin.sourceSetId);
      assert.throws(() => consume(ticket), /unverified-module-set/);
    }],
    ["complete-module-set", () => {
      for (let i = 0; i < 3; i++) {
        rejected(s => { s.previews.splice(i, 1); }, "wrong-module-list");
        rejected(s => { s.modules.splice(i, 1); }, "wrong-module-list");
        rejected((s, p) => { p.splice(i, 1); }, "wrong-module-list");
      }
      rejected(s => { s.previews[0] = s.previews[1]; }, "module-identity");
      rejected(s => { s.previews.reverse(); }, "module-identity");
      rejected(s => { s.modules[0].target = s.modules[1].target; }, "wrong-module-list");
      rejected(s => { s.modules.reverse(); }, "wrong-module-list");
      rejected(s => { s.previews.push({ target: "src/export/extra.js" }); }, "wrong-module-list");
      rejected(s => { s.modules.push({ target: "src/export/extra.js" }); }, "wrong-module-list");
    }],
    ["byte-integrity", () => {
      for (const i of [0, 1, 2]) {
        for (const edit of [v => "#" + v.slice(1), v => v.trimEnd(), v => "\uFEFF" + v, v => v.replaceAll("\n", "\r\n")]) {
          rejected(s => { s.previews[i].source = edit(s.previews[i].source); }, "source-integrity");
        }
        rejected(s => { s.previews[i].contentId = other; }, "module-identity");
        rejected(s => {
          s.previews[i].source += "\n";
          s.previews[i].contentId = digest(s.previews[i].source);
        }, "module-identity");
      }
    }],
    ["source-set-identity", () => {
      rejected(s => { s.sourceSetId = other; }, "manifest-integrity");
      rejected(s => { s.moduleSetReviewId = other; }, "set-review-integrity");
      rejected(s => { s.unexpected = true; }, "set-review-integrity");
      rejected(s => { s.modules[2].preparedBy = null; }, "wrong-module-list");
      rejected(s => { s.modules[1].imports.reverse(); }, "wrong-module-list");
      rejected(s => { s.modules[0].imports.push("./json.js"); }, "wrong-module-list");
    }],
    ["module-identities", () => {
      for (let i = 0; i < 3; i++) {
        for (const [k, v] of Object.entries({ generatorId: "other", generatorVersion: "*", proposalId: other,
          reviewId: other, target: "../unknown.js", sourceByteCount: 0, sourceLineCount: 0, contentSchemaVersion: 2 })) {
          rejected(s => { s.previews[i][k] = v; }, "module-identity");
          rejected(s => { s.modules[i][k] = v; }, "wrong-module-list");
        }
      }
    }],
    ["origin-and-context", () => {
      for (let i = 0; i < 3; i++) {
        rejected((s, p) => { p[i].target.purpose += "."; }, "proposal-integrity");
        rejected((s, p) => { p[i].target.plannedPath = "../unplanned.js"; }, "proposal-integrity");
        rejected((s, p) => { p[i].proposalId = other; }, "proposal-integrity");
        rejected((s, p) => { p[i].review.approvalStatus = "approved"; }, "proposal-integrity");
        rejected(s => { s.previews[i].review.unexpected = true; }, "review-integrity");
        rejected(s => { s.previews[i].proposalApprovalStatus = "approved"; }, "wrong-review");
      }
      rejected((s, p) => { p.reverse(); }, "proposal-integrity");
      rejected(s => { s.reviewStatus = "approved"; }, "wrong-review");
      rejected(s => { s.behaviorVerified = true; }, "wrong-review");
    }],
    ["project", () => {
      for (const [k, v] of Object.entries({ name: "other", language: "typescript", template: "other",
        testing: "extended", features: ["csv-export"] })) {
        rejected(s => { s.project[k] = v; }, "wrong-project");
        rejected(s => { s.previews[0].project[k] = v; }, "wrong-project");
        rejected((s, p) => { p[1].project[k] = v; }, "wrong-project");
      }
    }],
    ["immutable-restrictions", () => {
      for (const get of [(s, p) => p[0], s => s.previews[1], s => s]) {
        for (const key of Object.keys(get(fresh().set, fresh().proposals).restrictions)) {
          rejected((s, p) => {
            const rights = get(s, p).restrictions;
            rights[key] = !rights[key];
          }, "unsafe-restrictions");
        }
        for (const key of ["ok", "readonly", "previewOnly", "stdoutOnly"]) {
          rejected((s, p) => { get(s, p)[key] = false; }, "wrong-project");
        }
      }
      rejected(s => { s.previews[2].compatibility.creationPolicy = "allowed"; }, "unsafe-target");
      rejected((s, p) => { p[0].compatibility.safePatchCompatibility = "supported"; }, "unsafe-target");
    }],
    ["import-edges", () => {
      const [records, json, csv] = fresh().set.previews;
      for (const alternate of ["./other.js", "./records", "../records.js", "/records.js", "file:///records.js",
        "node:fs", "https://example.invalid/module", "./records.js?copy"]) {
        const source = json.source.replace("./records.js", alternate);
        assert.throws(() => checkImports(source, json.target), /invalid-module-graph/);
        rejected(s => { s.previews[1].source = source; }, "source-integrity");
      }
      for (const source of [json.source.replace("node:stream", "node:fs"), json.source.replace("Readable", "Stream"),
        json.source.replace("{ prepareRecords }", "{ prepareRecords as renamed }")]) {
        assert.throws(() => checkImports(source, json.target), /invalid-module-graph/);
      }
      for (const { source, target } of [records, json, csv]) {
        checkImports(source, target);
        for (const extra of ['import "./records.js"', 'import { createJsonStream } from "./json.js"',
          'export * from "./other.js"', 'import("node:fs")', 'require("node:fs")', "import.meta.resolve('x')"]) {
          assert.throws(() => checkImports(source + extra, target), /invalid-module-graph/);
        }
      }
    }],
    ["explicit-opt-in", () => {
      let reads = 0, launches = 0;
      assert.equal(parse([]), "help");
      assert.equal(parse(["--json", "--run-pinned-worklog"]), "run");
      for (const flags of [[], ["--help"], ["--self-test"], ["--probe-isolation"], ["--run-pinned-csv"],
        ["--json"], ["--run"], ["--run-pinned-worklog=source"], ...["--source", "--file", "--image", "--privileged",
          "--network", "--driver", "--eval", "--approval", "--run-pinned-csv", "--run-pinned-worklog",
          "--probe-isolation", "--self-test", "--json=1", "--image=other", "-"].map(flag => [...optIn, flag]),
        [...optIn, "--json", "--json"], [...optIn, "--file", "other.js"], [...optIn, "--source", "text"]]) {
        assert.throws(() => request(flags, () => launches++, () => reads++), /explicit-opt-in-required/);
      }
      assert.equal(reads, 0);
      assert.equal(launches, 0);
    }],
    ["campaign-separation", () => {
      const csv = require("../generated-csv/authorization");
      const data = fresh(), pair = csv.readPair();
      let launches = 0;
      assert.equal(pair.preview.source, data.set.previews[2].source);
      assert.notEqual(pair.preview.proposalId, data.set.previews[2].proposalId);
      assert.notEqual(pair.preview.reviewId, data.set.previews[2].reviewId);
      rejected((s, p) => { s.previews[2] = pair.preview; p[2] = pair.proposal; }, "wrong-project");
      assert.throws(() => csv.request(["--run-pinned-csv"], () => launches++,
        () => ({ preview: data.set.previews[2], proposal: data.proposals[2] })));
      assert.equal(launches, 0);
      const csvTicket = csv.authorize(pair);
      const combined = request(optIn, ticket => ticket, () => data);
      assert.throws(() => consume(csvTicket), /unverified-module-set/);
      assert.throws(() => csv.consume(combined), /unverified-source/);
      assert.equal(consume(combined)[2], csv.consume(csvTicket));
    }],
    ["driver-syntax", () => {
      const ticket = request(optIn, t => t, fresh);
      const input = program(ticket);
      assert.throws(() => program(ticket), /unverified-module-set/);
      const result = spawnSync(process.execPath, ["--input-type=commonjs", "--check", "-"], {
        input, encoding: "utf8", windowsHide: true, timeout: 15000,
        env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
      });
      assert.equal(result.status, 0);
      assert.equal(result.stderr.length, 0);
    }],
    ["guest-evidence", () => {
      const list = catalog();
      assert.equal(new Set(list.map(item => item.group + "/" + item.name)).size, list.length);
      const graph = { sourceSetId: pin.sourceSetId, recordsLoadedByJson: true, denied: 6,
        loaded: pin.modules.map(({ target, contentId }) => ({ target, contentId })),
        edges: pin.modules.flatMap(m => m.imports.map(specifier => specifier === "./records.js"
          ? { importer: m.target, specifier, resolved: pin.modules[0].target, contentId: pin.modules[0].contentId }
          : { importer: m.target, specifier, resolved: specifier, contentId: null })) };
      const data = { graph, results: list.map(test => ({ ...test, status: "PASS", evidence: {} })) };
      assert.equal(summarize(data).summary.passed, list.length);
      for (const change of [g => { g.loaded.pop(); }, g => { g.edges.pop(); }, g => { g.loaded[0].contentId = other; },
        g => { g.edges[2].resolved = "other.js"; }, g => { g.recordsLoadedByJson = false; }, g => { g.denied = 0; },
        g => { g.sourceSetId = other; }]) {
        const copy = structuredClone(graph);
        change(copy);
        assert.throws(() => summarize({ ...data, graph: copy }), /invalid-guest-graph/);
      }
      data.results[0].status = "FAIL";
      assert.equal(summarize(data).status, "FAIL");
      assert.equal(summarize(data).summary.failed, 1);
      assert.match(render({ ...summarize(data), cleanup: [], mode: "run" }), /FAIL/);
      data.results.pop();
      assert.throws(() => summarize(data), /invalid-guest-evidence/);
      assert.equal(blocked().summary.blocked, list.length);
    }],
    ["no-production-integration", () => {
      function scan(directory) {
        for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
          const target = path.join(directory, file.name);
          if (file.isDirectory()) scan(target);
          else if (file.name.endsWith(".ts")) {
            const linked = /generated-exports-verification|verify-generated-exports|verification[\\/]generated-exports|--run-pinned-worklog|worklogCampaign/;
            assert.equal(linked.test(fs.readFileSync(target, "utf8")), false, file.name);
          }
        }
      }
      scan(path.join(root, "src"));
    }]
  ].map(([label, test]) => ({ name: "generated-exports-verification-" + label, test }));
}

function run() {
  const results = checks().map(({ name, test }) => {
    try { test(); return { name, status: "PASS" }; }
    catch { return { name, status: "FAIL" }; }
  });
  const executed = results.length;
  const failed = results.filter(r => r.status === "FAIL").length;
  return { status: failed ? "FAIL" : "PASS", execution: "none", results,
    summary: { planned: executed, executed, passed: executed - failed, failed, blocked: 0 } };
}

module.exports = { checks, run };
