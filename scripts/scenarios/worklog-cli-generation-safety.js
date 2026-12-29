"use strict";

const assert = require("node:assert/strict");
const { check, previewCli } = require("./check");
const { isolated, nodeArgs, verifyApiChild, denyEffects } = require("./preview-safety");

const directSafety = check("worklog-cli-generation-in-process-no-effects", () => isolated(cwd => verifyApiChild(__filename, cwd)));

if (require.main === module) {
  const { createProjectPlan } = require("../../dist/planning/projectPlan");
  const { createProjectChangeProposal } = require("../../dist/planning/projectChangeProposal");
  const { createSourceGenerationInput } = require("../../dist/generation/sourceGenerationInput");
  const { createGeneratedSourcePreview } = require("../../dist/generation/sourceGenerationReview");
  const { createWorklogCliSet } = require("../../dist/generation/exportModuleSet");
  denyEffects();
  const intent = { name: "worklog", template: "node-cli", features: ["worklog-cli", "worklog", "csv-export", "json-export"] };
  for (const testing of ["standard", "extended"]) {
    const plan = createProjectPlan({ ...intent, testing });
    const previews = [];
    for (const { plannedPath } of plan.filePlan.entries) {
      const proposal = createProjectChangeProposal(plan, plannedPath);
      assert(proposal.ok);
      const derived = createSourceGenerationInput(proposal);
      if (!derived.ok) continue;
      const preview = createGeneratedSourcePreview(derived.input);
      assert(preview.ok && !preview.review.behaviorVerified && !preview.restrictions.generatedSourceExecutionAllowed);
      assert.doesNotMatch(JSON.stringify(preview), /sentinel-must-never-be-read/);
      previews.push(preview);
    }
    assert.equal(previews.length, 7);
    assert.equal(createWorklogCliSet(previews).ok, testing === "standard");
  }
  for (const name of Object.keys(require.cache)) {
    assert.doesNotMatch(name, /[\\/]scripts[\\/]verification[\\/]|[\\/]dist[\\/](repair|orchestrator|ai|tools|patchEngine)[\\/]/);
  }
}

const cliSafety = check("project-source-preview-worklog-cli-isolated-safety", () => isolated(cwd => {
  const base = ["project-source-preview", "--name", "worklog", "--template", "node-cli", "--feature", "worklog-cli", "--feature", "worklog",
    "--feature", "json-export", "--feature", "csv-export", "--json"];
  for (const file of ["src/cli.js", "src/index.js", "src/worklog/entry.js", "src/worklog/session.js", "src/export/records.js",
    "src/export/csv.js", "src/export/json.js"]) {
    const output = previewCli([...base, "--file", file], 0, { cwd, nodeArgs });
    assert.doesNotMatch(output, /sentinel-must-never-be-read/);
    const preview = JSON.parse(output);
    assert.equal(preview.target, file);
    assert.equal(preview.compatibility.filesystemStateVerified, false);
    assert.equal(preview.review.status, "pending-preview");
    assert.equal(preview.restrictions.fileCreationAllowed, false);
  }
}));

module.exports = { directSafety, cliSafety };
