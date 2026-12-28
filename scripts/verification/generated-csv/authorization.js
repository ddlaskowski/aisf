"use strict";

const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const path = require("node:path");

// Owner-pinned 1.0.1 content and unchanged proposal. The expected review ID
// was derived from the verified 1.0.0 context before the generator changed.
// Never adopt an ID returned by a new preview or a CLI option.
const pin = Object.freeze({
  generatorId: "node-cli-csv-exporter", generatorVersion: "1.0.1", contentSchemaVersion: 1,
  target: "src/export/csv.js", language: "javascript", sourceByteCount: 3085, sourceLineCount: 81,
  contentId: "sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9",
  proposalId: "sha256:b14d56cbcc65fdfb7f37b2a787c648ae6117a98100068c2d9d89a93ba4a971db",
  reviewId: "sha256:ad9cf5c60927118aab77edc6fbc063693a309f84220453c7ad539293e2916101"
});
const verified = new WeakMap();

function readPair() {
  const root = path.resolve(__dirname, "../../..");
  const args = ["--name", "worklog", "--template", "node-cli", "--feature", "csv-export", "--file", pin.target, "--json"];
  function cli(command) {
    const child = spawnSync(process.execPath, ["--disallow-code-generation-from-strings",
      "dist/cli.js", "governance", command, ...args], {
      cwd: root, encoding: "utf8", shell: false, windowsHide: true, timeout: 30000, maxBuffer: 128 * 1024,
      env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}
    });
    if (child.status !== 0 || child.stderr) throw new Error("preview-unavailable");
    try { return JSON.parse(child.stdout); } catch { throw new Error("invalid-preview-json"); }
  }
  return { proposal: cli("project-proposal"), preview: cli("project-source-preview") };
}

// Independent schema-1 reference encoding. These arrays are unordered sets.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).sort().join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}

const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");

function authorize({ proposal, preview }) {
  function requireMatch(ok, code) {
    if (!ok) throw new Error(code);
  }
  requireMatch(proposal?.ok === true && preview?.ok === true && proposal.schemaVersion === 1 &&
    preview.schemaVersion === 1 && typeof preview.source === "string", "incomplete-preview");
  for (const [key, value] of Object.entries(pin)) requireMatch(preview[key] === value, "wrong-" + key);
  const bytes = Buffer.from(preview.source, "utf8");
  requireMatch(bytes.length === pin.sourceByteCount && bytes.toString("utf8") === preview.source &&
    !preview.source.startsWith("\uFEFF") && !preview.source.includes("\r") && preview.source.endsWith("}\n") &&
    preview.source.split("\n").length - 1 === pin.sourceLineCount && digest(bytes) === pin.contentId, "source-integrity");
  const project = { name: "worklog", template: "node-cli", language: "javascript", features: ["csv-export"], testing: "standard" };
  requireMatch(isDeepStrictEqual(project, proposal.project) && isDeepStrictEqual(project, preview.project) &&
    proposal.target?.plannedPath === pin.target && preview.fileRole === "source", "wrong-project");
  requireMatch(preview.review?.status === "pending-preview" && preview.review.humanReviewRequired === true &&
    preview.review.behaviorVerified === false && preview.proposalApprovalStatus === "pending-preview" &&
    proposal.review?.approvalStatus === "pending-preview" && proposal.review.humanReviewRequired === true, "wrong-review");
  for (const value of [proposal, preview]) {
    const { compatibility, restrictions } = value;
    requireMatch(value.readonly === true && value.previewOnly === true && value.stdoutOnly === true &&
      compatibility?.creationPolicy === "forbidden" && compatibility.filesystemState === "unknown" &&
      compatibility.filesystemStateVerified === false && compatibility.safePatchCompatibility === "unsupported" &&
      restrictions?.executionAllowed === false && restrictions.fileWriteAllowed === false &&
      restrictions.automaticApprovalAllowed === false && restrictions.approvalPersistenceAllowed === false &&
      Object.entries(restrictions).every(([k, v]) => v === (k === "singleFileMutationOnly" || k === "safePatchEngineOnly")),
      "unsafe-restrictions");
  }
  requireMatch(preview.sourcePreviewEligible === true && preview.restrictions.generatedSourceExecutionAllowed === false &&
    preview.restrictions.networkAccessAllowed === false && preview.restrictions.aiProviderCallsAllowed === false,
    "unsafe-restrictions");
  // Both v1 identity schemas exclude the success discriminator, checked above.
  const { proposalId, ok: proposalOk, ...body } = proposal;
  requireMatch(proposalId === pin.proposalId && digest("aisf/project-change-proposal/v1\n" + canonical(body)) === pin.proposalId,
    "proposal-integrity");
  const { ok, reviewId, source, sourceByteCount, sourceLineCount, ...context } = preview;
  requireMatch(digest("aisf/generated-source-review/v1\n" + canonical(context)) === pin.reviewId, "review-integrity");

  // Source never enters report metadata. Only this object can consume this copy, once.
  const identity = Object.freeze({ ...pin, project: project.name, template: project.template, feature: "csv-export",
    sourceIdentityVerified: true, proposalIdentityVerified: true, reviewIdentityVerified: true,
    reviewStatus: preview.review.status, productionExecutionAllowed: false, productionBehaviorVerified: false });
  verified.set(identity, bytes.toString("base64"));
  return identity;
}

function consume(identity) {
  if (!verified.has(identity)) throw new Error("unverified-source");
  const payload = verified.get(identity);
  verified.delete(identity);
  return payload;
}

function parse(args) {
  const flags = args.filter(arg => arg !== "--json");
  if (args.length === 0) return "help";
  if (flags.length !== 1 || args.length > 2) return "invalid";
  return new Map([["--help", "help"], ["--self-test", "self-test"],
    ["--probe-isolation", "probe"], ["--run-pinned-csv", "run"]]).get(flags[0]) || "invalid";
}

// Rejections occur before the first Docker operation. Tests instrument this boundary.
function request(args, launch, obtain = readPair) {
  if (parse(args) !== "run") throw new Error("explicit-opt-in-required");
  return launch(authorize(obtain()));
}

module.exports = { pin, readPair, authorize, consume, parse, request };
