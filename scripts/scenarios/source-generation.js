const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { check } = require("./check");
const { directSafety } = require("./source-generation-safety");
const { cli, rendering } = require("./source-generation-cli");

const csv = { name: "worklog", template: "node-cli", features: ["csv-export"] };
const file = "src/export/csv.js";
const hash = text => "sha256:" + createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
// Resolve the compiled API only when running the selected checks.
const plan = args => require("../../dist/planning/projectPlan.js").createProjectPlan(args);
const proposals = () => require("../../dist/planning/projectChangeProposal.js");
const inputApi = () => require("../../dist/generation/sourceGenerationInput.js");
const reviews = () => require("../../dist/generation/sourceGenerationReview.js");
const derive = proposal => inputApi().createSourceGenerationInput(proposal);
const generate = input => reviews().createGeneratedSourcePreview(input);

function proposal(intent = csv, target = file) {
  const value = proposals().createProjectChangeProposal(plan(intent), target);
  assert.equal(value.ok, true, JSON.stringify(value.error));
  return value;
}

function preview(intent = csv) {
  const origin = proposal(intent);
  const result = derive(origin);
  assert.equal(result.ok, true, JSON.stringify(result.error));
  const value = generate(result.input);
  assert.equal(value.ok, true, JSON.stringify(value.error));
  assert.equal(value.proposalId, origin.proposalId);
  return value;
}

function rejected(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.sourcePreviewEligible, false);
  assert.equal(result.reviewStatus, "blocked");
  assert.ok(result.error.issues.length);
  if (code) assert.equal(result.error.issues[0].code, code);
  for (const key of ["source", "contentId", "reviewId", "input"]) assert.equal(result[key], undefined);
}

// Independent reference encoding for schema 1's unordered review collections.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
}

