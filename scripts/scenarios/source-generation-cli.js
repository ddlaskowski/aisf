const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { check, previewCli } = require("./check");
const { cliSafety } = require("./source-generation-safety");

const command = "project-source-preview";
const base = [command, "--name", "worklog", "--template", "node-cli"];
const csv = [...base, "--feature", "csv-export", "--file", "src/export/csv.js"];
const json = (args, status = 0) => JSON.parse(previewCli([...args, "--json"], status));

function expectError(args, code) {
  const result = json(args, 2);
  assert.equal(result.ok, false);
  assert.equal(result.sourcePreviewEligible, false);
  assert.equal(result.source, undefined);
  assert.equal(result.reviewId, undefined);
  assert.equal(result.contentId, undefined);
  assert.equal(result.restrictions.fileWriteAllowed, false);
  assert.ok(result.error.issues.some(row => row.code === code), JSON.stringify(result.error));
}

const rendering = check("source-generation-rendering-and-errors", () => {
  const { runProjectSourcePreviewCommand, formatProjectSourcePreview } = require("../../dist/cli/projectSourcePreviewCommand.js");
  const { validateCsvModule } = require("../../dist/generation/generators/nodeCliCsvExporter.js");
  const failure = validateCsvModule("");
  for (const structured of [false, true]) {
    const rendered = formatProjectSourcePreview(failure, structured);
    assert.equal(rendered.exitCode, 1);
    assert.match(rendered.output, /invalid-generated-source/);
    assert.doesNotMatch(rendered.output, /BEGIN JAVASCRIPT/);
    if (structured) assert.deepEqual(JSON.parse(rendered.output), failure);
  }
  for (const flag of ["--apply", "--execute", "--run", "--install", "--approve", "--write", "--output-file",
    "--eval", "--input-file", "--patch", "--yes", "--delete", "--export", "--source",
    "--run-pinned-csv", "--run-pinned-worklog", "--module", "--image", "--probe-isolation", "--digest", "--review-id", "--generator-version"]) {
    for (const value of [flag, flag + "=ignored"]) {
      const result = runProjectSourcePreviewCommand([...csv.slice(1), value, "--json"]);
      assert.equal(result.exitCode, 2);
      const rejected = JSON.parse(result.output);
      assert.equal(rejected.error.issues[0].code, "unknown-option");
      assert.equal(rejected.source, undefined);
    }
  }
  assert.equal(runProjectSourcePreviewCommand([...csv.slice(1), "--json=bad"]).exitCode, 2);
  assert.equal(runProjectSourcePreviewCommand(["--help", "--apply"]).exitCode, 2);
});

const cli = [
  check("project-source-preview-help", () => {
    const help = previewCli([command, "--help"]).trimEnd();
    for (const phrase of ["src/export/csv.js", "src/export/records.js", "src/export/json.js", "csv-export", "json-export", "node-cli", "JavaScript", "stdout only", "never executed",
      "pending", "--json", "--language", "--testing", "--file"]) assert.ok(help.includes(phrase), phrase);
    assert.equal(json([command, "-h"]).help, help);
  }),
  check("project-source-preview-csv-text-and-json", () => {
    const preview = json(csv);
    const origin = json(["project-proposal", ...csv.slice(1)]);
    assert.equal(preview.proposalId, origin.proposalId);
    assert.equal(preview.review.status, "pending-preview");
    const text = previewCli(csv);
    for (const item of [preview.target, preview.project.name, preview.language, preview.generatorVersion, preview.proposalId,
      preview.contentId, preview.reviewId, preview.sourceByteCount + " UTF-8 bytes", preview.sourceLineCount + " lines",
      "pending-preview", "no execution or file writes", "Assumptions", "csv-export", "spreadsheet", "check-csv-export"]) {
      assert.ok(text.includes(item), item);
    }
    const parts = text.split("--- BEGIN JAVASCRIPT src/export/csv.js ---\n");
    assert.equal(parts.length, 2);
    assert.equal(parts[1], preview.source + "--- END JAVASCRIPT ---\n");
  }),
  check("project-source-preview-equivalent-inputs", () => {
    const args = [...csv, "--feature", "json-export", "--json"];
    const first = previewCli(args);
    assert.equal(previewCli(args), first);
    assert.equal(previewCli([...base, "--feature=JSON-EXPORT", "--file=src/export/csv.js", "--feature=CSV-EXPORT",
      "--feature", "csv-export", "--json"]), first);
    assert.deepEqual(JSON.parse(first).requirements.map(row => row.id), ["csv-export"]);
  }),
  check("project-source-preview-locale-and-timezone", () => {
    const initial = previewCli([...csv, "--json"]);
    for (const [locale, timezone] of [["tr_TR.UTF-8", "Europe/Istanbul"], ["sv_SE.UTF-8", "America/Los_Angeles"]]) {
      const env = { ...process.env, TZ: timezone, LANG: locale, LC_ALL: locale, SOFTWARE_FACTORY_YES: "1" };
      delete env.OPENAI_API_KEY;
      const result = spawnSync(process.execPath, [path.resolve(__dirname, "../../dist/cli.js"), "governance", ...csv, "--json"],
        { shell: false, encoding: "utf8", env });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, "");
      assert.equal(result.stdout, initial);
    }
  }),
  check("project-source-preview-invalid-selection", () => {
    for (const [args, code] of [
      [base, "missing-file"], [[...base, "--file", "src/export/csv.js"], "unknown-planned-file"],
      [[...base, "--file", "../package.json"], "invalid-path"], [[...base, "--file", "src/export/CSV.js"], "unknown-planned-file"],
      [[...csv, "--file", "src/cli.js"], "conflicting-option"], [[...csv, "--feature", "gallery"], "incompatible-feature"],
      [[...csv, "--feature", "not-a-feature"], "unsupported-feature"]
    ]) expectError(args, code);
    assert.match(previewCli([...base, "--file", "src/export/csv.js"], 2), /unknown-planned-file/);
  }),
  check("project-source-preview-unsupported-targets", () => {
    for (const [args, code] of [
      [[...base, "--feature", "csv-export", "--language", "typescript", "--file", "src/export/csv.ts"], "unsupported-implementation-language"],
      [[...base, "--feature", "json-export", "--language", "typescript", "--file", "src/export/json.ts"], "unsupported-implementation-language"],
      [[...base, "--feature", "csv-export", "--language", "typescript", "--file", "src/export/records.ts"], "unsupported-implementation-language"],
      [[...base, "--feature", "json-export", "--file", "src/cli.js"], "unsupported-generator-target"],
      [[...base, "--feature", "csv-export", "--file", "test/csv-export.test.js"], "unsupported-generator-target"],
      [[command, "--name", "portfolio", "--template", "static-site", "--feature", "gallery", "--file", "gallery.html"], "unsupported-generator-target"]
    ]) {
      assert.equal(json(["project-proposal", ...args.slice(1)]).ok, true);
      expectError(args, code);
    }
  }),
  cliSafety
];

module.exports = { cli, rendering };
