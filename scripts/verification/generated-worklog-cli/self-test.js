"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { pin } = require("./contract");
const { digest, identity } = require("../generated-worklog/contract");
const { request, parse, readBundle, consume } = require("./authorization");
const { checkImports, checkGraph } = require("./graph");
const { sampleGraph } = require("./transport-test");
const { createArgs, createCliArgs, cliLimits } = require("../generated-csv/isolation");

const root = path.resolve(__dirname, "../../..");
const auto = ["--run-pinned-cli"], manual = ["--interactive"];
const wrong = "sha256:" + "0".repeat(64);

function child(args, input) {
  const result = spawnSync(process.execPath, args, { cwd: root, input, timeout: 20000, encoding: "utf8",
    windowsHide: true, shell: false, env: { SystemRoot: process.env.SystemRoot, PATH: "" } });
  assert.ifError(result.error);
  assert.equal(result.stderr, "");
  return result;
}

function checks() {
  let original;
  const fresh = () => structuredClone(original ??= readBundle());
  let denials = 0;
  function rejected(alter, reason) {
    const data = fresh();
    alter(data.set, data.proposals, data.plan, data);
    let launches = 0;
    assert.throws(() => request(++denials % 2 ? auto : manual, () => launches++, () => data),
      { message: reason });
    assert.equal(launches, 0);
  }
  return [
    ["one-shot", () => {
      for (const flags of [auto, manual]) {
        const data = fresh();
        const ticket = request(flags, t => t, () => data);
        assert.equal(ticket.mode, flags === auto ? "run" : "interactive");
        assert([ticket, pin, pin.modules, pin.project, pin.application, pin.project.features, ...pin.modules,
          ...pin.modules.map(item => item.imports)].every(Object.isFrozen));
        assert.equal(ticket.productionExecutionAllowed, false);
        assert.equal(ticket.productionBehaviorVerified, false);
        assert.equal(ticket.reviewStatus, "pending-preview");
        assert(!Object.hasOwn(ticket, "previews"));
        data.set.previews[0].source = "";
        assert.throws(() => consume({ ...ticket }), /unverified-cli-set/);
        const encoded = consume(ticket);
        assert(Object.isFrozen(encoded));
        let manifest = "aisf/worklog-cli/v1\n";
        for (const [i, m] of pin.modules.entries()) {
          const bytes = Buffer.from(encoded[i], "base64");
          assert.equal(digest(bytes), m.contentId);
          assert.equal(bytes.length, m.sourceByteCount);
          manifest += m.target + " " + digest(bytes) + "\n";
        }
        assert.equal(digest(manifest), pin.sourceSetId);
        assert.throws(() => consume(ticket), /unverified-cli-set/);
      }
    }],
    ["prelaunch-opt-in", () => {
      let reads = 0, launches = 0;
      assert.equal(parse([]), "help");
      assert.equal(parse(["--json", ...auto]), "run");
      assert.equal(parse([...auto, "--json"]), "run");
      assert.equal(parse(manual), "interactive");
      const deny = args => assert.throws(() => request(args, () => launches++, () => reads++), /explicit-opt-in-required/);
      for (const args of [[], ["--json"], ["--help"], ["--probe-isolation"], ["--self-test"], ["--run"],
        ["--interactive=true"], [...manual, "--json"], ["--json", ...manual], [...auto, "--json", "--json"]]) deny(args);
      for (const opt of [auto, manual]) {
        for (const flag of ["--image", "--image-id", "--digest", "--source", "--source-base64", "--entrypoint",
          "--docker", "--driver", "--file", "--input-file", "--output", "--command", "--eval", "--execute", "--approval",
          "--args", "--network", "--privileged", "--host", "--shell", "--mount", "--transport", "--timeout", "--port",
          "--run-pinned-csv", "--run-pinned-worklog", "--run-pinned-session", "--self-test", "--probe-isolation",
          "--interactive", "--run-pinned-cli", "--help", "-", "--", "list"]) {
          for (const tail of [[flag], [flag, "other"], [flag + "=other"]]) deny([...opt, ...tail]);
        }
      }
      assert.equal(reads, 0);
      assert.equal(launches, 0);
    }],
    ["help-blocked-no-docker", () => {
      for (const [args, code] of [[[], 0], [["--help", "--json"], 0], [[...manual, "--json"], 2],
        [[...auto, "--image=other", "--json"], 2], [["--run-pinned-session", "--json"], 2]]) {
        const result = child(["scripts/verify-generated-worklog-cli.js", ...args]);
        assert.equal(result.status, code);
        if (!args.length) assert.match(result.stdout, /^Usage:.*verify-generated-worklog-cli/);
        else {
          const body = JSON.parse(result.stdout);
          assert.equal(body.status, code ? "BLOCKED" : "NOT_RUN");
          assert.equal(body.execution, "none");
          assert.equal(body.identity, undefined);
          assert.deepEqual(body.cleanup, []);
        }
      }
    }],
    ["canonical-plan", () => {
      for (const change of [p => p.filePlan.entries.pop(), p => p.blueprint.requirements.pop(),
        p => p.dependencyPlan.entries.pop(), p => p.approvalPlan.gates[0].decisionStatus = "approved",
        p => p.restrictions.runtimeExecutionAllowed = true, p => p.intent.name = "other", p => p.intent.features.reverse(),
        p => p.filePlan.entries.find(f => f.plannedPath === "src/index.js").dependsOn.reverse()]) {
        rejected((s, p, plan) => change(plan), "plan-integrity");
      }
      rejected((s, p, plan, bundle) => { delete bundle.plan; }, "invalid-bundle");
      rejected((s, p, plan, bundle) => { bundle.command = "other"; }, "invalid-bundle");
    }],
    ["canonical-context", () => {
      for (const [k, v] of Object.entries({ name: "other", template: "static-site", testing: "extended",
        language: "typescript", features: ["csv-export", "json-export", "worklog"] })) {
        for (const get of [(s, p) => p[0], s => s.previews[1], s => s]) {
          rejected((s, p) => { get(s, p).project[k] = v; }, "wrong-project");
        }
      }
      for (const change of [s => s.applicationSetReviewId = wrong, s => s.sourceSetId = wrong,
        s => s.application.privateCommands = true, s => s.reviewStatus = "approved", s => s.behaviorVerified = true,
        s => s.application.maxCommandCodeUnits++, s => s.arbitrary = 42]) rejected(change, "application-review-integrity");
    }],
    ["seven-only", () => {
      for (const get of [(s, p) => p, s => s.previews, s => s.modules]) {
        rejected((s, p) => get(s, p).pop(), "wrong-module-list");
        rejected((s, p) => get(s, p).push({ target: "src/other.js" }), "wrong-module-list");
        rejected((s, p) => { delete get(s, p)[2]; }, "invalid-data");
      }
      rejected(s => { s.modules[0] = s.modules[1]; }, "wrong-module-list");
      rejected(s => { s.previews[0] = s.previews[1]; }, "source-integrity");
      rejected(s => { s.modules.reverse(); }, "wrong-module-list");
      rejected(s => { s.modules[6].preparedBy = null; }, "wrong-module-list");
    }],
    ...pin.modules.map((m, i) => ["pinned-" + m.generatorId, () => {
      for (const change of [v => "#" + v.slice(1), v => v.trimEnd(), v => v + "\n", v => "\uFEFF" + v,
        v => v.replaceAll("\n", "\r\n"), v => v + 'import "node:fs";\n']) {
        rejected(s => { s.previews[i].source = change(s.previews[i].source); }, "source-integrity");
      }
      rejected(s => {
        const row = s.previews[i];
        row.source = "#" + row.source.slice(1);
        row.contentId = digest(row.source);
      }, "source-integrity");
      for (const [key, value] of Object.entries({ generatorVersion: "*", generatorId: "other", contentSchemaVersion: 2,
        proposalId: wrong, reviewId: wrong, contentId: wrong, target: "../session.js", imports: ["node:fs"] })) {
        rejected(s => { s.previews[i][key] = value; }, "source-review-integrity");
        rejected(s => { s.modules[i][key] = value; }, "wrong-module-list");
      }
      rejected(s => s.previews[i].dependencies.push({ packageName: "other" }), "source-review-integrity");
      rejected(s => s.previews[i].sourceByteCount++, "source-integrity");
      rejected(s => s.previews[i].sourceLineCount--, "source-integrity");
      rejected((s, p) => { p[i].proposalId = wrong; }, "proposal-integrity");
      rejected((s, p) => {
        p[i].target.purpose += " changed";
        const { ok, proposalId, ...body } = p[i];
        p[i].proposalId = identity("project-change-proposal", body);
        s.previews[i].proposalId = p[i].proposalId;
      }, "proposal-integrity");
      rejected((s, p) => { p[i].review.approvalStatus = "approved"; }, "proposal-integrity");
    }]),
    ["complete-restrictions", () => {
      for (const get of [(s, p) => p[0], s => s.previews[1], s => s]) {
        const { set, proposals } = fresh();
        for (const key of Object.keys(get(set, proposals).restrictions)) {
          rejected((s, p) => { const r = get(s, p).restrictions; r[key] = !r[key]; }, "unsafe-restrictions");
        }
        for (const key of ["ok", "readonly", "previewOnly", "stdoutOnly", "schemaVersion", "project"]) {
          rejected((s, p) => { delete get(s, p)[key]; }, "wrong-project");
        }
      }
      rejected(s => { delete s.restrictions.generatedSourceExecutionAllowed; }, "application-review-integrity");
      rejected(s => { s.previews[1].review.behaviorVerified = true; }, "source-review-integrity");
      rejected(s => { s.previews[0].review.limitations.pop(); }, "source-review-integrity");
      rejected(s => { s.previews[1].compatibility.safePatchCompatibility = "supported"; }, "source-review-integrity");
      rejected(s => { s.previews[1].compatibility.creationPolicy = "allowed"; }, "source-review-integrity");
    }],
    ["plain-data-only", () => {
      let reads = 0;
      for (const key of ["source", "contentId", "review", "then"]) {
        rejected(s => Object.defineProperty(s.previews[1], key, { get() { reads++; return "changed"; } }), "invalid-data");
      }
      rejected(s => { s.modules = new Proxy(s.modules, { get() { reads++; } }); }, "invalid-data");
      rejected(s => { s[Symbol("other")] = true; }, "invalid-data");
      rejected(s => Object.defineProperty(s, "hidden", { value: true }), "invalid-data");
      rejected(s => { s.previews.extra = true; }, "invalid-data");
      rejected(s => { s.extra = s; }, "invalid-data");
      assert.equal(reads, 0);
    }],
    ["four-policies", () => {
      const session = require("../generated-worklog/authorization");
      const exports = require("../generated-exports/authorization");
      const csv = require("../generated-csv/authorization");
      const app = fresh(), core = session.readBundle(), group = exports.readBundle(), solo = csv.readPair();
      let launches = 0;
      const launch = () => launches++;
      for (const [other, n] of [[core, 2], [group, 4], [{ set: { previews: [solo.preview] }, proposals: [solo.proposal] }, 6]]) {
        other.set.previews.forEach((v, i) => {
          assert.equal(v.source, app.set.previews[i + n].source);
          assert.notEqual(v.reviewId, app.set.previews[i + n].reviewId);
          rejected((s, p) => { s.previews[i + n] = v; p[i + n] = other.proposals[i]; }, "wrong-project");
        });
      }
      assert.throws(() => session.request(["--run-pinned-session"], launch, fresh));
      assert.throws(() => exports.request(["--run-pinned-worklog"], launch, fresh));
      assert.throws(() => csv.request(["--run-pinned-csv"], launch,
        () => ({ preview: app.set.previews[6], proposal: app.proposals[6] })));
      assert.equal(launches, 0);
      const tickets = [request(manual, t => t, fresh), session.authorize(core), exports.authorize(group), csv.authorize(solo)];
      const take = [consume, session.consume, exports.consume, csv.consume];
      tickets.forEach((ticket, i) => take.forEach((read, j) => { if (i !== j) assert.throws(() => read(ticket)); }));
      const encoded = consume(tickets[0]);
      assert.deepEqual(encoded.slice(2), session.consume(tickets[1]));
      assert.deepEqual(encoded.slice(4), exports.consume(tickets[2]));
      assert.equal(encoded[6], csv.consume(tickets[3]));
    }],
    ["exact-esm-only", () => {
      const [cli, index] = fresh().set.previews;
      for (const specifier of ["./cli", "./index.js", "../src/cli.js", "file:///src/cli.js", "/src/cli.js",
        "C:/src/cli.js", "node:fs", "node:stream", "./cli.js?copy", "data:text/javascript,0", "./worklog/entry.js"]) {
        const source = index.source.replace("./cli.js", specifier);
        assert.throws(() => checkImports(source, index.target), /invalid-module-graph/);
        rejected(s => { s.previews[1].source = source; }, "source-integrity");
      }
      for (const m of [cli, index]) {
        for (const extra of ['import "./cli.js"', 'import("node:fs")', 'require("node:stream")',
          'export * from "./cli.js"', 'import.meta.resolve("./cli.js")', 'eval("x")', 'new Function("return 0")']) {
          assert.throws(() => checkImports(m.source + extra, m.target), /invalid-module-graph/);
        }
      }
      assert.throws(() => checkImports(index.source.replace("Buffer", "Other"), index.target), /invalid-module-graph/);
    }],
    ["actual-graph-required", () => {
      checkGraph(sampleGraph());
      for (const edit of [g => g.edges.pop(), g => g.loaded.pop(), g => g.loaded.reverse(), g => g.loaded[0].contentId = wrong,
        g => g.entryLoaded = false, g => g.sourceSetId = wrong, g => g.edges[1].resolved = "other", g => g.denied--,
        g => g.edges[1].specifier = "./other", g => g.edges[1].contentId = wrong, g => g.edges[0].importer = "src/cli.js"]) {
        const graph = sampleGraph();
        edit(graph);
        assert.throws(() => checkGraph(graph), /invalid-guest-graph/);
      }
    }],
    ["trusted-bootstrap-only", () => {
      const name = "aisf-csv-" + "0".repeat(32);
      const old = createArgs(name);
      assert.equal(old.at(-1), "-");
      assert(old.includes("90s"));
      for (const interactive of [true, false]) {
        const args = createCliArgs(name, interactive);
        const source = args.at(-1);
        assert.equal(args.at(-2), "-e");
        assert.deepEqual(args.slice(0, -8), old.slice(0, -7));
        assert(args.includes(interactive ? "600s" : "90s"));
        assert(JSON.stringify(args).length < 30000);
        for (const preview of fresh().set.previews) {
          assert(!source.includes(preview.source));
          assert(!source.includes(Buffer.from(preview.source).toString("base64")));
        }
        assert.equal(child(["--input-type=commonjs", "--check", "-"], source).status, 0);
      }
      assert.throws(() => createCliArgs(name, "yes"), /invalid-mode/);
      assert.throws(() => createCliArgs("other", false), /invalid-owner/);
      assert.equal(cliLimits(false).wallSeconds, 90);
      assert.equal(cliLimits(false).stdoutBytes, 131072);
      const b = cliLimits(true);
      assert.ok(Object.isFrozen(b));
      assert.deepEqual([b.wallSeconds, b.idleSeconds, b.maxCommands, b.commandCodeUnits, b.replyBytes],
        [600, 180, 64, 4096, 16384]);
    }],
    ["frames-and-errors", () => {
      const { frame, command, reply } = require("./frames");
      for (const data of ["", "Łódź", "å😃", "\u0000".repeat(4096)]) {
        const bytes = command(data);
        assert(bytes.length <= 24579);
        assert.equal(frame(bytes.toString().slice(0, -1)), data);
      }
      for (const bad of [null, {}, "a\nb", "x".repeat(4097)]) assert.throws(() => command(bad));
      for (const bad of ["", "{}", "[]", '{"ok":true,"data":[]}\r', '{"ok":true,"ok":true,"data":[]}',
        '{"ok":false,"error":"other"}', '{"ok":false,"error":"invalid-command","stack":"hidden"}']) {
        assert.throws(() => reply(bad));
      }
    }],
    ["stream-doubles", () => {
      const result = child([path.join(__dirname, "transport-test.js")]);
      assert.equal(result.status, 0);
      assert.equal(result.stdout.trim(), "PASS");
    }],
    ["terminal-safety", () => {
      const { safe, render } = require("./terminal");
      const unsafe = "\u0000\t\r\n\u001b[33m\u007f\u009b\u061c\u202e\u2069";
      assert.equal(safe("Łódź Ø 😃"), "Łódź Ø 😃");
      assert.doesNotMatch(safe(unsafe), /[\p{Cc}\p{Cf}]/u);
      for (const data of [{ format: "csv", text: unsafe }, { format: "json", text: JSON.stringify([{ x: unsafe }]) },
        { id: 1, date: "2026-01-01", project: unsafe, description: unsafe, minutes: 1 }, [unsafe]]) {
        const original = JSON.stringify(data);
        assert.doesNotMatch(render({ ok: true, data }, false).replaceAll("\n", ""), /[\p{Cc}\p{Cf}]/u);
        assert.equal(JSON.stringify(data), original);
      }
      for (const error of ["invalid-command", "invalid-entry", "output-limit", "export-failed"]) {
        const message = render({ ok: false, error, input: "DO_NOT_PRINT" });
        assert(message.length && !message.includes("DO_NOT_PRINT"));
      }
    }],
    ["no-production-integration", () => {
      function inspect(dir) {
        for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
          const name = path.join(dir, file.name);
          if (file.isDirectory()) inspect(name);
          else if (file.name.endsWith(".ts")) {
            assert.doesNotMatch(fs.readFileSync(name, "utf8"),
              /verify-generated-worklog-cli|verification[\\/]generated-|--run-pinned-cli|cliCampaign|--probe-isolation/);
          }
        }
      }
      inspect(path.join(root, "src"));
      assert(!require.cache[require.resolve("../generated-csv/container")]);
    }]
  ].map(([label, test]) => ({ name: "generated-worklog-cli-verification-" + label, test }));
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
