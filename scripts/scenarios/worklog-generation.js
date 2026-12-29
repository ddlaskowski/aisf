"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { check, previewCli } = require("./check");
const { historicalTemplates } = require("./historical-projects");
const { pin, digest, identity } = require("../verification/generated-worklog/contract");
const { checkImports } = require("../verification/generated-worklog/graph");
const { directSafety, cliSafety } = require("./worklog-generation-safety");

const plan = args => require("../../dist/planning/projectPlan").createProjectPlan(args);
const proposals = () => require("../../dist/planning/projectChangeProposal");
const derive = p => require("../../dist/generation/sourceGenerationInput").createSourceGenerationInput(p);
const generate = input => require("../../dist/generation/sourceGenerationReview").createGeneratedSourcePreview(input);
const sets = () => require("../../dist/generation/exportModuleSet");
const targets = pin.modules.map(m => m.target);
const [entry, session, records, json, csv] = targets;
const both = ["csv-export", "json-export"];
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
  check("worklog-generation-feature-matrix", () => {
    const { projectTemplates } = require("../../dist/planning/projectIntent");
    assert.deepEqual(Object.keys(projectTemplates), Object.keys(historicalTemplates));
    let accepted = 0, rejected = 0;
    for (const [template, { features, languages }] of Object.entries(historicalTemplates)) {
      assert.deepEqual(projectTemplates[template].languages, languages);
      assert.deepEqual(projectTemplates[template].features, template === "node-cli" ? [...features, "worklog", "worklog-cli"] : features);
      for (let mask = 0; mask < 2 ** features.length; mask++) {
        const requested = features.filter((_, i) => mask & (1 << i));
        const selected = [...requested, "worklog"];
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const intent = { name: "worklog", template, language, testing, features: selected };
          const result = plan(intent);
          assert.deepEqual(result, plan({ ...intent, features: [...selected].reverse() }));
          if (template === "node-cli" && language === "javascript" && requested.join() === both.join()) {
            assert(result.ok);
            accepted++;
          } else {
            assert.equal(result.ok, false);
            assert.equal(result.error.code, "INVALID_PROJECT_INTENT");
            assert.ok(result.error.issues.some(issue => issue.code === "incompatible-feature"));
            assert(!result.filePlan);
            rejected++;
          }
        }
      }
    }
    assert.deepEqual([accepted, rejected], [2, 46]);
  }),
  check("worklog-generation-program-vi-identities", () => {
    // Captured before adding Worklog. A sorted line binds each target to its
    // old proposal ID and source review ID or unsupported selection code.
    const rows = [];
    for (const [template, { features, languages }] of Object.entries(historicalTemplates)) {
      for (let mask = 0; mask < 2 ** features.length; mask++) {
        const selected = features.filter((_, i) => mask & (1 << i));
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const old = plan({ name: "worklog", template, language, testing, features: selected });
          assert(old.ok);
          for (const { plannedPath } of old.filePlan.entries) {
            assert(!plannedPath.startsWith("src/worklog/"));
            const p = proposals().createProjectChangeProposal(old, plannedPath);
            const derived = derive(p);
            const value = derived.ok ? generate(derived.input).reviewId : derived.error.issues[0].code;
            rows.push([p.proposalId, plannedPath, value].join(" "));
          }
        }
      }
    }
    assert.equal(rows.length, 432);
    assert.equal(digest(rows.sort().join("\n") + "\n"), "sha256:460d5dd3d12554455a20efd749f2ddf12e269e630446d11611dd444247a1901c");
  }),
  check("worklog-generation-opt-in-normalization", () => {
    const initial = plan(pin.project);
    assert.deepEqual(plan({ name: "worklog", template: "NODE-CLI", features: ["WORKLOG", ...both] }), initial);
    const duplicate = plan({ ...pin.project, features: [...both, "worklog", " WORKLOG "] });
    assert.deepEqual(duplicate.filePlan, initial.filePlan);
    assert(duplicate.warnings.some(w => w.includes("included once")));
    const old = plan({ ...pin.project, features: both });
    assert.deepEqual(initial.filePlan.entries.filter(f => !old.filePlan.entries.some(row => row.plannedPath === f.plannedPath))
      .map(f => f.plannedPath), [entry, session]);
    assert(!old.blueprint.requirements.some(row => row.id === "worklog"));
    assert.deepEqual(plan({ ...pin.project, features: ["worklog"] }).error.issues.map(i => i.message), [
      "Worklog requires explicit selection of 'csv-export'.", "Worklog requires explicit selection of 'json-export'."
    ]);
  }),
  check("worklog-generation-plan-contract", () => {
    const p = plan(pin.project);
    // The test pin covers the JSON contract. The in-memory plan additionally
    // has undefined generatedAt and severity fields omitted by the renderer.
    assert.equal(identity("worklog-test-plan", JSON.parse(JSON.stringify(p))), pin.planId);
    assert.equal(p.summary.pendingApprovals, 6);
    assert.ok(p.approvalPlan.gates.every(g => g.decisionStatus === "pending-preview" && g.requiresHumanApproval));
    assert.deepEqual(p.filePlan.entries.find(f => f.plannedPath === session).dependsOn, [csv, json, records, entry]);
    assert.deepEqual(p.filePlan.entries.find(f => f.plannedPath === "src/cli.js").dependsOn, [session]);
    assert.deepEqual(p.dependencyPlan.entries.map(row => row.packageName), ["JSON", "Map", "node:stream", "node:test", "node:util"]);
    assert(p.filePlan.entries.every(f => f.mutationPolicy === "no-write"));
    assert(p.validationPlan.checks.every(c => c.executionPolicy === "no-execute"));
    assert.equal(p.restrictions.generatedProjectValidationAllowed, false);
    assert.equal(p.restrictions.runtimeActivationAllowed, false);
  }),
  check("worklog-generation-all-origins", () => {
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
    assert.deepEqual([origins.size, reviews.size, contents.size, unsupported], [25, 10, 5, 15]);
  }),
  check("worklog-generation-exact-reviewed-sources", () => {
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
    assert.deepEqual([bytes, lines], [10196, 278]);
  }),
  check("worklog-generation-syntax-stdin", () => {
    for (const target of targets) {
      const result = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], {
        input: build(target).preview.source, shell: false, windowsHide: true, encoding: "utf8",
        env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0);
      assert(!result.stdout && !result.stderr);
    }
  }),
  check("worklog-generation-malformed-source", () => {
    const { validateWorklogEntryModule } = require("../../dist/generation/generators/nodeCliWorklogEntry");
    const { validateWorklogSessionModule } = require("../../dist/generation/generators/nodeCliWorklogSession");
    for (const [target, validate] of [[entry, validateWorklogEntryModule], [session, validateWorklogSessionModule]]) {
      const { source } = build(target).preview;
      assert.equal(validate(source), undefined);
      for (const text of [null, "", source.slice(1), source.trimEnd(), "\uFEFF" + source, source + "\n",
        source.replaceAll("\n", "\r\n"), source.replace("readFields", "readOther")]) blocked(validate(text));
    }
  }),
  check("worklog-generation-immutable-inputs", () => {
    for (const target of targets) {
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
  check("worklog-generation-rehashed-proposals", () => {
    for (const target of [entry, session]) {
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
  check("worklog-generation-five-generator-dispatch", () => {
    const generators = [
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
  check("worklog-generation-review-separation", () => {
    const rows = targets.map(target => build(target).preview);
    for (const options of [{ name: "timelog" }, { testing: "extended" }]) {
      const others = targets.map(target => build(target, options).preview);
      others.forEach((v, i) => {
        assert.equal(v.contentId, rows[i].contentId);
        assert.notEqual(v.reviewId, rows[i].reviewId);
        assert.notEqual(v.proposalId, rows[i].proposalId);
      });
      blocked(sets().createWorklogApplicationSet(others));
    }
    const original = rows.slice(2).map(row => build(row.target, { features: both }).preview);
    const combined = sets().createWorklogExportSet(original);
    assert.equal(combined.moduleSetReviewId, "sha256:cb12d370e80d28ed437730d509f8e741357c9035e07346b3873b99d29859a709");
    assert.equal(combined.sourceSetId, "sha256:ff174a2be6614e5934675f7174d3d4964bfa2b55d6666e6e6e4bb4780545e7fa");
    blocked(sets().createWorklogExportSet(rows.slice(2)));
    blocked(sets().createWorklogApplicationSet([...rows.slice(0, 2), ...original]));
  }),
  check("worklog-generation-application-set", () => {
    const rows = targets.map(target => structuredClone(build(target).preview));
    const set = sets().createWorklogApplicationSet([...rows].reverse());
    assert(set.ok);
    frozen(set);
    assert.deepEqual(set.modules, pin.modules);
    assert.equal(set.sourceSetId, pin.sourceSetId);
    assert.equal(set.applicationSetReviewId, pin.applicationSetReviewId);
    assert.equal(set.modules.flatMap(m => m.imports).length, 9);
    const { ok, previews, applicationSetReviewId, ...context } = set;
    assert.equal(identity("worklog-application-set-review", context), applicationSetReviewId);
    const manifest = "aisf/worklog-session/v1\n" + previews.map(p => p.target + " " + digest(p.source) + "\n").join("");
    assert.equal(digest(manifest), pin.sourceSetId);
    rows[0].source = "";
    assert.equal(digest(set.previews[0].source), pin.modules[0].contentId);
    blocked(sets().createWorklogApplicationSet(rows));
  }),
  check("worklog-generation-no-metadata-accessors", () => {
    let calls = 0;
    const field = { get() { calls++; return "never"; } };
    const { proposal, input } = build(session);
    blocked(derive(Object.defineProperty(proposal, "target", field)));
    blocked(generate(Object.defineProperty(structuredClone(input), "generatorId", field)));
    const copy = structuredClone(input);
    Object.defineProperty(copy.project.features, 0, field);
    blocked(generate(copy));
    const rows = targets.map(target => structuredClone(build(target).preview));
    Object.defineProperty(rows[0], "source", field);
    blocked(sets().createWorklogApplicationSet(rows));
    assert.equal(calls, 0);
  }),
  check("worklog-generation-blocked-assemblies", () => {
    const rows = targets.map(target => build(target).preview);
    const duplicate = [...rows.slice(0, 4), rows[0]];
    const sparse = [...rows];
    delete sparse[1];
    for (const bad of [[], null, rows.slice(1), [...rows, rows[1]], duplicate, sparse,
      [{ ...rows[0], reviewId: rows[1].reviewId }, ...rows.slice(1)],
      [{ ...rows[0], restrictions: { ...rows[0].restrictions, executionAllowed: true } }, ...rows.slice(1)]]) {
      blocked(sets().createWorklogApplicationSet(bad));
    }
  }),
  directSafety
];

const base = ["--name", "worklog", "--template", "node-cli"];
const args = [...base, "--feature", "worklog", "--feature", "csv-export", "--feature", "json-export"];
const cmd = "project-source-preview";
const cli = [
  check("project-source-preview-worklog-help", () => {
    for (const command of ["project-plan", "project-proposal", cmd]) {
      const help = previewCli([command, "--help"]).trimEnd();
      assert.equal(JSON.parse(previewCli([command, "-h", "--json"])).help, help);
      for (const token of ["worklog", "csv-export", "json-export", "local-storage"]) assert(help.includes(token));
      if (command === cmd) for (const target of targets) assert(help.includes(target));
    }
  }),
  check("project-source-preview-worklog-plan-and-proposals", () => {
    const result = JSON.parse(previewCli(["project-plan", ...args, "--json"]));
    assert.equal(identity("worklog-test-plan", result), pin.planId);
    const text = previewCli(["project-plan", ...args]);
    for (const token of ["in-memory", "Gregorian", "1–1440", "privateNote", entry, session]) assert(text.includes(token));
    for (const m of pin.modules) {
      const p = JSON.parse(previewCli(["project-proposal", ...args, "--file", m.target, "--json"]));
      assert.equal(p.proposalId, m.proposalId);
      assert.equal(p.target.plannedPath, m.target);
    }
  }),
  check("project-source-preview-worklog-text-and-json", () => {
    for (const m of pin.modules) {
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
  check("project-source-preview-worklog-equivalent-options", () => {
    const result = previewCli([cmd, ...args, "--file", session, "--json"]);
    assert.equal(result, previewCli([cmd, ...base, "--feature=JSON-EXPORT", "--feature=WORKLOG",
      "--feature=csv-export", "--feature=worklog", "--language=javascript", "--testing=standard", "--file=" + session, "--json"]));
  }),
  check("project-source-preview-worklog-rejections", () => {
    for (const [options, code] of [
      [[...base, "--feature=worklog", "--file", entry], "incompatible-feature"],
      [[...base, "--feature=csv-export", "--feature=json-export", "--file", entry], "unknown-planned-file"],
      [[...args, "--feature=local-storage", "--file", session], "incompatible-feature"],
      [[...args, "--language=typescript", "--file", session], "incompatible-feature"],
      [[...args, "--file", "src/index.js"], "unsupported-generator-target"],
      [[...args, "--file", "../session.js"], "invalid-path"],
      ...["--run-pinned-session", "--source", "--write", "--execute", "--output-file", "--approve", "--image"]
        .map(flag => [[...args, "--file", entry, flag], "unknown-option"])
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
