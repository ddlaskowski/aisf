const assert = require("node:assert/strict");
const { check, previewCli } = require("./check");
const { cliSafety } = require("./project-proposal-safety");
const createProjectPlan = input => require("../../dist/planning/projectPlan.js").createProjectPlan(input);
const createProjectChangeProposal = (plan, file) =>
  require("../../dist/planning/projectChangeProposal.js").createProjectChangeProposal(plan, file);

const base = ["project-proposal", "--name", "worklog", "--template", "node-cli"];
const site = ["project-proposal", "--name", "portfolio", "--template", "static-site"];
const csv = [...base, "--feature", "csv-export", "--file", "src/export/csv.js"];
const json = (args, status = 0) => JSON.parse(previewCli([...args, "--json"], status));

const rendering = check("proposal-rendering-and-exit-contract", () => {
  const { formatProjectProposalResult, runProjectProposalCommand } = require("../../dist/cli/projectProposalCommand.js");
  const human = runProjectProposalCommand(csv.slice(1));
  const result = runProjectProposalCommand([...csv.slice(1), "--json"]);
  assert.equal(human.exitCode, 0);
  assert.equal(result.exitCode, 0);
  const proposal = JSON.parse(result.output);
  for (const value of [proposal.project.name, proposal.target.plannedPath, proposal.proposalId, proposal.target.purpose,
    proposal.compatibility.proposedOperation, "csv-export", "src/export/records.js", "check-csv-export", "risk-csv-export",
    "recover-csv-export", "review-ready", "pending-preview", "Safe Patch unsupported", "no execution or file writes",
    "No target workspace was inspected"]) assert.ok(human.output.includes(value), value);
  const plan = createProjectPlan({ name: "worklog", template: "node-cli" });
  plan.approvalPlan.gates[0].requiresHumanApproval = false;
  const inconsistent = createProjectChangeProposal(plan, "src/index.js");
  for (const structured of [false, true]) {
    const rendered = formatProjectProposalResult(inconsistent, structured);
    assert.equal(rendered.exitCode, 1);
    assert.match(rendered.output, /approval-conflict/);
    if (structured) assert.deepEqual(JSON.parse(rendered.output), inconsistent);
  }
  for (const option of ["--run", "--yes", "--patch", "--approve", "--delete", "--apply", "--execute", "--file=README.md"]) {
    const result = runProjectProposalCommand([...csv.slice(1), option, "--json"]);
    assert.equal(result.exitCode, 2);
    assert.equal(JSON.parse(result.output).ok, false);
  }
});

const cli = [
  check("project-proposal-help", () => {
    const help = previewCli(["project-proposal", "--help"]).trimEnd();
    for (const phrase of ["read-only", "preview-only", "single-file proposal", "source code generation", "patch execution",
      "file creation", "approval execution", "project generation", "--file", "--language", "--testing", "--feature", "--json"]) {
      assert.ok(help.includes(phrase), phrase);
    }
    assert.equal(json(["project-proposal", "-h"]).help, help);
  }),
  check("project-proposal-csv-text-and-json", () => {
    const result = json(csv);
    const plan = createProjectPlan({ name: "worklog", template: "node-cli", features: ["csv-export"] });
    assert.deepEqual(result, createProjectChangeProposal(plan, "src/export/csv.js"));
    const text = previewCli(csv);
    assert.ok(text.includes(result.proposalId));
    assert.match(text, /Safe Patch unsupported/);
    assert.match(text, /risk-csv-export/);
  }),
  check("project-proposal-equivalent-features", () => {
    const file = "src/export/records.js";
    const args = [...base, "--feature", "csv-export", "--feature", "json-export", "--file", file, "--json"];
    const first = previewCli(args);
    assert.equal(previewCli(args), first);
    assert.equal(previewCli([...base, "--feature=JSON-EXPORT", "--file=" + file, "--feature=csv-export", "--json"]), first);
    assert.equal(previewCli([...args, "--feature", "csv-export"]), first);
    const result = JSON.parse(first);
    assert.deepEqual(result.target.relatedFeatures, ["csv-export", "json-export"]);
    assert.deepEqual(result.review.gates[1].requiredFor, [file]);
  }),
  check("project-proposal-website-and-typescript", () => {
    const gallery = json([...site, "--feature", "gallery", "--file", "gallery.html"]);
    assert.equal(gallery.target.plannedPath, "gallery.html");
    assert.equal(gallery.project.language, "html");
    assert.match(gallery.validationExpectations[0].expectedSignal, /images/);
    const typed = json([...base, "--language", "typescript", "--testing", "extended", "--feature", "json-export", "--file", "src/export/json.ts"]);
    assert.equal(typed.target.fileType, "typescript");
    assert.ok(typed.validationExpectations.some(row => row.checkId === "check-extended"));
    assert.deepEqual(typed.requirements.map(row => row.id), ["json-export"]);
  }),
  check("project-proposal-invalid-selection", () => {
    for (const [args, code] of [
      [base, "missing-file"], [[...base, "--file", "src/export/csv.js"], "unknown-planned-file"],
      [[...base, "--file", "src/INDEX.js"], "unknown-planned-file"], [[...base, "--file=../x"], "invalid-path"],
      [[...csv, "--file", "README.md"], "conflicting-option"], [[...base, "--file="], "missing-value"],
      [[...base, "--feature=gallery", "--file=gallery.html"], "incompatible-feature"],
      [[...base, "--file", "src/index.js", "README.md"], "unknown-option"]
    ]) {
      const result = json(args, 2);
      assert.equal(result.ok, false);
      assert.equal(result.reviewStatus, "blocked");
      assert.equal(result.restrictions.automaticApprovalAllowed, false);
      assert.equal(result.restrictions.fileWriteAllowed, false);
      assert.ok(result.error.issues.some(row => row.code === code));
      assert.equal(result.target, undefined);
      assert.equal(result.proposalId, undefined);
    }
    assert.match(previewCli([...base, "--file", "src/export/csv.js"], 2), /unknown-planned-file/);
    assert.equal(json(["project-plan", ...csv.slice(1)], 2).error.code, "INVALID_PROJECT_INTENT");
  }),
  cliSafety
];

module.exports = { cli, rendering };
