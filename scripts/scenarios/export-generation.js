"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { check, previewCli } = require("./check");
const { pin } = require("../verification/generated-exports/authorization");
const { checkImports } = require("../verification/generated-exports/graph");

const csv = "csv-export", json = "json-export", both = [csv, json];
const [recordsFile, jsonFile, csvFile] = pin.modules.map(m => m.target);
const sha = value => "sha256:" + createHash("sha256").update(value).digest("hex");
const inputs = () => require("../../dist/generation/sourceGenerationInput");
const reviews = () => require("../../dist/generation/sourceGenerationReview");
const proposals = () => require("../../dist/planning/projectChangeProposal");
const assemble = items => require("../../dist/generation/exportModuleSet").createWorklogExportSet(items);

function origin(file, features = both, options = {}) {
  const { createProjectPlan } = require("../../dist/planning/projectPlan");
  return proposals().createProjectChangeProposal(createProjectPlan({ ...pin.project, features, ...options }), file);
}

function preview(file, features, options) {
  const value = inputs().createSourceGenerationInput(origin(file, features, options));
  assert(value.ok);
  const result = reviews().createGeneratedSourcePreview(value.input);
  assert(result.ok);
  return result;
}

function blocked(value) {
  assert.equal(value.ok, false);
  assert.equal(value.reviewStatus, "blocked");
  for (const key of ["source", "contentId", "reviewId", "moduleSetReviewId", "previews", "input"]) {
    assert(!Object.hasOwn(value, key));
  }
}

const units = [
  check("export-generation-records-origins", () => {
    for (const features of [[csv], [json], both]) {
      const row = preview(recordsFile, features);
      assert.deepEqual(row.requirements.map(q => q.id), [...features, "node-cli"]);
      assert.deepEqual(row.relatedFiles.map(n => [n.plannedPath, n.relationship]),
        features.map(f => [f === csv ? csvFile : jsonFile, "used-by"]));
      assert.deepEqual(row.dependencies.find(d => d.packageName === "node:stream").requiredBy, features);
      assert.equal(row.contentId, pin.modules[0].contentId);
    }
    assert.equal(origin(recordsFile, ["local-storage"]).error.issues[0].code, "unknown-planned-file");
  }),
  check("export-generation-json-dependency", () => {
    for (const features of [[json], both, [...both, "local-storage"]]) {
      const row = preview(jsonFile, features);
      assert.deepEqual(row.requirements.map(q => q.id), [json]);
      assert.deepEqual(row.relatedFiles.filter(r => r.relationship === "depends-on").map(r => r.plannedPath), [recordsFile]);
      assert.deepEqual(row.dependencies.map(r => r.packageName), ["JSON", "node:stream"]);
      assert.equal(row.contentId, pin.modules[1].contentId);
    }
    assert.equal(origin(jsonFile, [csv]).error.issues[0].code, "unknown-planned-file");
  }),
  check("export-generation-proposal-reconstruction", () => {
    for (const file of [recordsFile, jsonFile]) {
      for (const change of [p => p.requirements.pop(), p => p.relatedFiles.length = 0, p => p.dependencies.pop(),
        p => p.restrictions.executionAllowed = true, p => p.target.purpose += " extra",
        p => p.review.approvalStatus = "approved", p => p.target.plannedPath = csvFile]) {
        const p = origin(file);
        change(p);
        blocked(inputs().createSourceGenerationInput(p));
        p.proposalId = proposals().projectChangeProposalId(p);
        blocked(inputs().createSourceGenerationInput(p));
      }
    }
  }),
  check("export-generation-immutable-inputs", () => {
    for (const file of [recordsFile, jsonFile]) {
      const p = origin(file);
      const { input } = inputs().createSourceGenerationInput(p);
      assert(Object.isFrozen(input) && Object.isFrozen(input.requirements[0]) && Object.isFrozen(input.project.features));
      p.requirements[0].functional = "caller-change";
      assert.notEqual(input.requirements[0].functional, p.requirements[0].functional);
      for (const name of Object.keys(input)) {
        const bad = structuredClone(input);
        delete bad[name];
        blocked(reviews().createGeneratedSourcePreview(bad));
      }
      for (const flag of Object.keys(input.restrictions)) {
        const bad = structuredClone(input);
        bad.restrictions[flag] = !bad.restrictions[flag];
        blocked(reviews().createGeneratedSourcePreview(bad));
      }
    }
  }),
  check("export-generation-fixed-dispatch", () => {
    const generators = [
      require("../../dist/generation/generators/nodeCliExportRecords").generateNodeCliExportRecords,
      require("../../dist/generation/generators/nodeCliJsonExporter").generateNodeCliJsonExporter,
      require("../../dist/generation/generators/nodeCliCsvExporter").generateNodeCliCsvExporter
    ];
    for (const [i, descriptor] of pin.modules.entries()) {
      const { input } = inputs().createSourceGenerationInput(origin(descriptor.target));
      for (const [j, generate] of generators.entries()) {
        if (i !== j) blocked(generate(input));
        else assert.equal(sha(generate(input).source), descriptor.contentId);
      }
      for (const change of [{ generatorVersion: "999" }, { generatorId: "toString" }, { target: "../unknown.js" },
        { source: "unexpected" }, { generatorId: "__proto__" }]) {
        blocked(reviews().createGeneratedSourcePreview({ ...input, ...change }));
      }
    }
  }),
  check("export-generation-reviewed-identities", () => {
    for (const expected of pin.modules) {
      const v = preview(expected.target);
      const { imports, preparedBy, ...identity } = expected;
      for (const [k, value] of Object.entries(identity)) assert.equal(v[k], value, k);
      assert.equal(sha(v.source), v.contentId);
      assert.equal(Buffer.byteLength(v.source), v.sourceByteCount);
      assert.equal(v.source.split("\n").length - 1, v.sourceLineCount);
      assert(v.source.endsWith("}\n") && !/[\uFEFF\r]/.test(v.source));
      assert.equal(v.review.status, "pending-preview");
      assert(!v.review.behaviorVerified && v.review.humanReviewRequired && Object.isFrozen(v.review));
      assert.equal(v.compatibility.creationPolicy, "forbidden");
      assert.equal(v.compatibility.safePatchCompatibility, "unsupported");
      assert.equal(v.restrictions.generatedSourceExecutionAllowed, false);
      checkImports(v.source, v.target);
    }
  }),
  check("export-generation-syntax-stdin", () => {
    for (const { target } of pin.modules) {
      const result = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], {
        input: preview(target).source, shell: false, windowsHide: true, encoding: "utf8",
        env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0);
      assert(!result.stdout && !result.stderr);
    }
  }),
  check("export-generation-invalid-template", () => {
    const { validateRecordsModule } = require("../../dist/generation/generators/nodeCliExportRecords");
    const { validateJsonModule } = require("../../dist/generation/generators/nodeCliJsonExporter");
    for (const [file, validate] of [[recordsFile, validateRecordsModule], [jsonFile, validateJsonModule]]) {
      const s = preview(file).source;
      assert.equal(validate(s), undefined);
      for (const bad of [s.slice(1), s.trimEnd(), s + "\n", s.replaceAll("\n", "\r\n"),
        s.replace("prepareRecords", "unreviewed"), "\uFEFF" + s]) blocked(validate(bad));
    }
  }),
  check("export-generation-context-separation", () => {
    for (const file of [recordsFile, jsonFile]) {
      const reference = preview(file);
      for (const variant of [preview(file, [json]), preview(file, both, { name: "work_hours" }),
        preview(file, both, { testing: "extended" }), preview(file, [...both, "local-storage"])]) {
        assert.equal(variant.contentId, reference.contentId);
        assert.notEqual(variant.proposalId, reference.proposalId);
        assert.notEqual(variant.reviewId, reference.reviewId);
      }
    }
  }),
  check("export-generation-set-order-and-immutability", () => {
    const previews = pin.modules.map(m => structuredClone(preview(m.target)));
    const result = assemble([...previews].reverse());
    assert(result.ok && Object.isFrozen(result.previews[0]) && Object.isFrozen(result.modules[1].imports));
    assert.deepEqual(result.modules, pin.modules);
    assert.equal(result.sourceSetId, pin.sourceSetId);
    assert.equal(result.moduleSetReviewId, pin.moduleSetReviewId);
    assert(!Object.isFrozen(previews[0]));
    previews[0].source = "";
    assert.equal(sha(result.previews[0].source), pin.modules[0].contentId);
    blocked(assemble(previews));
  }),
  check("export-generation-invalid-set", () => {
    const rows = pin.modules.map(m => preview(m.target));
    const sparse = new Array(3);
    const duplicate = [rows[0], rows[0], rows[2]];
    sparse.find = duplicate.find = predicate => rows.find(predicate);
    for (const bad of [null, [], rows.slice(1), [...rows, rows[0]], duplicate, sparse,
      [rows[0], preview(jsonFile, [json]), rows[2]], [rows[0], rows[1], preview(csvFile, [csv])],
      rows.map(row => preview(row.target, both, { testing: "extended" }))]) blocked(assemble(bad));
  })
];

