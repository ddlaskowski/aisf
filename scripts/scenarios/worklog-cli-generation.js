"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { check, previewCli } = require("./check");
const { historicalTemplates } = require("./historical-projects");
const { pin: core, digest, identity } = require("../verification/generated-worklog/contract");
const { pin, planId } = require("../verification/generated-worklog-cli/contract");
const { checkImports } = require("../verification/generated-worklog-cli/graph");
const { directSafety, cliSafety } = require("./worklog-cli-generation-safety");

const plan = args => require("../../dist/planning/projectPlan").createProjectPlan(args);
const proposals = () => require("../../dist/planning/projectChangeProposal");
const derive = p => require("../../dist/generation/sourceGenerationInput").createSourceGenerationInput(p);
const generate = input => require("../../dist/generation/sourceGenerationReview").createGeneratedSourcePreview(input);
const sets = () => require("../../dist/generation/exportModuleSet");
const targets = pin.modules.map(m => m.target);
const [command, main, entry, session, records, json, csv] = targets;
const features = pin.project.features;
const build = (target, options = {}) => {
  const p = proposals().createProjectChangeProposal(plan({ ...pin.project, ...options }), target);
  assert(p.ok);
  const derived = derive(p);
  assert(derived.ok);
  const preview = generate(derived.input);
  assert(preview.ok);
  return { proposal: p, input: derived.input, preview };
};

function blocked(result) {
  assert.equal(result.ok, false);
  assert.equal(result.reviewStatus, "blocked");
  for (const key of ["proposalId", "source", "contentId", "reviewId", "applicationSetReviewId", "previews", "input"]) {
    assert(!Object.hasOwn(result, key), key);
  }
}

function frozen(value) {
  if (value && typeof value === "object") {
    assert(Object.isFrozen(value));
    Object.values(value).forEach(frozen);
  }
}

