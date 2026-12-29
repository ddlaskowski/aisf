"use strict";

const { createHash } = require("node:crypto");
const { isDeepStrictEqual: same } = require("node:util");
const { checkImports } = require("./graph");

// Test-only constants. The owner supplied the source and manifest digests.
// The other pins were derived from the verified original proposals and the
// reviewed contracts before implementation. Never learn them from a new build.
const modules = Object.freeze([
  Object.freeze({
    target: "src/export/records.js", generatorId: "node-cli-export-records", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 2217, sourceLineCount: 60,
    proposalId: "sha256:18ce93cf7f12f3675f87f317f926a9980924cb372ebc5052a7a7128486bb4ad2",
    contentId: "sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe",
    reviewId: "sha256:a9c543300c67c373547041852811b91f7dc0e86cf28e23c5060c62c53b192d8e",
    imports: Object.freeze([]), preparedBy: null
  }),
  Object.freeze({
    target: "src/export/json.js", generatorId: "node-cli-json-exporter", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 851, sourceLineCount: 25,
    proposalId: "sha256:6b1add2b69faf5c3aaff350f6672aeb8253d5201638adc64c036dc16b12f98bf",
    contentId: "sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811",
    reviewId: "sha256:cbe53217e195ed5e0c662cd5c064d1ad3067e30854d6825ce766adf23e00efb6",
    imports: Object.freeze(["node:buffer", "node:stream", "./records.js"]), preparedBy: null
  }),
  Object.freeze({
    target: "src/export/csv.js", generatorId: "node-cli-csv-exporter", generatorVersion: "1.0.1",
    contentSchemaVersion: 1, sourceByteCount: 3085, sourceLineCount: 81,
    proposalId: "sha256:3fbba47b811853bcf9b57e2ee0e18081ae45344db53cb2fb4e0c9ab49e9c8c72",
    contentId: "sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9",
    reviewId: "sha256:e830a3def2a058027ca6140a543d9b95d0924d88451fdfb26b4af1cd7e6d06a7",
    imports: Object.freeze(["node:buffer", "node:stream"]), preparedBy: "src/export/records.js"
  })
]);
const project = Object.freeze({
  name: "worklog", template: "node-cli", language: "javascript",
  features: Object.freeze(["csv-export", "json-export"]), testing: "standard"
});
const pin = Object.freeze({
  project, modules,
  sourceSetId: "sha256:ff174a2be6614e5934675f7174d3d4964bfa2b55d6666e6e6e4bb4780545e7fa",
  moduleSetReviewId: "sha256:cb12d370e80d28ed437730d509f8e741357c9035e07346b3873b99d29859a709"
});
const tickets = new WeakMap();

// The fixed test harness has no user-supplied paths, options or module data.
function readBundle() {
  const { runProjectProposalCommand } = require("../../../dist/cli/projectProposalCommand");
  const { runProjectSourcePreviewCommand } = require("../../../dist/cli/projectSourcePreviewCommand");
  const { createWorklogExportSet } = require("../../../dist/generation/exportModuleSet");
  const read = command => modules.map(({ target }) => {
    const result = command(["--name", "worklog", "--template", "node-cli", "--feature", "csv-export",
      "--feature", "json-export", "--file", target, "--json"]);
    if (result.exitCode !== 0) throw new Error("preview-unavailable");
    return JSON.parse(result.output);
  });
  return { proposals: read(runProjectProposalCommand), set: createWorklogExportSet(read(runProjectSourcePreviewCommand)) };
}

const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");

// Separate schema-1 encoder for parsed preview data. Set-like arrays use
// ordinal order. The path manifest below deliberately uses fixed file order.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

function check(condition, reason) {
  if (!condition) throw new Error(reason);
}

function checkPreview(value) {
  const rights = value?.restrictions;
  check(value?.ok === true && value.schemaVersion === 1 && same(project, value.project) && value.readonly === true &&
    value.previewOnly === true && value.stdoutOnly === true, "wrong-project");
  check(rights?.executionAllowed === false && rights.fileCreationAllowed === false && rights.fileWriteAllowed === false &&
    rights.approvalPersistenceAllowed === false && rights.automaticApprovalAllowed === false &&
    Object.entries(rights).every(([k, v]) => v === (k === "singleFileMutationOnly" || k === "safePatchEngineOnly")),
    "unsafe-restrictions");
}

