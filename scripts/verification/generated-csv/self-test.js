"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { pin, request, parse, readPair, consume } = require("./authorization");
const { createArgs, checkConfig, owned, image, limits, owner } = require("./isolation");
const { summarize, blocked, render } = require("./report");
const { catalog } = require("./driver");
const { fixtures, readCsv } = require("./fixtures");

const root = path.resolve(__dirname, "../../..");
const optIn = ["--run-pinned-csv"];
const name = "aisf-csv-" + "7".repeat(32);
const id = "b".repeat(64);

function sample() {
  const args = createArgs(name);
  return {
    Id: id, Name: "/" + name, State: { Status: "created" }, Image: image.id, Mounts: [],
    Config: { User: "1000:1000", Labels: { [owner]: name }, Image: image.id, OpenStdin: true,
      Cmd: args.slice(args.indexOf(image.id) + 1), Entrypoint: ["/usr/bin/timeout"], Env: [] },
    HostConfig: { AutoRemove: true, Init: true, Privileged: false, CapDrop: ["ALL"], ReadonlyRootfs: true,
      LogConfig: { Type: "none" }, Ulimits: [{ Name: "core", Soft: 0, Hard: 0 }],
      NetworkMode: "none", IpcMode: "none", CgroupnsMode: "private", SecurityOpt: ["no-new-privileges=true"],
      Memory: 268435456, MemorySwap: 268435456, NanoCpus: 1e9, PidsLimit: 64 }
  };
}

