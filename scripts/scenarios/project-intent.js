const assert = require("node:assert/strict");
const { check } = require("./check");

const normalize = input => require("../../dist/planning/projectIntent.js").normalizeProjectIntent(input);
const files = () => require("../../dist/planning/projectFiles.js");

function previews(input) {
  const result = normalize(input);
  assert.ok(result.ok, JSON.stringify(result.issues));
  const blueprint = require("../../dist/planning/projectBlueprint.js").createProjectBlueprintFromIntent(result.intent);
  const filePlan = files().createFilePlanFromBlueprint(blueprint);
  const dependencyPlan = require("../../dist/planning/projectDependencies.js").createDependencyPlanFromBlueprint(blueprint);
  assert.deepEqual(filePlan.issues, []);
  return { blueprint, filePlan, dependencyPlan };
}

const node = { name: "worklog", template: "node-cli" };
const site = { name: "portfolio", template: "static-site" };

module.exports = [
  check("intent-normalization", () => {
    const input = Object.freeze({ name: " Worklog_2 ", template: "NODE-CLI", features: Object.freeze(["JSON-EXPORT", "csv-export", " CSV-Export "]) });
    const output = normalize(input);
    assert.deepEqual(output.intent, { name: "Worklog_2", template: "node-cli", features: ["csv-export", "json-export"], language: "javascript", testing: "standard" });
    assert.deepEqual(output.issues.map(i => i.code), ["duplicate-feature"]);
    assert.deepEqual(previews(input), previews({ ...input, features: ["csv-export", "json-export"] }));
    assert.equal(normalize(site).intent.language, "html");
    assert.equal(normalize({ ...node, language: "TypeScript", testing: "Extended" }).intent.testing, "extended");
  }),
  check("intent-rejects-invalid-input", () => {
    for (const [invalid, code] of [
      [null, "invalid-input"], [[], "invalid-input"], [{}, "missing-input"], [{ name: "worklog" }, "missing-input"],
      [{ ...node, name: "" }, "missing-input"], [{ ...node, template: "other" }, "unsupported-template"],
      [{ ...node, features: "csv-export" }, "invalid-features"], [{ ...node, features: [null] }, "unsupported-feature"],
      [{ ...node, features: ["shell"] }, "unsupported-feature"], [{ ...node, features: ["gallery"] }, "incompatible-feature"],
      [{ ...site, features: ["csv-export"] }, "incompatible-feature"], [{ ...site, language: "javascript" }, "unsupported-language"],
      [{ ...node, testing: "npm test" }, "unsupported-testing"], [{ ...node, command: "run" }, "unknown-option"],
      [{ ...node, target: "/tmp/example" }, "unknown-option"], [{ ...node, template: "constructor" }, "unsupported-template"]
    ]) {
      const result = normalize(invalid);
      assert.equal(result.ok, false);
      assert.ok(result.issues.some(issue => issue.code === code), JSON.stringify(result));
      assert.equal(result.intent, undefined);
      assert.deepEqual(normalize(invalid), result);
    }
    for (const name of ["..", "../outside", "./here", "..\\escape", "C:\\Temp", "/root", "//server/path", "\\\\server", "CON", "com1",
      "a:b", "a;echo", "a b", "a\nb", "a\u0000b", "$env:HOME", "a".repeat(65), "-name", 12]) {
      assert.equal(normalize({ ...node, name }).ok, false, String(name));
    }
  }),
  check("blueprint-feature-sensitivity", () => {
    for (const [base, features] of [[node, ["csv-export", "json-export", "local-storage"]], [site, ["contact-form", "gallery", "multilingual"]]]) {
      const plain = previews(base);
      for (const feature of features) {
        const rich = previews({ ...base, features: [feature] });
        assert.notDeepEqual(plain.blueprint.sections, rich.blueprint.sections);
        assert.ok(rich.blueprint.requirements.some(row => row.id === feature && row.functional && row.technical && row.acceptance));
        assert.ok(rich.filePlan.entries.some(row => row.relatedFeatures.includes(feature) && row.fileRole === "source"));
        assert.ok(rich.filePlan.entries.some(row => row.relatedFeatures.includes(feature) && row.fileRole === "test"));
        assert.ok(rich.dependencyPlan.entries.some(row => row.relatedFeatures.includes(feature)));
        assert.ok(!plain.filePlan.entries.some(row => row.relatedFeatures.includes(feature)));
        for (const entry of rich.filePlan.entries) {
          assert.equal(entry.mutationPolicy, "no-write");
          assert.ok(entry.purpose && entry.riskLevel && entry.requiresApproval);
          assert.ok(rich.blueprint.requirements.some(row => row.id === entry.requirementId));
        }
      }
    }
  }),
  check("file-plan-invalid-paths-and-roles", () => {
    const { validatePlannedFiles } = files();
    const entry = previews(node).filePlan.entries.find(e => e.fileRole === "source");
    for (const plannedPath of ["", "C:/app.js", "C:\\app.js", "/x.js", "//server/share.js", "../x.js", "a/../x.js",
      "a\\b.js", "a//b.js", "a/./b.js", "con.js", "assets/NUL/x.js", "invalid?.js", "a.js:alt", "%2e%2e/x.js"]) {
      assert.ok(validatePlannedFiles([{ ...entry, plannedPath }]).some(issue => issue.code === "invalid-path"), plannedPath);
    }
    const conflicts = validatePlannedFiles([entry, { ...entry, fileRole: "config", plannedPath: entry.plannedPath.toUpperCase() }]);
    assert.ok(conflicts.some(issue => issue.code === "duplicate-path"));
    assert.ok(conflicts.some(issue => issue.code === "conflicting-role"));
    assert.equal(validatePlannedFiles([{ ...entry, fileType: "binary" }])[0].code, "unsupported-type");
    assert.equal(validatePlannedFiles([{ ...entry, plannedPath: "src/js" }])[0].code, "unsupported-type");
    assert.equal(validatePlannedFiles([{ ...entry, dependsOn: ["absent.js"] }])[0].code, "invalid-dependency");
  }),
  check("dependency-plan-deduplication", () => {
    const { dependencyPlan, filePlan } = previews({ ...node, features: ["csv-export", "json-export", "local-storage"] });
    assert.equal(filePlan.entries.filter(row => row.plannedPath.includes("export/records")).length, 1);
    assert.deepEqual(filePlan.entries.find(row => row.plannedPath === "src/export/records.js").relatedFeatures, ["csv-export", "json-export"]);
    const entries = dependencyPlan.entries;
    assert.equal(new Set(entries.map(row => row.packageName)).size, entries.length);
    assert.deepEqual(entries.find(row => row.packageName === "node:stream").requiredBy, ["csv-export", "json-export"]);
    assert.deepEqual(entries.find(row => row.packageName === "JSON").requiredBy, ["json-export", "local-storage"]);
    assert.ok(entries.every(row => row.kind === "platform" && row.installationPolicy === "no-install" && row.requiresApproval));
    const ts = previews({ ...node, language: "typescript" });
    assert.ok(ts.filePlan.entries.some(row => row.plannedPath === "src/index.ts"));
    assert.deepEqual(ts.dependencyPlan.entries.filter(row => row.kind === "package").map(row => row.packageName), ["@types/node", "typescript"]);
  })
];
