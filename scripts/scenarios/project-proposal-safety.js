const assert = require("node:assert/strict");
const { check, previewCli } = require("./check");
const { snapshot, isolated, nodeArgs, verifyApiChild, denyEffects } = require("./preview-safety");

const directSafety = check("proposal-in-process-no-effects", () => isolated(cwd => verifyApiChild(__filename, cwd)));

// In this isolated process only, load the API and then forbid even filesystem
// probes. The guard records attempts independently of returned metadata.
if (require.main === module) {
  const { createProjectPlan } = require("../../dist/planning/projectPlan.js");
  const { createProjectChangeProposal } = require("../../dist/planning/projectChangeProposal.js");
  const { historicalTemplates: projectTemplates } = require("./historical-projects");
  denyEffects();
  for (const [template, { features, languages }] of Object.entries(projectTemplates)) {
    for (const language of languages) {
      const plan = createProjectPlan({ name: "worklog", template, features, language, testing: "extended" });
      assert.equal(plan.ok, true);
      for (const file of plan.filePlan.entries) {
        const result = createProjectChangeProposal(plan, file.plannedPath);
        assert.equal(result.ok, true);
        assert.equal(result.compatibility.filesystemStateVerified, false);
        assert.doesNotMatch(JSON.stringify(result), /sentinel-must-never-be-read/);
      }
      for (const selection of ["../package.json", "unplanned.txt", "C:\\Temp\\x.js", ["a", "b"], undefined]) {
        assert.equal(createProjectChangeProposal(plan, selection).ok, false);
      }
      plan.restrictions.fileWriteAllowed = true;
      assert.equal(createProjectChangeProposal(plan, "README.md").ok, false);
    }
  }
}

const cliSafety = check("project-proposal-isolated-cli-safety", () => isolated(cwd => {
  const cli = ["project-proposal", "--name", "worklog", "--template", "node-cli"];
  const site = ["project-proposal", "--name", "portfolio", "--template", "static-site"];
  const sentinel = ["--feature", "csv-export", "--file", "src/export/csv.js"];
  const before = snapshot(cwd);
  for (const [args, status] of [
    [[...cli, ...sentinel], 0],
    [[...site, "--feature", "contact-form", "--file", "contact.html"], 0],
    [[...cli, "--file", "src/export/csv.js"], 2],
    [[...cli, "--file", "../package.json"], 2],
    [[...cli, ...sentinel, "--execute"], 2],
    [[...cli, ...sentinel, "--output", "result.json"], 2],
    [[...cli, ...sentinel, "--input-file", "package.json"], 2]
  ]) {
    const output = previewCli([...args, "--json"], status, { cwd, nodeArgs });
    assert.doesNotMatch(output, /sentinel-must-never-be-read/);
    const result = JSON.parse(output);
    assert.equal(result.ok, status === 0);
    if (result.ok) assert.equal(result.compatibility.filesystemState, "unknown");
    assert.deepEqual(snapshot(cwd), before);
  }
}));

module.exports = { directSafety, cliSafety };