const units = [
  check("worklog-cli-generation-feature-matrix", () => {
    const accepted = [];
    for (const [template, { features: historical, languages }] of Object.entries(historicalTemplates)) {
      const options = [...historical, "worklog"];
      for (let mask = 0; mask < 2 ** options.length; mask++) {
        const requested = [...options.filter((_, i) => mask & (1 << i)), "worklog-cli"];
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const intent = { name: "worklog", template, language, testing, features: requested };
          const result = plan(intent);
          assert.deepEqual(result, plan({ ...intent, features: [...requested].reverse() }));
          if (result.ok) accepted.push(result.intent);
          else {
            assert.equal(result.error.code, "INVALID_PROJECT_INTENT");
            assert(result.error.issues.some(i => i.code === "incompatible-feature"));
            assert(!result.filePlan);
          }
        }
      }
    }
    assert.deepEqual(accepted, [pin.project, { ...pin.project, testing: "extended" }]);
  }),
  check("worklog-cli-generation-explicit-opt-in", () => {
    for (const selected of [[], ["csv-export", "json-export"], core.project.features]) {
      const current = plan({ ...pin.project, features: selected });
      assert(current.ok);
      for (const target of [command, main]) {
        const result = derive(proposals().createProjectChangeProposal(current, target));
        blocked(result);
        assert.equal(result.error.issues[0].code, "unsupported-generator-target");
      }
    }
    const p = plan(pin.project);
    const duplicate = plan({ ...pin.project, features: [" WORKLOG-CLI ", ...features, "WORKLOG"] });
    assert.deepEqual(duplicate.filePlan, p.filePlan);
    assert(duplicate.warnings.some(w => w.includes("included once")));
    assert.deepEqual(plan({ name: "worklog", template: "NODE-CLI", features: features.map(f => f.toUpperCase()) }), p);
    assert.equal(planId(JSON.parse(JSON.stringify(p))), pin.planId);
    assert.deepEqual(p.filePlan.entries.map(f => f.plannedPath), plan(core.project).filePlan.entries.map(f => f.plannedPath));
    const file = target => p.filePlan.entries.find(f => f.plannedPath === target);
    assert.deepEqual(file(command).dependsOn, []);
    assert.deepEqual(file(main).dependsOn, [command, session]);
    assert.equal(file(main).fileRole, "entrypoint");
    assert.deepEqual(p.dependencyPlan.entries.map(d => d.packageName), ["JSON", "Map", "node:buffer", "node:stream", "node:test"]);
    assert(p.filePlan.entries.every(f => f.mutationPolicy === "no-write"));
    assert(p.approvalPlan.gates.every(g => g.decisionStatus === "pending-preview" && g.requiresHumanApproval));
    assert(p.validationPlan.checks.every(c => c.executionPolicy === "no-execute"));
  }),
  check("worklog-cli-generation-all-origins", () => {
    const origins = new Set(), reviews = new Set(), contents = new Set();
    let unsupported = 0;
    for (const testing of ["standard", "extended"]) {
      const current = plan({ ...pin.project, testing });
      for (const { plannedPath, dependsOn, requirementId, relatedFeatures } of current.filePlan.entries) {
        const p = proposals().createProjectChangeProposal(current, plannedPath);
        assert(p.ok);
        assert.equal(p.target.plannedPath, plannedPath);
        assert.deepEqual(p.requirements.map(q => q.id), [...new Set([requirementId, ...relatedFeatures])].sort());
        assert.deepEqual(p.relatedFiles.filter(f => f.relationship === "depends-on").map(f => f.plannedPath), dependsOn);
        const { ok, proposalId, ...body } = p;
        assert.equal(identity("project-change-proposal", body), proposalId);
        origins.add(proposalId);
        const derived = derive(p);
        if (!targets.includes(plannedPath)) {
          blocked(derived);
          assert.equal(derived.error.issues[0].code, "unsupported-generator-target");
          unsupported++;
          continue;
        }
        const preview = generate(derived.input);
        assert.equal(preview.proposalId, proposalId);
        assert.equal(preview.contentId, pin.modules.find(m => m.target === plannedPath).contentId);
        assert.equal(preview.validationExpectations.some(c => c.checkId === "check-extended"), testing === "extended");
        reviews.add(preview.reviewId);
        contents.add(preview.contentId);
      }
    }
    assert.deepEqual([origins.size, reviews.size, contents.size, unsupported], [25, 14, 7, 11]);
  }),
  check("worklog-cli-generation-exact-reviewed-sources", () => {
    let bytes = 0, lines = 0;
    for (const m of pin.modules) {
      const { preview } = build(m.target);
      const { preparedBy, ...expected } = m;
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(preview[key], value, key);
      const { ok, source, sourceByteCount, sourceLineCount, reviewId, ...context } = preview;
      assert.equal(identity("generated-source-review", context), reviewId);
      assert.equal(digest(source), m.contentId);
      assert.equal(Buffer.byteLength(source), sourceByteCount);
      assert.equal(source.split("\n").length - 1, sourceLineCount);
      assert(source.endsWith("}\n") && !/[\uFEFF\r]/.test(source));
      checkImports(source, m.target);
      bytes += sourceByteCount;
      lines += sourceLineCount;
      assert.deepEqual(preview.application, pin.application);
      assert.equal(preview.review.behaviorVerified, false);
      assert.equal(preview.review.status, "pending-preview");
      assert.equal(preview.compatibility.creationPolicy, "forbidden");
      assert.equal(preview.compatibility.safePatchCompatibility, "unsupported");
      assert(preview.review.humanReviewRequired && !preview.restrictions.generatedSourceExecutionAllowed);
    }
    assert.deepEqual([bytes, lines], [14220, 397]);
  }),
  check("worklog-cli-generation-syntax-stdin", () => {
    for (const target of [command, main]) {
      const result = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], {
        input: build(target).preview.source, shell: false, windowsHide: true, encoding: "utf8",
        env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0);
      assert(!result.stdout && !result.stderr);
    }
  }),
  check("worklog-cli-generation-malformed-source", () => {
    const { validateWorklogCommandModule } = require("../../dist/generation/generators/nodeCliWorklogCommand");
    const { validateWorklogMainModule } = require("../../dist/generation/generators/nodeCliWorklogMain");
    for (const [target, validate] of [[command, validateWorklogCommandModule], [main, validateWorklogMainModule]]) {
      const { source } = build(target).preview;
      assert.equal(validate(source), undefined);
      for (const text of [null, "", source.slice(1), source.trimEnd(), "\uFEFF" + source, source + "\n",
        source.replaceAll("\n", "\r\n"), source.replace("parseCommand", "parseOther")]) blocked(validate(text));
    }
  }),
  check("worklog-cli-generation-immutable-inputs", () => {
    for (const target of [command, main]) {
      const { proposal, input, preview } = build(target);
      frozen(input);
      frozen(preview);
      assert(!Object.isFrozen(proposal.requirements[0]));
      proposal.requirements[0].functional = "caller-change";
      assert.notEqual(input.requirements[0].functional, "caller-change");
      assert.deepEqual(generate(JSON.parse(JSON.stringify(input))), preview);
      for (const key of ["generatorId", "proposalId", "imports", "application", "requirements", "relatedFiles", "restrictions"]) {
        const bad = structuredClone(input);
        delete bad[key];
        blocked(generate(bad));
      }
      blocked(generate({ ...input, imports: ["../other.js"] }));
      blocked(generate({ ...input, source: "caller" }));
    }
  }),
  check("worklog-cli-generation-rehashed-proposals", () => {
    for (const target of [command, main]) {
      const { proposal } = build(target);
      for (const mutate of [p => p.requirements.pop(), p => p.relatedFiles.pop(), p => p.dependencies.pop(),
        p => p.restrictions.executionAllowed = true, p => p.review.approvalStatus = "approved",
        p => p.target.purpose = "other", p => p.target.plannedPath = csv, p => p.risks.pop()]) {
        const changed = structuredClone(proposal);
        mutate(changed);
        changed.proposalId = proposals().projectChangeProposalId(changed);
        blocked(derive(changed));
      }
    }
  }),
  check("worklog-cli-generation-seven-generator-dispatch", () => {
    const generators = [
      require("../../dist/generation/generators/nodeCliWorklogCommand").generateNodeCliWorklogCommand,
      require("../../dist/generation/generators/nodeCliWorklogMain").generateNodeCliWorklogMain,
      require("../../dist/generation/generators/nodeCliWorklogEntry").generateNodeCliWorklogEntry,
      require("../../dist/generation/generators/nodeCliWorklogSession").generateNodeCliWorklogSession,
      require("../../dist/generation/generators/nodeCliExportRecords").generateNodeCliExportRecords,
      require("../../dist/generation/generators/nodeCliJsonExporter").generateNodeCliJsonExporter,
      require("../../dist/generation/generators/nodeCliCsvExporter").generateNodeCliCsvExporter
    ];
    for (const [i, m] of pin.modules.entries()) {
      const { input } = build(m.target);
      for (const [j, generateOne] of generators.entries()) {
        if (i !== j) blocked(generateOne(input));
        else assert.equal(digest(generateOne(input).source), m.contentId);
      }
      for (const id of ["__proto__", "other", "../../unplanned.js", "constructor"]) {
        blocked(generate({ ...input, generatorId: id }));
      }
    }
  }),
  check("worklog-cli-generation-review-separation", () => {
    const rows = targets.map(target => build(target).preview);
    for (const options of [{ name: "timelog" }, { testing: "extended" }]) {
      const others = targets.map(target => build(target, options).preview);
      others.forEach((v, i) => {
        assert.equal(v.contentId, rows[i].contentId);
        assert.notEqual(v.reviewId, rows[i].reviewId);
        assert.notEqual(v.proposalId, rows[i].proposalId);
      });
      blocked(sets().createWorklogCliSet(others));
    }
    const previous = targets.slice(2).map(target => build(target, { features: core.project.features }).preview);
    const combined = sets().createWorklogApplicationSet(previous);
    assert.equal(combined.sourceSetId, core.sourceSetId);
    assert.equal(combined.applicationSetReviewId, core.applicationSetReviewId);
    previous.forEach((v, i) => {
      assert.equal(v.source, rows[i + 2].source);
      assert.notEqual(v.reviewId, rows[i + 2].reviewId);
    });
    blocked(sets().createWorklogApplicationSet(rows.slice(2)));
    blocked(sets().createWorklogExportSet(rows.slice(4)));
    blocked(sets().createWorklogCliSet([...rows.slice(0, 2), ...previous]));
  }),
  check("worklog-cli-generation-application-set", () => {
    const rows = targets.map(target => structuredClone(build(target).preview));
    const set = sets().createWorklogCliSet([...rows].reverse());
    assert(set.ok);
    frozen(set);
    assert.deepEqual(set.modules, pin.modules);
    assert.equal(set.sourceSetId, pin.sourceSetId);
    assert.equal(set.applicationSetReviewId, pin.applicationSetReviewId);
    assert.equal(set.modules.flatMap(m => m.imports).length, 12);
    const { ok, previews, applicationSetReviewId, ...context } = set;
    assert.equal(identity("worklog-cli-application-set-review", context), applicationSetReviewId);
    const manifest = "aisf/worklog-cli/v1\n" + previews.map(p => p.target + " " + digest(p.source) + "\n").join("");
    assert.equal(digest(manifest), pin.sourceSetId);
    rows[0].source = "";
    assert.equal(digest(set.previews[0].source), pin.modules[0].contentId);
    blocked(sets().createWorklogCliSet(rows));
  }),
  check("worklog-cli-generation-no-metadata-accessors", () => {
    let calls = 0;
    const field = { get() { calls++; return "never"; } };
    const { proposal, input } = build(main);
    blocked(derive(Object.defineProperty(proposal, "target", field)));
    blocked(generate(Object.defineProperty(structuredClone(input), "generatorId", field)));
    const copy = structuredClone(input);
    Object.defineProperty(copy.project.features, 0, field);
    blocked(generate(copy));
    const rows = targets.map(target => structuredClone(build(target).preview));
    Object.defineProperty(rows[0], "source", field);
    blocked(sets().createWorklogCliSet(rows));
    assert.equal(calls, 0);
  }),
  check("worklog-cli-generation-blocked-assemblies", () => {
    const rows = targets.map(target => build(target).preview);
    const duplicate = [...rows.slice(0, 6), rows[0]];
    const sparse = [...rows];
    delete sparse[1];
    for (const bad of [[], null, rows.slice(1), [...rows, rows[1]], duplicate, sparse,
      [{ ...rows[0], reviewId: rows[1].reviewId }, ...rows.slice(1)],
      [{ ...rows[0], restrictions: { ...rows[0].restrictions, executionAllowed: true } }, ...rows.slice(1)]]) {
      blocked(sets().createWorklogCliSet(bad));
    }
  }),
  directSafety
];

