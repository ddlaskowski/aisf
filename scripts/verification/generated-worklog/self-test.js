"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pin, digest, identity } = require("./contract");
const { request, parse, readBundle, consume } = require("./authorization");
const { checkImports } = require("./graph");
const { catalog, program } = require("./driver");
const { summarize, blocked, render } = require("./report");

const root = path.resolve(__dirname, "../../..");
const optIn = ["--run-pinned-session"];
const other = "sha256:" + "0".repeat(64);

function checks() {
  let original;
  const fresh = () => structuredClone(original ??= readBundle());
  function rejected(alter, reason) {
    const data = fresh();
    alter(data.set, data.proposals, data.plan, data);
    let launches = 0;
    assert.throws(() => request(optIn, () => launches++, () => data), e => e.message === reason);
    assert.equal(launches, 0);
  }
  return [
    ["one-shot", () => {
      const data = fresh();
      let launches = 0;
      const ticket = request(optIn, value => { launches++; return value; }, () => data);
      assert.equal(launches, 1);
      assert.ok([ticket, pin, pin.modules, pin.project, pin.application, pin.project.features, ...pin.modules,
        ...pin.modules.map(item => item.imports)].every(Object.isFrozen));
      assert.equal(ticket.productionExecutionAllowed, false);
      assert.equal(ticket.productionBehaviorVerified, false);
      assert.equal(ticket.reviewStatus, "pending-preview");
      assert.ok(!Object.hasOwn(ticket, "previews"));
      data.set.previews[0].source = "";
      assert.throws(() => consume({ ...ticket }), /unverified-application-set/);
      const encoded = consume(ticket);
      assert.ok(Object.isFrozen(encoded));
      let manifest = "aisf/worklog-session/v1\n";
      for (const [i, m] of pin.modules.entries()) {
        const bytes = Buffer.from(encoded[i], "base64");
        assert.equal(digest(bytes), m.contentId);
        assert.equal(bytes.length, m.sourceByteCount);
        manifest += m.target + " " + digest(bytes) + "\n";
      }
      assert.equal(digest(manifest), pin.sourceSetId);
      assert.throws(() => consume(ticket), /unverified-application-set/);
    }],
    ["canonical-plan", () => {
      for (const change of [p => p.filePlan.entries.pop(), p => p.blueprint.requirements.pop(),
        p => p.dependencyPlan.entries.pop(), p => p.approvalPlan.gates[0].decisionStatus = "approved",
        p => p.restrictions.runtimeExecutionAllowed = true, p => p.intent.name = "other", p => p.intent.features.reverse(),
        p => p.filePlan.entries.find(f => f.plannedPath === pin.modules[1].target).dependsOn.pop()]) {
        rejected((s, p, plan) => change(plan), "plan-integrity");
      }
      rejected((s, p, plan, bundle) => { delete bundle.plan; }, "invalid-bundle");
      rejected((s, p, plan, bundle) => { bundle.command = "other"; }, "invalid-bundle");
    }],
    ["five-modules-only", () => {
      for (const i of pin.modules.keys()) {
        rejected(s => { s.previews.splice(i, 1); }, "wrong-module-list");
        rejected(s => { s.modules.splice(i, 1); }, "wrong-module-list");
        rejected((s, p) => { p.splice(i, 1); }, "wrong-module-list");
      }
      rejected(s => { s.previews.push({ target: "src/other.js" }); }, "wrong-module-list");
      rejected(s => { s.modules.push({ target: "src/other.js" }); }, "wrong-module-list");
      rejected(s => { s.modules[0] = s.modules[1]; }, "wrong-module-list");
      rejected(s => { s.previews[0] = s.previews[1]; }, "source-integrity");
      rejected(s => { delete s.previews[1]; }, "invalid-data");
      rejected(s => { s.modules.reverse(); }, "wrong-module-list");
    }],
    ["exact-bytes", () => {
      for (const i of pin.modules.keys()) {
        for (const edit of [v => "#" + v.slice(1), v => v.trimEnd(), v => v + "\n",
          v => "\uFEFF" + v, v => v.replaceAll("\n", "\r\n")]) {
          rejected(s => { s.previews[i].source = edit(s.previews[i].source); }, "source-integrity");
        }
        rejected(s => {
          const preview = s.previews[i];
          preview.source = "#" + preview.source.slice(1);
          preview.contentId = digest(preview.source);
        }, "source-integrity");
      }
    }],
    ["identity-and-dependencies", () => {
      for (const i of pin.modules.keys()) {
        for (const [key, value] of Object.entries({ generatorVersion: "*", generatorId: "other", contentSchemaVersion: 2,
          proposalId: other, reviewId: other, contentId: other, target: "../session.js", imports: ["node:fs"] })) {
          rejected(s => { s.previews[i][key] = value; }, "source-review-integrity");
          rejected(s => { s.modules[i][key] = value; }, "wrong-module-list");
        }
        rejected(s => { s.previews[i].dependencies.length = 0; }, "source-review-integrity");
        rejected(s => { s.previews[i].sourceByteCount++; }, "source-integrity");
        rejected(s => { s.previews[i].sourceLineCount--; }, "source-integrity");
      }
      rejected(s => { s.previews[1].imports.reverse(); }, "source-review-integrity");
      rejected(s => { s.modules[4].preparedBy = null; }, "wrong-module-list");
    }],
    ["origin-reconstruction", () => {
      for (const i of pin.modules.keys()) {
        rejected((s, p) => { p[i].proposalId = other; }, "proposal-integrity");
        rejected((s, p) => { p[i].requirements.pop(); }, "proposal-integrity");
        rejected((s, p) => { p[i].target.plannedPath = pin.modules[(i + 1) % 5].target; }, "proposal-integrity");
        rejected((s, p) => {
          const item = p[i];
          item.target.purpose += " changed";
          const { ok, proposalId, ...body } = item;
          item.proposalId = identity("project-change-proposal", body);
          s.previews[i].proposalId = item.proposalId;
        }, "proposal-integrity");
        rejected((s, p) => { p[i].review.approvalStatus = "approved"; }, "proposal-integrity");
      }
    }],
    ["application-review", () => {
      for (const change of [s => s.applicationSetReviewId = other, s => s.sourceSetId = other,
        s => s.application.privateNote = "public", s => s.reviewStatus = "approved",
        s => s.behaviorVerified = true, s => s.arbitrary = 42]) rejected(change, "application-review-integrity");
      rejected(s => { s.previews[1].review.behaviorVerified = true; }, "source-review-integrity");
      rejected(s => { s.previews[0].review.limitations.pop(); }, "source-review-integrity");
      rejected(s => { s.previews[1].compatibility.safePatchCompatibility = "supported"; }, "source-review-integrity");
      rejected(s => { s.previews[1].compatibility.creationPolicy = "allowed"; }, "source-review-integrity");
    }],
    ["restrictions-and-removals", () => {
      for (const get of [(s, p) => p[0], s => s.previews[1], s => s]) {
        const { set, proposals } = fresh();
        for (const key of Object.keys(get(set, proposals).restrictions)) {
          rejected((s, p) => { const r = get(s, p).restrictions; r[key] = !r[key]; }, "unsafe-restrictions");
        }
        for (const key of ["ok", "readonly", "previewOnly", "stdoutOnly", "schemaVersion", "project"]) {
          rejected((s, p) => { delete get(s, p)[key]; }, "wrong-project");
        }
      }
      for (const k of ["generatorVersion", "requirements", "application", "contentId", "review", "reviewId", "imports"]) {
        rejected(s => { delete s.previews[1][k]; }, "source-review-integrity");
      }
      rejected(s => { delete s.previews[0].source; }, "source-integrity");
      rejected(s => { delete s.restrictions.generatedSourceExecutionAllowed; }, "application-review-integrity");
    }],
    ["data-only", () => {
      let reads = 0;
      for (const field of ["source", "contentId", "review", "then"]) {
        rejected(s => Object.defineProperty(s.previews[1], field, { get() { reads++; return "changed"; } }), "invalid-data");
      }
      rejected(s => { s.modules = new Proxy(s.modules, { get() { reads++; } }); }, "invalid-data");
      rejected(s => { s[Symbol("other")] = true; }, "invalid-data");
      rejected(s => Object.defineProperty(s, "hidden", { value: true }), "invalid-data");
      rejected(s => { s.previews.extra = true; }, "invalid-data");
      rejected(s => { s.extra = s; }, "invalid-data");
      assert.equal(reads, 0);
    }],
    ["graph-denials", () => {
      const [entry, session, records, json, csv] = fresh().set.previews;
      for (const [m, source] of [
        ...["../other.js", "./entry", "../worklog/entry.js", "/entry.js", "file:///entry.js",
          "node:fs", "node:buffer", "./entry.js?copy", "./session.js", "https://example.invalid/x"]
          .map(spec => [session, session.source.replace("./entry.js", spec)]),
        [session, session.source.replace("../export/records.js", "../../export/records.js")],
        [session, session.source.replace("../export/json.js", "../export/csv.js")],
        [session, session.source.replace("readFields", "other")],
        [session, session.source.replace("{ readFields }", "{ readFields as other }")],
        [entry, 'import { createWorklog } from "./session.js";\n' + entry.source],
        [records, 'import { createJsonStream } from "./json.js";\n' + records.source],
        [json, json.source.replace("./records.js", "../export/records.js")],
        [csv, csv.source.replace("node:stream", "node:fs")]
      ]) {
        assert.throws(() => checkImports(source, m.target), /invalid-module-graph/);
        rejected(s => { s.previews.find(row => row.target === m.target).source = source; }, "source-integrity");
      }
      for (const m of [entry, session]) {
        for (const extra of ['import "./entry.js"', 'import("node:fs")', 'require("node:stream")',
          'export * from "./entry.js"', 'import.meta.resolve("./entry.js")', 'eval("x")']) {
          assert.throws(() => checkImports(m.source + extra, m.target), /invalid-module-graph/);
        }
      }
    }],
    ["canonical-project-only", () => {
      for (const [k, v] of Object.entries({ name: "other", template: "static-site", testing: "extended",
        language: "typescript", features: ["csv-export", "json-export"] })) {
        for (const get of [(s, p) => p[0], s => s.previews[2], s => s]) {
          rejected((s, p) => { get(s, p).project[k] = v; }, "wrong-project");
        }
      }
    }],
    ["three-separate-policies", () => {
      const csv = require("../generated-csv/authorization");
      const exports = require("../generated-exports/authorization");
      const app = fresh(), direct = csv.readPair(), group = exports.readBundle();
      let launches = 0;
      const launch = () => launches++;
      const combined = structuredClone(group);
      for (const i of [0, 1, 2]) {
        const a = app.set.previews[i + 2], b = group.set.previews[i];
        assert.equal(a.source, b.source);
        assert.notEqual(a.proposalId, b.proposalId);
        assert.notEqual(a.reviewId, b.reviewId);
        rejected((s, p) => { s.previews[i + 2] = b; p[i + 2] = group.proposals[i]; }, "wrong-project");
        combined.set.previews[i] = a;
        combined.proposals[i] = app.proposals[i + 2];
      }
      assert.equal(app.set.previews[4].source, direct.preview.source);
      rejected((s, p) => { s.previews[4] = direct.preview; p[4] = direct.proposal; }, "wrong-project");
      assert.throws(() => exports.request(["--run-pinned-worklog"], launch, () => combined));
      assert.throws(() => csv.request(["--run-pinned-csv"], launch,
        () => ({ preview: app.set.previews[4], proposal: app.proposals[4] })));
      assert.equal(launches, 0);
      const a = request(optIn, t => t, () => app), b = exports.authorize(group), c = csv.authorize(direct);
      for (const [take, other1, other2] of [[consume, b, c], [exports.consume, a, c], [csv.consume, a, b]]) {
        assert.throws(() => take(other1));
        assert.throws(() => take(other2));
      }
      const payload = consume(a);
      assert.deepEqual(payload.slice(2), exports.consume(b));
      assert.equal(payload[4], csv.consume(c));
    }],
    ["explicit-opt-in", () => {
      let reads = 0, launches = 0;
      assert.equal(parse([]), "help");
      assert.equal(parse(["--json", ...optIn]), "run");
      assert.equal(parse([...optIn, "--json"]), "run");
      for (const args of [[], ["--json"], ["--help"], ["--self-test"], ["--probe-isolation"], ["--run"],
        ["--run-pinned-session=true"], ["--run-pinned-csv"], ["--run-pinned-worklog"], [...optIn, "--json", "--json"],
        ...["--source", "--command", "--image", "--image-id", "--digest", "--driver", "--file", "--input-file",
          "--approval", "--source-base64", "--network", "--privileged", "--execute", "--eval", "--run-pinned-csv",
          "--run-pinned-worklog", "--run-pinned-session", "--self-test", "--probe-isolation", "--help", "-"]
          .flatMap(flag => [[...optIn, flag], [...optIn, flag, "other"], [...optIn, flag + "=other"]])]) {
        assert.throws(() => request(args, () => launches++, () => reads++), /explicit-opt-in-required/);
      }
      assert.equal(reads, 0);
      assert.equal(launches, 0);
    }],
    ["help-and-blocked-without-docker", () => {
      for (const [args, status] of [[[], 0], [["--help", "--json"], 0], [[...optIn, "--image=other", "--json"], 2],
        [["--run-pinned-worklog", "--json"], 2]]) {
        const child = spawnSync(process.execPath, ["scripts/verify-generated-worklog.js", ...args], {
          cwd: root, env: { SystemRoot: process.env.SystemRoot, PATH: "" },
          timeout: 15000, encoding: "utf8", shell: false, windowsHide: true
        });
        assert.equal(child.status, status);
        assert.equal(child.stderr, "");
        if (!args.length) assert.match(child.stdout, /^Usage:/);
        else {
          const value = JSON.parse(child.stdout);
          assert.equal(value.status, status ? "BLOCKED" : "NOT_RUN");
          assert.deepEqual(value.cleanup, []);
          assert.equal(value.identity, undefined);
        }
      }
    }],
    ["fixed-driver-syntax", () => {
      const ticket = request(optIn, t => t, fresh);
      const input = program(ticket);
      assert.throws(() => program(ticket), /unverified-application-set/);
      const result = spawnSync(process.execPath, ["--input-type=commonjs", "--check", "-"], {
        input, encoding: "utf8", windowsHide: true, timeout: 15000,
        env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
      });
      assert.equal(result.status, 0);
      assert.equal(result.stderr.length, 0);
    }],
    ["guest-evidence", () => {
      const cases = catalog();
      assert.equal(new Set(cases.map(row => row.group + "/" + row.name)).size, cases.length);
      const [entry, session, records, json, csv] = pin.modules;
      const graph = { sourceSetId: pin.sourceSetId, sessionLoaded: true, denied: 14,
        loaded: [session, entry, records, csv, json].map(({ target, contentId }) => ({ target, contentId })),
        edges: pin.modules.flatMap(m => m.imports.map(specifier => {
          const file = pin.modules.find(f => f.target.endsWith("/" + specifier.split("/").pop()));
          return { importer: m.target, specifier, resolved: file?.target || specifier, contentId: file?.contentId || null };
        })) };
      const data = { graph, results: cases.map(row => ({ ...row, status: "PASS", evidence: {} })) };
      assert.equal(summarize(data).summary.passed, cases.length);
      for (const change of [g => g.loaded.pop(), g => g.edges.pop(), g => g.loaded.reverse(),
        g => g.edges[0].resolved = "other", g => g.edges[1].contentId = other, g => g.edges[2].importer = json.target,
        g => g.edges[3].specifier = "./other", g => g.denied = 0, g => g.sessionLoaded = false, g => g.sourceSetId = other]) {
        const copy = structuredClone(graph);
        change(copy);
        assert.throws(() => summarize({ ...data, graph: copy }), /invalid-guest-graph/);
      }
      data.results[0].status = "FAIL";
      assert.equal(summarize(data).summary.failed, 1);
      assert.match(render({ ...summarize(data), cleanup: [], mode: "run" }), /FAIL/);
      data.results.pop();
      assert.throws(() => summarize(data), /invalid-guest-evidence/);
      assert.deepEqual(blocked().summary, { planned: cases.length, executed: 0, passed: 0, failed: 0, blocked: cases.length });
    }],
    ["no-production-integration", () => {
      function inspect(dir) {
        for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
          const name = path.join(dir, file.name);
          if (file.isDirectory()) inspect(name);
          else if (file.name.endsWith(".ts")) {
            assert.doesNotMatch(fs.readFileSync(name, "utf8"),
              /verify-generated-worklog|verification[\\/]generated-worklog|--run-pinned-session|sessionCampaign/);
          }
        }
      }
      inspect(path.join(root, "src"));
      assert.ok(!require.cache[require.resolve("../generated-csv/container")]);
    }]
  ].map(([label, test]) => ({ name: "generated-worklog-verification-" + label, test }));
}

function run() {
  const results = checks().map(({ name, test }) => {
    try { test(); return { name, status: "PASS" }; }
    catch { return { name, status: "FAIL" }; }
  });
  const executed = results.length, failed = results.filter(r => r.status === "FAIL").length;
  return { status: failed ? "FAIL" : "PASS", execution: "none", results,
    summary: { planned: executed, executed, passed: executed - failed, failed, blocked: 0 } };
}

module.exports = { checks, run };