function checks() {
  let pair;
  const fresh = () => structuredClone(pair ??= readPair());
  function rejected(alter, reason) {
    const data = fresh();
    alter(data.preview, data.proposal);
    let launches = 0;
    assert.throws(() => request(optIn, () => launches++, () => data), e => e.message === reason);
    assert.equal(launches, 0);
  }
  function optionsDenied(variants) {
    let reads = 0, launches = 0;
    for (const args of variants) {
      assert.throws(() => request(args, () => launches++, () => reads++), /explicit-opt-in-required/);
    }
    assert.equal(reads, 0);
    assert.equal(launches, 0);
  }
  return [
    ["authorization", () => {
      const pair = fresh();
      let launches = 0;
      const identity = request(optIn, id => { launches++; return id; }, () => pair);
      assert.equal(launches, 1);
      assert.ok(Object.isFrozen(identity) && Object.isFrozen(pin));
      assert.equal(identity.contentId, pin.contentId);
      assert.equal(identity.reviewStatus, "pending-preview");
      assert.equal(identity.productionExecutionAllowed, false);
      assert.equal(identity.productionBehaviorVerified, false);
      assert.equal(Object.hasOwn(identity, "source"), false);
      const original = pair.preview.source;
      pair.preview.source = "changed";
      assert.throws(() => consume({ ...identity }), /unverified-source/);
      const bytes = Buffer.from(consume(identity), "base64");
      assert.ok(bytes.equals(Buffer.from(original, "utf8")));
      assert.equal("sha256:" + createHash("sha256").update(bytes).digest("hex"), pin.contentId);
      assert.throws(() => consume(identity), /unverified-source/);
    }],
    ["digest-rejection", () => {
      rejected(p => { p.source = "#" + p.source.slice(1); }, "source-integrity");
      rejected(p => { p.source = p.source.replaceAll("\n", "\r\n"); }, "source-integrity");
      rejected(p => { p.contentId = "sha256:" + "0".repeat(64); }, "wrong-contentId");
      rejected(p => {
        p.source = "unsupported";
        p.contentId = "sha256:" + createHash("sha256").update(p.source).digest("hex");
      }, "wrong-contentId");
    }],
    ["revision-separation", () => {
      // Reconstruct the rejected historical input in memory. Only the replaced
      // lines are needed. This is a negative fixture, never an execution pin.
      const current = fresh().preview;
      const lines = current.source.split("\n");
      lines.splice(44, 34, `  if (records === null || typeof records !== "object" ||
      (typeof records[Symbol.iterator] !== "function" &&
       typeof records[Symbol.asyncIterator] !== "function")) {
    throw new TypeError("Provide a synchronous or asynchronous iterable of records.");
  }

  const header = encodeRow(keys);
  async function* rows() {
    yield header;
    for await (const record of records) {
      if (record === null || typeof record !== "object" || Array.isArray(record) ||
          ![null, Object.prototype].includes(Object.getPrototypeOf(record))) {
        throw new TypeError("Each CSV record must be a plain object.");
      }
      yield encodeRow(keys.map(key => readCell(record, key)));
    }
  }`);
      const oldSource = lines.join("\n");
      const history = {
        generatorVersion: "1.0.0", sourceByteCount: 2456, sourceLineCount: 64,
        contentId: "sha256:8670ace7749eba9cd0a93b24407811f58ec976529de637911bdf3c7369fe119c",
        reviewId: "sha256:86bd8a2a9ecd793db939cad54d8a083b960444719204216936c74c21d75c050b"
      };
      assert.equal("sha256:" + createHash("sha256").update(oldSource).digest("hex"), history.contentId);
      assert.equal(Buffer.byteLength(oldSource), history.sourceByteCount);
      assert.equal(oldSource.split("\n").length - 1, history.sourceLineCount);
      const oldReview = structuredClone(current.review);
      oldReview.assumptions.pop();
      oldReview.limitations[2] = "The module has not been executed. No target, package configuration or integration was verified.";
      rejected(p => { p.source = oldSource; }, "source-integrity");
      rejected(p => Object.assign(p, history, { review: oldReview }), "wrong-generatorVersion");
      rejected(p => Object.assign(p, history, { source: oldSource, review: oldReview }), "wrong-generatorVersion");
      rejected(p => { p.contentId = history.contentId; }, "wrong-contentId");
      rejected(p => { p.reviewId = history.reviewId; }, "wrong-reviewId");
      rejected(p => { p.review = oldReview; }, "review-integrity");
      rejected(p => { p.review.extra = "not in the reviewed context"; }, "review-integrity");
      rejected(p => { p.review.assumptions[4] = "Changed Promise policy"; }, "review-integrity");
      rejected(p => { p.review.limitations[2] = oldReview.limitations[2]; }, "review-integrity");
    }],
    ["source-integrity", () => {
      for (const key of Object.keys(pin)) {
        rejected(p => { p[key] = "altered"; }, "wrong-" + key);
        rejected(p => { delete p[key]; }, "wrong-" + key);
      }
      rejected(p => { delete p.source; }, "incomplete-preview");
      rejected(p => { delete p.review; }, "wrong-review");
      rejected(p => { p.schemaVersion = 2; }, "incomplete-preview");
      rejected(p => { p.project.name = "other"; }, "wrong-project");
      rejected(p => { p.project.features.push("json-export"); }, "wrong-project");
      rejected(p => { p.review.assumptions.pop(); }, "review-integrity");
      rejected((_, p) => { p.proposalId = "changed"; }, "proposal-integrity");
      rejected((_, p) => { p.requirements[0].technical = "changed"; }, "proposal-integrity");
      rejected((_, p) => { p.ok = false; }, "incomplete-preview");
    }],
    ["production-restrictions", () => {
      for (const key of Object.keys(fresh().preview.restrictions)) {
        rejected(p => { p.restrictions[key] = !p.restrictions[key]; }, "unsafe-restrictions");
      }
      rejected(p => { p.review.status = "approved"; }, "wrong-review");
      rejected(p => { p.review.behaviorVerified = true; }, "wrong-review");
      rejected(p => { p.compatibility.creationPolicy = "allowed"; }, "unsafe-restrictions");
      rejected((_, p) => { p.restrictions.executionAllowed = true; }, "unsafe-restrictions");
    }],
    ["explicit-opt-in", () => {
      optionsDenied([[], ["--json"], ["--self-test"], ["--probe-isolation"], ["--help"],
        ["--run"], ["--run-pinned-csv=true"], [...optIn, "--help"], [...optIn, ...optIn]]);
      assert.equal(parse(["--json", ...optIn]), "run");
      assert.equal(parse([...optIn, "--json"]), "run");
    }],
    ["invalid-options", () => {
      const invalid = ["--source", "--file", "--input-file", "--command", "--image", "--digest",
        "--script", "--execute", "--exec", "--override", "--write", "--unknown", "--review-id",
        "--content-id", "--generator-version", "--source-base64", "--run-legacy-csv"];
      optionsDenied(invalid.flatMap(flag => [[flag, "value"], [...optIn, flag, "value"], [...optIn, flag + "=value"]]));
      optionsDenied([[...optIn, "value"], [...optIn, "--json", "--json"], [...optIn, "--self-test"]]);
    }],
    ["default-no-execution", () => {
      for (const args of [[], ["--help", "--json"], [...optIn, "--file=ignored", "--json"]]) {
        const child = spawnSync(process.execPath, ["scripts/verify-generated-csv.js", ...args], {
          cwd: root, env: { SystemRoot: process.env.SystemRoot, PATH: "" },
          timeout: 10000, encoding: "utf8", shell: false, windowsHide: true
        });
        assert.equal(child.status, args.length === 3 ? 2 : 0);
        assert.equal(child.stderr, "");
        if (!args.length) assert.match(child.stdout, /^Usage:/);
        else {
          const value = JSON.parse(child.stdout);
          assert.equal(value.status, args.length === 3 ? "BLOCKED" : "NOT_RUN");
          assert.deepEqual(value.cleanup, []);
          assert.equal(value.identity, undefined);
        }
      }
    }],
    ["isolation-configuration", () => {
      const args = createArgs(name);
      for (const flag of ["--pull=never", "--network=none", "--read-only", "--cap-drop=ALL",
        "--security-opt=no-new-privileges=true", "--user=1000:1000", "--init", "--rm", "--log-driver=none",
        "--memory=268435456", "--memory-swap=268435456", "--pids-limit=64", "--cpus=1", "--signal=KILL", "90s"]) {
        assert.ok(args.includes(flag), flag);
      }
      assert.ok(!args.some(arg => /^(-v|--volume|--mount|--privileged|--env-file)/.test(arg)));
      assert.ok(args.includes(image.id) && Object.isFrozen(limits) && Object.isFrozen(image));
      assert.equal(checkConfig(sample(), name, id).mounts, 0);
      for (const [k, v] of Object.entries({ AutoRemove: false, Privileged: true, CapAdd: ["SYS_ADMIN"],
        CapDrop: [], NetworkMode: "default", PidMode: "host", SecurityOpt: [], ReadonlyRootfs: false,
        Binds: ["unexpected"], Memory: 0, MemorySwap: -1, NanoCpus: 0, PidsLimit: 0, LogConfig: { Type: "json-file" } })) {
        const copy = sample();
        copy.HostConfig[k] = v;
        assert.throws(() => checkConfig(copy, name, id), /inspect-/);
      }
    }],
    ["cleanup", () => {
      assert.ok(owned(sample(), name));
      for (const change of [d => { d.Name = "/another"; }, d => { d.Config.Labels = {}; }, d => { d.Id = id.slice(0, 12); }]) {
        const copy = sample();
        change(copy);
        assert.ok(!owned(copy, name));
        assert.throws(() => checkConfig(copy, name, id), /inspect-owner/);
      }
      assert.throws(() => createArgs("any"), /invalid-owner/);
      assert.throws(() => checkConfig(sample(), name, "f".repeat(64)), /inspect-owner/);
    }],
    ["independent-fixtures", () => {
      for (const fixture of fixtures()) assert.deepEqual(readCsv(Buffer.from(fixture.expected)), [fixture.columns, ...fixture.rows]);
      for (const text of ['x\r\n', '"a"\n', '"a"\r\n"b","c"\r\n', '"x', '\ufeff"x"\r\n']) {
        assert.throws(() => readCsv(Buffer.from(text)));
      }
      assert.throws(() => readCsv(Buffer.from([0xff])));
    }],
    ["result-schema", () => {
      const list = catalog();
      assert.equal(new Set(list.map(item => item.group + "/" + item.name)).size, list.length);
      const data = { actual: pin.contentId, results: list.map(test => ({ ...test, status: "PASS", evidence: {} })) };
      assert.equal(summarize(data).summary.passed, list.length);
      const { coverage } = summarize(data);
      assert.deepEqual(coverage.original, { executed: 88, passed: 88, failed: 0 });
      assert.deepEqual(coverage.added, { executed: 35, passed: 35, failed: 0 });
      const added = data.results.find(row => row.group === "record-consumption");
      added.status = "FAIL";
      assert.equal(summarize(data).coverage.added.failed, 1);
      assert.equal(summarize(data).coverage.original.failed, 0);
      added.status = "PASS";
      assert.throws(() => summarize({ ...data, actual: "other" }), /invalid-guest-evidence/);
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
            const linked = /generated-csv-verification|verify-generated-csv|verification[\\/]generated-csv|--run-pinned-csv/;
            assert.equal(linked.test(fs.readFileSync(target, "utf8")), false, file.name);
          }
        }
      }
      scan(path.join(root, "src"));
    }]
  ].map(([label, test]) => ({ name: "generated-csv-verification-" + label, test }));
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
