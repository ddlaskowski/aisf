const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { check, previewCli } = require("./check");
const intentChecks = require("./project-intent");

const node = { name: "worklog", template: "node-cli" };
const site = { name: "portfolio", template: "static-site" };
const plan = input => require("../../dist/planning/projectPlan.js").createProjectPlan(input);
const paths = result => result.filePlan.entries.map(row => row.plannedPath);
const args = input => ["project-plan", "--name", input.name, "--template", input.template,
  ...(input.features ?? []).flatMap(feature => ["--feature", feature]),
  ...(input.language ? ["--language", input.language] : []), ...(input.testing ? ["--testing", input.testing] : [])];

function assertPlan(result) {
  assert.ok(result.ok && result.readonly && result.previewOnly && result.stdoutOnly);
  assert.equal(result.projectGenerationEnabled, false);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.approvalPlan.projectGenerationApproved, false);
  assert.ok(result.approvalPlan.gates.every(row => row.requiresHumanApproval && row.decisionStatus === "pending-preview"));
  assert.equal(result.summary.pendingApprovals, result.approvalPlan.gates.length);
  assert.ok(result.validationPlan.checks.every(row => row.executionPolicy === "no-execute" && row.requiresApproval));
  assert.ok(result.riskPlan.risks.every(row => row.mitigationPolicy === "manual-review-required" && row.recommendations.length));
  assert.ok(result.rollbackPlan.steps.every(row => row.executionStatus === "not-executed" && row.requiresHumanApproval));
  assert.equal(result.readonlyContract.runtimeGovernanceEnabled, false);
  assert.equal(result.readonlyContract.runtimeAutonomyEnabled, false);
  for (const [key, value] of Object.entries(result.restrictions)) {
    if (/(Allowed|Approved|Enabled)$/.test(key)) assert.equal(value, false, key);
  }
  for (const key of ["manualApprovalRequired", "singleFileMutationOnly", "safePatchEngineOnly"]) assert.equal(result.restrictions[key], true);
  assert.equal(result.contracts.inputs.find(field => field.group === "approvalPreferences").value, "manual-approval-required");
  assert.equal(result.contracts.outputs.find(field => field.group === "jsonPreviewOutput").outputPolicy, "stdout-only");
  assert.equal(result.contracts.mutation.find(row => row.group === "multiFileMutationBoundary").mutationPolicy, "forbidden");
  assert.deepEqual(result.summary.counts, {
    blueprint: result.blueprint.sections.length, filePlan: paths(result).length,
    dependencyPlan: result.dependencyPlan.entries.length, validationPlan: result.validationPlan.checks.length,
    approvalPlan: result.approvalPlan.gates.length, riskPlan: result.riskPlan.risks.length, rollbackPlan: result.rollbackPlan.steps.length
  });
  assert.doesNotMatch(JSON.stringify(result), /"score":|"approved-preview-only"|"generatedAt":/);
}

function cliPlan(input) {
  const output = previewCli([...args(input), "--json"]);
  const result = JSON.parse(output);
  assertPlan(result);
  assert.deepEqual(result, JSON.parse(JSON.stringify(plan(input))));
  return result;
}