function authorize(bundle) {
  check(same(Object.keys(bundle || {}).sort(), ["proposals", "set"]), "wrong-bundle");
  const { proposals, set } = bundle;
  checkPreview(set);
  check(Array.isArray(proposals) && proposals.length === 3 && Array.isArray(set.previews) &&
    set.previews.length === 3 && same(set.modules, modules), "wrong-module-list");
  check(set.reviewStatus === "pending-preview" && set.humanReviewRequired === true && set.behaviorVerified === false &&
    set.restrictions.generatedSourceExecutionAllowed === false, "wrong-review");
  const payload = [];
  let manifest = "aisf/worklog-exports/v1\n";
  for (const [i, expected] of modules.entries()) {
    const proposal = proposals[i], preview = set.previews[i];
    for (const value of [proposal, preview]) {
      checkPreview(value);
      const c = value.compatibility;
      check(c?.creationPolicy === "forbidden" && c.filesystemState === "unknown" &&
        c.filesystemStateVerified === false && c.safePatchCompatibility === "unsupported", "unsafe-target");
    }
    const { ok: proposed, proposalId, ...body } = proposal;
    check(proposalId === expected.proposalId && proposal.target?.plannedPath === expected.target &&
      proposal.review?.approvalStatus === "pending-preview" && proposal.review.humanReviewRequired === true &&
      digest("aisf/project-change-proposal/v1\n" + canonical(body)) === expected.proposalId, "proposal-integrity");

    const { imports, preparedBy, ...identity } = expected;
    check(Object.entries(identity).every(([key, value]) => preview[key] === value), "module-identity");
    check(preview.review?.status === "pending-preview" && preview.review.humanReviewRequired === true &&
      preview.review.behaviorVerified === false && preview.proposalApprovalStatus === "pending-preview" &&
      preview.sourcePreviewEligible === true && same(preview.restrictions, set.restrictions), "wrong-review");
    const { ok, reviewId, source, sourceByteCount, sourceLineCount, ...context } = preview;
    check(digest("aisf/generated-source-review/v1\n" + canonical(context)) === expected.reviewId, "review-integrity");
    check(typeof source === "string" && source.length <= sourceByteCount, "source-integrity");
    const bytes = Buffer.from(source, "utf8");
    const id = digest(bytes);
    check(bytes.length === sourceByteCount && source === bytes.toString("utf8") && !source.startsWith("\uFEFF") &&
      !source.includes("\r") && source.endsWith("}\n") && source.split("\n").length - 1 === sourceLineCount &&
      id === expected.contentId, "source-integrity");
    checkImports(source, expected.target);
    manifest += expected.target + " " + id + "\n";
    payload.push(bytes.toString("base64"));
  }
  const { ok, previews, moduleSetReviewId, ...context } = set;
  check(digest(manifest) === pin.sourceSetId && set.sourceSetId === pin.sourceSetId, "manifest-integrity");
  check(moduleSetReviewId === pin.moduleSetReviewId &&
    digest("aisf/export-module-set-review/v1\n" + canonical(context)) === pin.moduleSetReviewId, "set-review-integrity");
  const ticket = Object.freeze({ ...pin, reviewStatus: "pending-preview", productionExecutionAllowed: false,
    productionBehaviorVerified: false });
  tickets.set(ticket, Object.freeze(payload));
  return ticket;
}

function consume(ticket) {
  check(tickets.has(ticket), "unverified-module-set");
  const bytes = tickets.get(ticket);
  tickets.delete(ticket);
  return bytes;
}

function parse(args) {
  if (!args.length) return "help";
  const flags = args.filter(a => a !== "--json");
  if (flags.length !== 1 || args.length > 2) return "invalid";
  return new Map([["--help", "help"], ["--self-test", "self-test"], ["--probe-isolation", "probe"],
    ["--run-pinned-worklog", "run"]]).get(flags[0]) || "invalid";
}

function request(args, launch, obtain = readBundle) {
  check(parse(args) === "run", "explicit-opt-in-required");
  return launch(authorize(obtain()));
}

module.exports = { pin, readBundle, authorize, consume, parse, request };