const base = ["project-source-preview", "--name", "worklog", "--template", "node-cli"];
const args = file => [...base, "--feature", csv, "--feature", json, "--file", file];
const cli = [
  check("project-source-preview-export-modules", () => {
    for (const file of [recordsFile, jsonFile]) {
      const obj = JSON.parse(previewCli([...args(file), "--json"]));
      const text = previewCli(args(file));
      assert.equal(obj.reviewId, preview(file).reviewId);
      assert(text.endsWith("--- BEGIN JAVASCRIPT " + file + " ---\n" + obj.source + "--- END JAVASCRIPT ---\n"));
      for (const v of [obj.generatorId, obj.reviewId, obj.contentId, obj.proposalId, "pending-preview"]) assert(text.includes(v));
    }
  }),
  check("project-source-preview-export-equivalence", () => {
    const env = { ...process.env, TZ: "Asia/Tokyo", LANG: "tr_TR.UTF-8", LC_ALL: "tr_TR.UTF-8" };
    delete env.OPENAI_API_KEY;
    for (const file of [recordsFile, jsonFile]) {
      const first = previewCli([...args(file), "--json"]);
      const second = previewCli([...base, "--feature=JSON-EXPORT", "--feature=csv-export", "--feature=JSON-EXPORT",
        "--testing=standard", "--file=" + file, "--json"], 0, { env });
      assert.equal(sha(first), sha(second));
    }
  }),
  check("project-source-preview-export-boundaries", () => {
    for (const [file, feature] of [[jsonFile, csv], [recordsFile, "local-storage"]]) {
      const rejected = JSON.parse(previewCli([...base, "--feature", feature, "--file", file, "--json"], 2));
      assert.equal(rejected.error.issues[0].code, "unknown-planned-file");
      assert(!rejected.source);
    }
    for (const flag of ["--run-pinned-worklog", "--write", "--approve"]) {
      const rejected = JSON.parse(previewCli([...args(jsonFile), flag, "--json"], 2));
      assert.equal(rejected.error.issues[0].code, "unknown-option");
      assert(!rejected.source);
    }
  })
];

module.exports = { cli, all: [...units, ...cli] };