const units = [
  ...intentChecks,
  check("planning-feature-matrix", () => {
    const { historicalTemplates: projectTemplates } = require("./historical-projects");
    for (const base of [node, site]) {
      const { features: options, languages } = projectTemplates[base.template];
      for (let mask = 0; mask < 2 ** options.length; mask++) {
        const features = options.filter((_, index) => mask & (1 << index));
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const input = { ...base, features, language, testing };
          const result = plan(input);
          assertPlan(result);
          assert.deepEqual(plan({ ...input, features: [...features].reverse() }), result);
          assert.deepEqual(paths(result), [...new Set(paths(result))].sort());
          assert.deepEqual(result.intent.features, [...features].sort());
          assert.equal(result.validationPlan.checks.some(row => row.checkId === "check-extended"), testing === "extended");
          assert.equal(result.validationPlan.checks.some(row => row.checkId === "check-types"), language === "typescript");
          for (const feature of options) {
            const requested = features.includes(feature);
            assert.equal(result.blueprint.requirements.some(row => row.id === feature), requested);
            assert.equal(result.filePlan.entries.some(row => row.relatedFeatures.includes(feature)), requested);
            assert.equal(result.dependencyPlan.entries.some(row => row.relatedFeatures.includes(feature)), requested);
            assert.equal(result.validationPlan.checks.some(row => row.checkId === "check-" + feature), requested);
            assert.equal(result.riskPlan.risks.some(row => row.riskId === "risk-" + feature), requested);
            assert.equal(result.rollbackPlan.steps.some(row => row.stepId === "recover-" + feature), requested);
          }
          const exporters = features.filter(feature => feature.endsWith("-export"));
          const shared = result.filePlan.entries.filter(row => row.plannedPath.startsWith("src/export/records."));
          assert.equal(shared.length, exporters.length ? 1 : 0);
          if (exporters.length) assert.deepEqual(shared[0].relatedFeatures, exporters);
          for (const file of result.filePlan.entries) {
            assert.ok(file.relatedFeatures.every(feature => features.includes(feature)));
            assert.ok(file.dependsOn.every(ref => paths(result).includes(ref)));
            assert.ok(result.blueprint.requirements.some(row => row.id === file.requirementId));
          }
          for (const row of result.dependencyPlan.entries) {
            assert.equal(new Set(row.requiredBy).size, row.requiredBy.length);
            assert.ok(row.requiredBy.every(ref => result.blueprint.requirements.some(req => req.id === ref)));
          }
          const reviews = new Map(result.approvalPlan.gates.map(row => [row.gateType, row.requiredFor]));
          assert.deepEqual([...reviews.get("file-plan-review")].sort(), paths(result));
          assert.deepEqual([...reviews.get("validation-plan-review")].sort(), result.validationPlan.checks.map(row => row.checkId).sort());
        }
      }
    }
  }),
  check("planning-locale-independent-order", () => {
    for (const input of [
      { ...node, features: ["csv-export", "local-storage", "json-export"], language: "typescript", testing: "extended" },
      { ...site, features: ["contact-form", "gallery", "multilingual"], testing: "extended" }
    ]) {
      const result = plan(input);
      for (const list of [
        ...result.filePlan.entries.map(row => row.dependsOn), ...result.dependencyPlan.entries.map(row => row.requiredBy),
        ...result.approvalPlan.gates.map(row => row.requiredFor), ...result.validationPlan.checks.map(row => row.requiredBy),
        result.blueprint.sections.map(row => row.sectionType), result.approvalPlan.gates.map(row => row.gateId),
        result.validationPlan.checks.map(row => row.checkId), result.riskPlan.risks.map(row => row.riskId),
        result.rollbackPlan.steps.map(row => row.stepId), result.contracts.inputs.map(row => row.fieldId),
        result.contracts.outputs.map(row => row.group), result.contracts.mutation.map(row => row.group),
        result.warnings, result.recommendations.map(row => row.message), result.restrictions.forbiddenActions
      ]) assert.deepEqual(list, [...list].sort());
    }
  }),
  check("planning-requirement-changes", () => {
    const basic = plan(node);
    const csv = plan({ ...node, features: ["csv-export"] });
    assert.equal(csv.filePlan.entries.length - basic.filePlan.entries.length, 3);
    assert.ok(csv.blueprint.requirements.some(row => row.functional.includes("UTF-8 CSV")));
    assert.match(csv.validationPlan.checks.find(row => row.checkId === "check-csv-export").expectedSignal, /multiline/);
    assert.match(csv.riskPlan.risks.find(row => row.riskId === "risk-csv-export").description, /formulas/);
    assert.ok(csv.dependencyPlan.entries.some(row => row.packageName === "node:stream"));
    assert.ok(!basic.dependencyPlan.entries.some(row => row.packageName === "node:stream"));
    const storage = plan({ ...node, features: ["local-storage"] });
    assert.ok(storage.dependencyPlan.entries.some(row => row.packageName === "node:fs/promises"));
    assert.match(storage.rollbackPlan.steps.find(row => row.stepId === "recover-local-storage").description, /backup/);
    assert.equal(storage.restrictions.runtimePersistenceAllowed, false);
  })
];

