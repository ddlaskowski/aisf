"use strict";

const { isDeepStrictEqual: same, types } = require("node:util");
const { pin, digest, identity } = require("./contract");
const { checkImports } = require("./graph");
const tickets = new WeakMap();

function check(condition, reason) {
  if (!condition) throw new Error(reason);
}

// Only fixed CLI selections enter the harness. No caller path or source input.
function readBundle() {
  const { runPreviewCommand } = require("../../../dist/cli/previewCommands");
  const { createWorklogApplicationSet } = require("../../../dist/generation/exportModuleSet");
  const read = (command, file) => {
    const result = runPreviewCommand(["governance", command, "--name", "worklog", "--template", "node-cli",
      "--feature", "worklog", "--feature", "csv-export", "--feature", "json-export",
      ...(file ? ["--file", file] : []), "--json"]);
    check(result?.exitCode === 0, "preview-unavailable");
    return JSON.parse(result.output);
  };
  const plan = read("project-plan");
  const proposals = pin.modules.map(m => read("project-proposal", m.target));
  const previews = pin.modules.map(m => read("project-source-preview", m.target));
  return { plan, proposals, set: createWorklogApplicationSet(previews) };
}

// Validate descriptors before reading supplied values, including in negative
// tests. No accessors, symbols, proxy traps, cycles, holes or hidden metadata.
function checkData(value, parents = new Set()) {
  if (value === null) return;
  if (typeof value !== "object") {
    return check(typeof value === "boolean" || typeof value === "string" || Number.isFinite(value), "invalid-data");
  }
  check(!types.isProxy(value) && !parents.has(value), "invalid-data");
  const array = Array.isArray(value);
  check(Object.getPrototypeOf(value) === (array ? Array.prototype : Object.prototype), "invalid-data");
  const keys = Reflect.ownKeys(value);
  if (array) check(keys.length === value.length + 1 && keys.at(-1) === "length", "invalid-data");
  parents.add(value);
  for (const [i, key] of keys.entries()) {
    if (array && key === "length") continue;
    const field = Object.getOwnPropertyDescriptor(value, key);
    check(typeof key === "string" && (!array || key === String(i)) && field.enumerable &&
      Object.hasOwn(field, "value"), "invalid-data");
    checkData(field.value, parents);
  }
  parents.delete(value);
}

function checkPreview(value) {
  check(value?.ok === true && value.schemaVersion === 1 && value.readonly === true &&
    value.previewOnly === true && value.stdoutOnly === true && same(value.project, pin.project), "wrong-project");
  const rights = value.restrictions;
  check(rights?.executionAllowed === false && rights.fileCreationAllowed === false && rights.fileWriteAllowed === false &&
    rights.approvalPersistenceAllowed === false && rights.automaticApprovalAllowed === false &&
    Object.entries(rights).every(([k, v]) => v === (k === "safePatchEngineOnly" || k === "singleFileMutationOnly")),
    "unsafe-restrictions");
}

function checkOrigin(proposal, expected, plan) {
  checkPreview(proposal);
  const { ok, proposalId, ...body } = proposal;
  const file = plan.filePlan.entries.find(f => f.plannedPath === expected.target);
  const origins = new Set([file.requirementId, ...file.relatedFeatures]);
  const requirements = plan.blueprint.requirements.filter(row => origins.has(row.id));
  const actual = proposal.target;
  check(proposalId === expected.proposalId && identity("project-change-proposal", body) === expected.proposalId &&
    actual?.plannedPath === expected.target && Object.keys(actual).every(k => same(file[k], actual[k])) &&
    actual.fileRole === "source" && actual.fileType === "javascript" && actual.mutationPolicy === "no-write" &&
    proposal.requirements.length === origins.size && requirements.every(r => proposal.requirements.some(q => same(q, r))) &&
    same(file.dependsOn, proposal.relatedFiles.filter(f => f.relationship === "depends-on").map(f => f.plannedPath)),
    "proposal-integrity");
  const { compatibility, review } = proposal;
  check(review.humanReviewRequired && review.approvalStatus === "pending-preview" &&
    review.gates.every(g => g.decisionStatus === "pending-preview") &&
    compatibility.creationPolicy === "forbidden" && compatibility.safePatchCompatibility === "unsupported" &&
    compatibility.filesystemStateVerified === false && compatibility.filesystemState === "unknown", "invalid-review");
}