const units = [
  check("source-generation-csv-contract", () => {
    const p = proposal();
    const result = preview();
    assert.equal(result.sourcePreviewEligible, true);
    assert.ok(result.readonly && result.previewOnly && result.stdoutOnly);
    assert.equal(result.target, file);
    assert.equal(result.fileRole, "source");
    assert.equal(result.language, "javascript");
    assert.equal(result.generatorId, "node-cli-csv-exporter");
    assert.equal(result.generatorVersion, "1.0.1");
    assert.equal(result.contentSchemaVersion, 1);
    assert.equal(result.responsibility, p.target.purpose);
    for (const key of ["project", "requirements", "relatedFiles", "validationExpectations", "dependencies", "risks", "compatibility"]) {
      assert.deepEqual(result[key], p[key]);
    }
    assert.equal(result.compatibility.proposedOperation, "create-file");
    assert.equal(result.compatibility.safePatchCompatibility, "unsupported");
    assert.equal(result.compatibility.creationPolicy, "forbidden");
    assert.equal(result.proposalApprovalStatus, "pending-preview");
    assert.equal(result.review.status, "pending-preview");
    assert.ok(result.review.humanReviewRequired && result.review.rejectionCriteria.length);
    assert.equal(result.review.behaviorVerified, false);
    assert.match(result.review.limitations.join(" "), /spreadsheet/);
    assert.equal(p.restrictions.sourceGenerationAllowed, false);
    assert.notEqual(result.source.length, 0);
  }),
  check("source-generation-immutable-input", () => {
    const p = proposal(), before = structuredClone(p);
    const { input } = derive(p);
    assert.deepEqual(p, before);
    assert.ok(!Object.isFrozen(p) && !Object.isFrozen(p.requirements[0]));
    assert.ok(Object.isFrozen(input) && Object.isFrozen(input.requirements[0]) && Object.isFrozen(input.project.features));
    p.requirements[0].technical = "A later caller change";
    assert.deepEqual(input.requirements, before.requirements);
    const parsed = JSON.parse(JSON.stringify(input));
    assert.deepEqual(inputApi().validateSourceGenerationInput(parsed).input, input);
    const generated = generate(parsed);
    assert.deepEqual(generated, preview());
    assert.ok(Object.isFrozen(generated) && Object.isFrozen(generated.review.assumptions));
    for (const field of Object.keys(input)) {
      const bad = structuredClone(input);
      delete bad[field];
      rejected(generate(bad), "invalid-generation-input");
    }
    for (const key of ["target", "generatorId", "generatorVersion", "proposalId", "responsibility"]) {
      rejected(generate({ ...input, [key]: "different" }), "invalid-generation-input");
    }
    rejected(generate({ ...input, source: "caller text" }), "invalid-generation-input");
  }),
  check("source-generation-proposal-integrity", () => {
    const good = proposal();
    rejected(derive(null), "incomplete-proposal");
    rejected(derive({ ...good, review: undefined }), "incomplete-proposal");
    rejected(derive({ ...good, requirements: [] }), "missing-requirement");
    rejected(derive({ ...good, proposalId: hash("wrong") }), "invalid-proposal-id");
    for (const alter of [
      p => { p.project.name = "renamed"; }, p => { p.project.features = []; },
      p => { p.project.language = "typescript"; }, p => { p.target.plannedPath = "src/cli.js"; },
      p => { p.target.fileRole = "test"; }, p => { p.target.purpose = "Replace the implementation"; },
      p => { p.requirements[0].technical = "Use an arbitrary expression"; },
      p => { p.requirements[0].id = "json-export"; }, p => { p.validationExpectations = []; },
      p => { p.dependencies = []; }, p => { p.risks = []; }, p => { p.relatedFiles = []; },
      p => { p.reviewStatus = "blocked"; }, p => { p.review.approvalStatus = "approved"; },
      p => { p.review.gates[0].decisionStatus = "approved"; }, p => { p.review.humanReviewRequired = false; },
      p => { p.compatibility.safePatchCompatibility = "supported"; }, p => { p.compatibility.creationPolicy = "allowed"; },
      p => { p.restrictions.executionAllowed = true; }, p => { p.restrictions.networkAccessAllowed = true; }
    ]) {
      const p = structuredClone(good);
      alter(p);
      rejected(derive(p));
      p.proposalId = proposals().projectChangeProposalId(p);
      rejected(derive(p));
    }
    assert.equal(derive(good).ok, true);
  }),
  check("source-generation-restricted-capabilities", () => {
    const p = proposal(), { input } = derive(p);
    const value = generate(input);
    for (const flag of ["executionAllowed", "commandExecutionAllowed", "fileCreationAllowed", "fileWriteAllowed",
      "approvalExecutionAllowed", "automaticApprovalAllowed", "approvalPersistenceAllowed", "runtimeActivationAllowed",
      "runtimePersistenceAllowed", "networkAccessAllowed", "aiProviderCallsAllowed", "patchApplicationAllowed",
      "generatedSourceExecutionAllowed", "dependencyInstallationAllowed", "packageMutationAllowed"]) {
      assert.equal(value.restrictions[flag], false, flag);
    }
    for (const [key, setting] of Object.entries(input.restrictions)) {
      const bad = structuredClone(input);
      bad.restrictions[key] = !setting;
      rejected(generate(bad), "invalid-generation-input");
    }
    for (const key of Object.keys(p.restrictions)) {
      const bad = structuredClone(p);
      bad.restrictions[key] = !bad.restrictions[key];
      rejected(derive(bad), "inconsistent-proposal");
    }
  }),
  check("source-generation-normalization-and-projects", () => {
    const initial = preview();
    assert.deepEqual(preview(), initial);
    assert.deepEqual(preview({ ...csv, name: " worklog ", template: "NODE-CLI", features: ["CSV-EXPORT", "csv-export"] }), initial);
    for (const next of [preview({ ...csv, name: "other_42" }), preview({ ...csv, testing: "extended" })]) {
      assert.equal(next.source, initial.source);
      assert.equal(next.contentId, initial.contentId);
      assert.notEqual(next.reviewId, initial.reviewId);
      assert.notEqual(next.proposalId, initial.proposalId);
    }
  }),
  check("source-generation-shared-records", () => {
    const shared = preview({ ...csv, features: ["json-export", "csv-export"] });
    assert.deepEqual(shared, preview({ ...csv, features: ["csv-export", "json-export", "csv-export"] }));
    assert.deepEqual(shared.requirements.map(row => row.id), ["csv-export"]);
    assert.deepEqual(shared.dependencies.map(row => row.requiredBy), [["csv-export", "json-export"]]);
    assert.deepEqual(shared.relatedFiles.filter(row => row.relationship === "depends-on").map(row => row.plannedPath),
      ["src/export/records.js"]);
    assert.equal(shared.source, preview().source);
    assert.doesNotMatch(shared.source, /worklog|json-export|JSON\.|records\.js/);
  }),
  check("source-generation-identity-and-json", () => {
    const original = preview();
    const { ok, source, sourceByteCount, sourceLineCount, reviewId, ...context } = JSON.parse(JSON.stringify(original));
    assert.ok(ok);
    assert.equal(source, original.source);
    assert.equal(hash(source), context.contentId);
    assert.equal(Buffer.byteLength(source, "utf8"), sourceByteCount);
    assert.equal(source.match(/\n/g).length, sourceLineCount);
    assert.equal(hash("aisf/generated-source-review/v1\n" + canonical(context)), reviewId);
    const { reviewIdentity } = require("../../dist/planning/reviewIdentity.js");
    for (const key of ["proposalId", "contentId", "generatorId", "generatorVersion", "target", "contentSchemaVersion"]) {
      assert.notEqual(reviewIdentity("aisf/generated-source-review/v1", { ...context, [key]: "changed" }), reviewId);
    }
    context.restrictions.fileWriteAllowed = true;
    assert.notEqual(reviewIdentity("aisf/generated-source-review/v1", context), reviewId);
    const { generatedSourceContentId } = reviews();
    assert.notEqual(generatedSourceContentId(source.trimEnd()), original.contentId);
    assert.notEqual(generatedSourceContentId(source.replaceAll("\n", "\r\n")), original.contentId);
    assert.equal(generatedSourceContentId(JSON.parse(JSON.stringify({ title: "Another format", source })).source), original.contentId);
  }),
  check("source-generation-reviewed-source", () => {
    const { source } = preview();
    // Owner-specified 1.0.1 bytes, independently reconstructed before implementation.
    assert.equal(hash(source), "sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9");
    assert.ok(source.endsWith("}\n") && !source.includes("\r"));
    assert.deepEqual(source.match(/^import .*$/gm), ['import { Buffer } from "node:buffer";', 'import { Readable } from "node:stream";']);
    assert.deepEqual(source.match(/^export .*$/gm), ["export function createCsvStream(columns, records) {"]);
    for (const fragment of [
      "new Set(keys).size !== keys.length", "value === null || value === undefined", "Number.isFinite(value)",
      `text.replaceAll('"', '""')`, 'Buffer.from(cells.map(quoteCell).join(",") + "\\r\\n", "utf8")',
      "Object.getOwnPropertyDescriptor(record, key)", "const header = encodeRow(keys);", "yield header;",
      "for (const record of source) yield encodeRecord(record);", "for await (const record of source) yield encodeRecord(record);",
      "return encodeRow(keys.map(key => readCell(record, key)));",
      "Readable.from(rows(), { objectMode: false })", "throw new TypeError", "formula-like"
    ]) assert.ok(source.includes(fragment), fragment);
    assert.ok(source.indexOf("yield header;") < source.indexOf("for await"));
    assert.doesNotMatch(source, /\b(?:eval|Function|require|process|fetch|console|TODO|FIXME)\b|import\s*\(|node:(?:fs|child_process|net|http)/);
    const { validateCsvModule } = require("../../dist/generation/generators/nodeCliCsvExporter.js");
    assert.equal(validateCsvModule(source), undefined);
    for (const damaged of ["", source.slice(0, -4), source.replace("yield header;", ""), source + "export {};\n"]) {
      rejected(validateCsvModule(damaged), "invalid-generated-source");
    }
  }),
  check("source-generation-csv-iteration", () => {
    const { source, sourceByteCount, sourceLineCount, proposalId, reviewId } = preview();
    assert.equal(sourceByteCount, 3085);
    assert.equal(sourceLineCount, 81);
    assert.equal(proposalId, "sha256:b14d56cbcc65fdfb7f37b2a787c648ae6117a98100068c2d9d89a93ba4a971db");
    assert.equal(reviewId, "sha256:ad9cf5c60927118aab77edc6fbc063693a309f84220453c7ad539293e2916101");
    assert.equal(source.match(/records\[Symbol\.(?:asyncIterator|iterator)\]/g).length, 2);
    assert.equal(source.match(/for await\b/g).length, 1);
    assert.equal(source.match(/yield encodeRecord\(record\);/g).length, 2);
    assert.doesNotMatch(source, /await record\b|yield record\b|for await \(const record of records\)/);
    const { validateCsvModule } = require("../../dist/generation/generators/nodeCliCsvExporter.js");
    for (const [part, replacement] of [
      ["asyncMethod !== null && asyncMethod !== undefined", "Boolean(asyncMethod)"],
      ["useAsync ? asyncMethod : records[Symbol.iterator]", "records[Symbol.iterator] || asyncMethod"],
      ["Reflect.apply(method, records, [])", "method()"],
      ["function encodeRecord(record)", "async function encodeRecord(record)"],
      ["if (useAsync) {", "if (!useAsync) {"],
      ["for (const record of source)", "for await (const record of source)"],
      ["yield encodeRecord(record);", "yield record;"]
    ]) {
      assert.ok(source.includes(part), part);
      rejected(validateCsvModule(source.replace(part, replacement)), "invalid-generated-source");
    }
  }),
  check("source-generation-esm-syntax-stdin", () => {
    // Syntax only. No output file, evaluation, dynamic import or execution.
    const env = { ...process.env };
    delete env.OPENAI_API_KEY;
    delete env.NODE_OPTIONS;
    const result = spawnSync(process.execPath, ["--input-type=module", "--check", "-"], {
      input: preview().source, encoding: "utf8", shell: false, env
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  }),
  check("source-generation-all-planned-targets", () => {
    const { historicalTemplates: projectTemplates } = require("./historical-projects");
    const ids = new Set(), contents = new Map(), expected = new Map();
    const planned = new Map([
      [file, "sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9"],
      ["src/export/json.js", "sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811"],
      ["src/export/records.js", "sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe"]
    ]);
    let plans = 0, targets = 0, eligible = 0;
    for (const [template, { features, languages }] of Object.entries(projectTemplates)) {
      for (let mask = 0; mask < 2 ** features.length; mask++) {
        const requested = features.filter((_, i) => mask & (1 << i));
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const value = plan({ name: "matrix", template, language, testing, features: requested });
          assert.equal(value.ok, true);
          plans++;
          for (const { plannedPath } of value.filePlan.entries) {
            const p = proposals().createProjectChangeProposal(value, plannedPath);
            assert.equal(p.ok, true);
            const derived = derive(p);
            targets++;
            if (template === "node-cli" && language === "javascript" && planned.has(plannedPath)) {
              expected.set(plannedPath, (expected.get(plannedPath) || 0) + 1);
              assert.equal(derived.ok, true);
              const result = generate(derived.input);
              assert.equal(result.ok, true);
              assert.equal(result.proposalId, p.proposalId);
              ids.add(result.reviewId);
              assert.equal(result.contentId, planned.get(plannedPath));
              assert.equal(hash(result.source), result.contentId);
              assert.equal(result.target, plannedPath);
              contents.set(plannedPath, result.contentId);
              eligible++;
            } else {
              rejected(derived, language === "typescript" ? "unsupported-implementation-language" : "unsupported-generator-target");
            }
          }
        }
      }
    }
    assert.deepEqual([plans, targets], [48, 432]);
    assert.deepEqual(contents, planned);
    assert.equal(expected.get(file), 8);
    assert.equal(ids.size, eligible);
    assert.equal(eligible, [...expected.values()].reduce((sum, count) => sum + count, 0));
    console.log(`  Verified ${plans} plans and ${targets} proposals. ${eligible} eligible export previews, ${targets - eligible} rejected.`);
  }),
  directSafety
];

module.exports = { cli, rendering, all: [...units, rendering, ...cli] };