const rendering = check("project-plan-rendering", () => {
  const { renderProjectPlan } = require("../../dist/cli/projectPlanCommand.js");
  const text = renderProjectPlan(plan({ ...site, features: ["gallery"] }));
  for (const label of ["Blueprint", "gallery.html", "Dependencies", "Validation (not run)", "Required human reviews", "Risks",
    "Rollback and recovery (not executed)", "Warnings", "Recommendations", "Safe Patch Engine"]) assert.ok(text.includes(label), label);
  assert.match(renderProjectPlan(plan({})), /No project plan produced/);
});

function snapshot(directory) {
  return fs.readdirSync(directory).sort().map(name => {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    return stat.isDirectory() ? [name, snapshot(file)] : [name, stat.mtimeMs, fs.readFileSync(file, "hex")];
  });
}

const cli = [
  check("project-plan-help-and-human-output", () => {
    const help = previewCli(["project-plan", "--help"]);
    for (const option of ["--language", "--testing", "--feature", "node-cli", "static-site", "contact-form", "csv-export", "local-storage"]) {
      assert.ok(help.includes(option));
    }
    assert.equal(JSON.parse(previewCli(["project-plan", "--help", "--json"])).help + "\n", help);
    const text = previewCli(args({ ...node, features: ["csv-export"] }));
    assert.match(text, /worklog project plan/);
    assert.match(text, /src\/export\/csv\.js/);
    assert.match(text, /Project generation and execution are disabled/);
    assert.match(previewCli(args({ ...node, features: ["gallery"] }), 2), /incompatible-feature/);
  }),
  check("project-plan-minimal-node-cli", () => {
    const result = cliPlan(node);
    assert.ok(paths(result).includes("src/index.js"));
    assert.equal(result.validationPlan.checks[0].checkId, "check-node-cli");
    assert.doesNotMatch(JSON.stringify(result), /csv-export|gallery|contact-form|src\/export/);
    assert.equal(result.contracts.inputs.find(row => row.group === "projectType").value, "cli");
  }),
  check("project-plan-csv-export", () => {
    const result = cliPlan({ ...node, features: ["csv-export"] });
    assert.ok(paths(result).includes("src/export/csv.js"));
    assert.ok(paths(result).includes("test/csv-export.test.js"));
    assert.doesNotMatch(JSON.stringify(result), /json-export|gallery|contact-form/);
  }),
  check("project-plan-combined-cli", () => {
    const result = cliPlan({ ...node, features: ["csv-export", "json-export"], language: "typescript", testing: "extended" });
    assert.ok(paths(result).includes("src/export/json.ts"));
    assert.equal(paths(result).filter(name => name === "src/export/records.ts").length, 1);
    assert.ok(result.validationPlan.checks.some(row => row.checkId === "check-json-export"));
    assert.ok(result.validationPlan.checks.some(row => row.checkId === "check-csv-export"));
    assert.ok(result.validationPlan.checks.some(row => row.checkId === "check-types"));
  }),
  check("project-plan-static-gallery", () => {
    const result = cliPlan({ ...site, features: ["gallery"] });
    assert.ok(paths(result).includes("gallery.html"));
    assert.ok(paths(result).includes("index.html"));
    assert.ok(result.validationPlan.checks.some(row => row.expectedSignal.includes("captions")));
    assert.doesNotMatch(JSON.stringify(result), /src\/index|node:test|node:stream|csv-export/);
  }),
  check("project-plan-multilingual-contact-site", () => {
    const result = cliPlan({ ...site, name: "business-site", features: ["gallery", "contact-form", "multilingual"] });
    assert.ok(paths(result).includes("assets/languages.js"));
    assert.match(result.blueprint.limitations.join(" "), /future integration requiring explicit backend design/);
    assert.match(result.validationPlan.checks.find(row => row.checkId === "check-multilingual").expectedSignal, /captions.*contact labels/);
    assert.match(result.validationPlan.checks.find(row => row.checkId === "check-contact-form").expectedSignal, /nor a pointer action may submit/);
    assert.doesNotMatch(JSON.stringify(result), /https?:\/\/|api[_-]?key|password/i);
  }),
  check("project-plan-cli-errors", () => {
    for (const [options, code] of [
      [[], "missing-input"], [["--name", "x", "--template", "unknown"], "unsupported-template"],
      [["--name", "x", "--template", "node-cli", "--feature", "gallery"], "incompatible-feature"],
      [["--name", "../escape", "--template", "static-site"], "invalid-name"],
      [["--name", "C:\\Temp", "--template", "node-cli"], "invalid-name"],
      [["--name", "x", "--name", "y"], "conflicting-option"],
      [["--name", "--template", "node-cli"], "missing-value"],
      [["--template", "node-cli", "--template", "static-site"], "conflicting-option"],
      [["--input-file", "project.json"], "unknown-option"], [["--run"], "unknown-option"],
      [["--feature=$(echo bad)", "--name=x", "--template=node-cli"], "unsupported-feature"]
    ]) {
      const data = JSON.parse(previewCli(["project-plan", ...options, "--json"], 2));
      assert.equal(data.ok, false);
      assert.equal(data.error.code, "INVALID_PROJECT_INTENT");
      assert.ok(data.error.issues.some(row => row.code === code));
      assert.equal(data.blueprint, undefined);
      assert.equal(data.filePlan, undefined);
      assert.equal(data.projectGenerationEnabled, false);
    }
  }),
  check("project-plan-byte-determinism", () => {
    const input = [...args({ ...node, features: ["csv-export", "json-export"] }), "--json"];
    const first = previewCli(input);
    assert.equal(previewCli(input), first);
    assert.equal(previewCli(["project-plan", "--json", "--feature=JSON-EXPORT", "--name=worklog", "--feature=csv-export", "--template=NODE-CLI"]), first);
    const duplicates = JSON.parse(previewCli([...input, "--feature", "CSV-EXPORT"]));
    assert.deepEqual(duplicates.filePlan, JSON.parse(first).filePlan);
    assert.ok(duplicates.warnings.some(warning => warning.includes("included once")));
    const invalid = ["project-plan", "--template", "bad", "--json"];
    assert.equal(previewCli(invalid, 2), previewCli(invalid, 2));
  }),
  check("project-plan-isolated-safety", () => {
    const root = fs.realpathSync(os.tmpdir());
    const cwd = fs.mkdtempSync(path.join(root, "aisf-preview-"));
    try {
      fs.writeFileSync(path.join(cwd, "package.json"), '{"name":"sentinel"}\n');
      fs.writeFileSync(path.join(cwd, "package-lock.json"), "{}\n");
      fs.mkdirSync(path.join(cwd, "src"));
      fs.writeFileSync(path.join(cwd, "src/index.js"), "// sentinel\n");
      const baseline = snapshot(cwd);
      const options = { cwd, nodeArgs: ["--require", path.join(__dirname, "preview-guard.js")] };
      for (const [input, status] of [
        [args({ ...node, features: ["local-storage", "csv-export", "json-export"] }), 0],
        [args({ ...site, features: ["gallery", "contact-form", "multilingual"] }), 0],
        [args({ ...node, name: "../outside" }), 2], [args({ ...node, template: "unknown" }), 2],
        [["controlled-runtime-diagnostics"], 0]
      ]) {
        const result = JSON.parse(previewCli([...input, "--json"], status, options));
        assert.equal(result.projectGenerationEnabled, false);
        assert.deepEqual(snapshot(cwd), baseline);
      }
    } finally {
      if (path.dirname(fs.realpathSync(cwd)) === root && path.basename(cwd).startsWith("aisf-preview-")) {
        fs.rmSync(cwd, { recursive: true, force: true });
      }
    }
  })
];

module.exports = { cli, rendering, all: [...units, rendering, ...cli] };
