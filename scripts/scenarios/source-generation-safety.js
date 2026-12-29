const assert = require("node:assert/strict");
const { check, previewCli } = require("./check");
const { snapshot, isolated, nodeArgs, verifyApiChild, denyEffects } = require("./preview-safety");

const directSafety = check("source-generation-in-process-no-effects", () => isolated(cwd => verifyApiChild(__filename, cwd)));

// The child invokes the product API in process with all reads disabled after
// loading. Syntax validation belongs to a separate, unrestricted test harness.
if (require.main === module) {
  const { createProjectPlan } = require("../../dist/planning/projectPlan.js");
  const { createProjectChangeProposal } = require("../../dist/planning/projectChangeProposal.js");
  const { createSourceGenerationInput } = require("../../dist/generation/sourceGenerationInput.js");
  const { createGeneratedSourcePreview } = require("../../dist/generation/sourceGenerationReview.js");
  denyEffects();
  const intent = { name: "worklog", template: "node-cli", features: ["csv-export", "json-export", "local-storage"] };
  const plan = createProjectPlan(intent);
  const proposal = createProjectChangeProposal(plan, "src/export/csv.js");
  const derived = createSourceGenerationInput(proposal);
  assert.equal(derived.ok, true);
  const preview = createGeneratedSourcePreview(derived.input);
  assert.equal(preview.ok, true);
  assert.equal(preview.review.status, "pending-preview");
  assert.equal(preview.compatibility.filesystemStateVerified, false);
  assert.doesNotMatch(JSON.stringify(preview), /sentinel-must-never-be-read/);
  const invalid = structuredClone(derived.input);
  invalid.restrictions.fileWriteAllowed = true;
  assert.equal(createGeneratedSourcePreview(invalid).ok, false);
  for (const target of ["src/export/json.js", "src/export/records.js"]) {
    const origin = createProjectChangeProposal(plan, target);
    const value = createGeneratedSourcePreview(createSourceGenerationInput(origin).input);
    assert.equal(value.ok, true);
    assert.equal(value.target, target);
    assert.equal(value.review.behaviorVerified, false);
    assert.equal(value.restrictions.generatedSourceExecutionAllowed, false);
    assert.doesNotMatch(JSON.stringify(value), /sentinel-must-never-be-read/);
  }
  for (const target of ["src/cli.js", "src/index.js", "../package.json", "C:\\Temp\\any.js"]) {
    assert.equal(createSourceGenerationInput(createProjectChangeProposal(plan, target)).ok, false);
  }
  for (const file of Object.keys(require.cache)) {
    assert.doesNotMatch(file, /[\\/]dist[\\/](repair|fixers|orchestrator|ai|agents|tools|patchEngine)[\\/]/);
  }
}

const cliSafety = check("project-source-preview-isolated-safety", () => isolated(cwd => {
  const base = ["project-source-preview", "--name", "worklog", "--template", "node-cli", "--feature", "csv-export"];
  const valid = [...base, "--file", "src/export/csv.js"];
  const before = snapshot(cwd);
  for (const [args, status] of [
    [valid, 0],
    [[...base, "--file", "src/export/records.js"], 0],
    [[...base, "--feature", "json-export", "--file", "src/export/json.js"], 0],
    [[...base, "--file", "../package.json"], 2],
    [[...base, "--file", "package.json"], 2],
    [[...valid, "--input-file", "package.json"], 2],
    [[...valid, "--output-file", "src/export/csv.js"], 2],
    [[...valid, "--execute"], 2]
  ]) {
    const output = previewCli([...args, "--json"], status, { cwd, nodeArgs });
    assert.doesNotMatch(output, /sentinel-must-never-be-read/);
    const result = JSON.parse(output);
    assert.equal(result.ok, status === 0);
    assert.equal(result.restrictions.fileWriteAllowed, false);
    assert.equal(result.restrictions.executionAllowed, false);
    if (result.ok) {
      assert.equal(result.review.status, "pending-preview");
      assert.equal(result.compatibility.filesystemState, "unknown");
    } else assert.equal(result.source, undefined);
    assert.deepEqual(snapshot(cwd), before);
  }
}));

module.exports = { cliSafety, directSafety };