function checkSource(preview, expected, p, restrictions) {
  checkPreview(preview);
  const { source, sourceByteCount, sourceLineCount, ok, reviewId, ...context } = preview;
  const { target, generatorId, generatorVersion, contentSchemaVersion, contentId, imports, proposalId } = expected;
  check(typeof source === "string" && source.length <= expected.sourceByteCount &&
    sourceByteCount === expected.sourceByteCount && sourceLineCount === expected.sourceLineCount, "source-integrity");
  const bytes = Buffer.from(source, "utf8");
  check(bytes.length === sourceByteCount && source === bytes.toString("utf8") && digest(bytes) === contentId &&
    source.endsWith("}\n") && !/[\uFEFF\r]/.test(source) && source.split("\n").length - 1 === sourceLineCount,
    "source-integrity");

  // Reconstruct from the independently pinned origin and contract. The review
  // prose is bound by the precomputed ID, never by a newly reported ID alone.
  const { compatibility, requirements, relatedFiles, dependencies, validationExpectations, risks } = p;
  const review = context.review;
  const reference = {
    schemaVersion: 1, generatorId, generatorVersion, proposalId, proposalApprovalStatus: "pending-preview",
    project: pin.project, target, fileRole: "source", responsibility: p.target.purpose, application: pin.application, imports,
    compatibility, requirements, relatedFiles, dependencies, validationExpectations, risks, restrictions,
    language: "javascript", readonly: true, previewOnly: true, stdoutOnly: true, sourcePreviewEligible: true,
    contentSchemaVersion, contentId, review
  };
  check(review?.status === "pending-preview" && review.humanReviewRequired === true && review.behaviorVerified === false &&
    same(reference, context) && reviewId === expected.reviewId &&
    identity("generated-source-review", reference) === expected.reviewId, "source-review-integrity");
  checkImports(source, target);
  return bytes;
}

function authorize(bundle) {
  checkData(bundle);
  check(same(Object.keys(bundle || {}).sort(), ["plan", "proposals", "set"]), "invalid-bundle");
  const { plan, proposals, set } = bundle;
  check(plan?.ok === true && same(plan.intent, pin.project) && identity("worklog-test-plan", plan) === pin.planId,
    "plan-integrity");
  checkPreview(set);
  const { ok, previews, applicationSetReviewId, ...context } = set;
  const { restrictions } = context;
  check(Array.isArray(proposals) && proposals.length === 5 && Array.isArray(previews) && previews.length === 5 &&
    same(context.modules, pin.modules), "wrong-module-list");
  check(restrictions.generatedSourceExecutionAllowed === false && same(context.application, pin.application) &&
    context.reviewStatus === "pending-preview" && context.humanReviewRequired === true && context.behaviorVerified === false &&
    context.sourceSetId === pin.sourceSetId && applicationSetReviewId === pin.applicationSetReviewId &&
    identity("worklog-application-set-review", context) === pin.applicationSetReviewId, "application-review-integrity");

  const payload = [];
  let manifest = "aisf/worklog-session/v1\n";
  for (const [i, expected] of pin.modules.entries()) {
    checkOrigin(proposals[i], expected, plan);
    const bytes = checkSource(previews[i], expected, proposals[i], restrictions);
    manifest += expected.target + " " + digest(bytes) + "\n";
    payload.push(bytes.toString("base64"));
  }
  check(digest(manifest) === pin.sourceSetId, "manifest-integrity");
  const ticket = Object.freeze({ ...pin, reviewStatus: "pending-preview", productionExecutionAllowed: false,
    productionBehaviorVerified: false });
  tickets.set(ticket, Object.freeze(payload));
  return ticket;
}

function consume(ticket) {
  check(tickets.has(ticket), "unverified-application-set");
  const payload = tickets.get(ticket);
  tickets.delete(ticket);
  return payload;
}

function parse(args) {
  if (!args.length) return "help";
  const flags = args.filter(a => a !== "--json");
  if (flags.length !== 1 || args.length > 2) return "invalid";
  return new Map([["--help", "help"], ["--self-test", "self-test"], ["--probe-isolation", "probe"],
    ["--run-pinned-session", "run"]]).get(flags[0]) || "invalid";
}

function request(args, launch, obtain = readBundle) {
  check(parse(args) === "run", "explicit-opt-in-required");
  return launch(authorize(obtain()));
}

module.exports = { readBundle, authorize, consume, parse, request };