const base = ["--name", "worklog", "--template", "node-cli"];
const args = [...base, "--feature", "worklog-cli", "--feature", "worklog", "--feature", "csv-export", "--feature", "json-export"];
const cmd = "project-source-preview";
const cli = [
  check("project-source-preview-worklog-cli-help", () => {
    for (const command of ["project-plan", "project-proposal", cmd]) {
      const help = previewCli([command, "--help"]).trimEnd();
      assert.equal(JSON.parse(previewCli([command, "-h", "--json"])).help, help);
      for (const token of ["worklog-cli", "worklog", "csv-export", "json-export", "local-storage"]) assert(help.includes(token));
      if (command === cmd) for (const target of targets) assert(help.includes(target));
    }
  }),
  check("project-source-preview-worklog-cli-plan-and-proposals", () => {
    const result = JSON.parse(previewCli(["project-plan", ...args, "--json"]));
    assert.equal(planId(result), pin.planId);
    const text = previewCli(["project-plan", ...args]);
    for (const token of ["worklog-cli", "node:buffer", command, main, session]) assert(text.includes(token));
    for (const m of pin.modules.slice(0, 2)) {
      const p = JSON.parse(previewCli(["project-proposal", ...args, "--file", m.target, "--json"]));
      assert.equal(p.proposalId, m.proposalId);
      assert.equal(p.target.plannedPath, m.target);
    }
  }),
  check("project-source-preview-worklog-cli-text-and-json", () => {
    for (const m of pin.modules.slice(0, 2)) {
      const request = [cmd, ...args, "--file", m.target];
      const result = JSON.parse(previewCli([...request, "--json"]));
      assert.equal(result.reviewId, m.reviewId);
      assert.deepEqual(result.imports, m.imports);
      const text = previewCli(request);
      for (const token of [m.proposalId, m.reviewId, m.contentId, "pending-preview", "ESM imports", ...m.imports]) {
        assert(text.includes(token));
      }
      assert(text.endsWith("--- BEGIN JAVASCRIPT " + m.target + " ---\n" + result.source + "--- END JAVASCRIPT ---\n"));
    }
  }),
  check("project-source-preview-worklog-cli-equivalent-options", () => {
    const result = previewCli([cmd, ...args, "--file", main, "--json"]);
    assert.equal(result, previewCli([cmd, ...base, "--feature=WORKLOG-CLI", "--feature=JSON-EXPORT", "--feature=WORKLOG",
      "--feature=csv-export", "--feature=worklog", "--language=javascript", "--testing=standard", "--feature=worklog-cli", "--file=" + main, "--json"]));
  }),
  check("project-source-preview-worklog-cli-rejections", () => {
    for (const [options, code] of [
      [[...base, "--feature=worklog-cli", "--feature=csv-export", "--feature=json-export", "--file", command], "incompatible-feature"],
      [[...base, "--feature=worklog", "--feature=csv-export", "--feature=json-export", "--file", command], "unsupported-generator-target"],
      [[...args, "--feature=local-storage", "--file", main], "incompatible-feature"],
      [[...args, "--language=typescript", "--file", main], "incompatible-feature"],
      [[...args, "--file", "package.json"], "unsupported-generator-target"],
      [[...args, "--file", "test/cli.test.js"], "unsupported-generator-target"],
      [[...args, "--file", "../session.js"], "invalid-path"],
      ...["--run-pinned-cli", "--interactive", "--source", "--write", "--execute", "--output-file", "--approve", "--image"]
        .map(flag => [[...args, "--file", main, flag], "unknown-option"])
    ]) {
      const result = JSON.parse(previewCli([cmd, ...options, "--json"], 2));
      assert(!result.ok && !result.source && !result.sourcePreviewEligible);
      assert(result.error.issues.some(r => r.code === code));
      assert.equal(result.restrictions.fileWriteAllowed, false);
    }
  }),
  cliSafety
];

module.exports = { cli, all: [...units, ...cli] };
