"use strict";

// Pure checks shared by the separate Worklog policies. No ticket, launch,
// application selection or execution permission is issued here.
const { isDeepStrictEqual: same, types } = require("node:util");
const { digest, identity } = require("./contract");

function check(condition, reason) {
  if (!condition) throw new Error(reason);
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

function checkPreview(value, pin) {
  check(value?.ok === true && value.schemaVersion === 1 && value.readonly === true &&
    value.previewOnly === true && value.stdoutOnly === true && same(value.project, pin.project), "wrong-project");
  const rights = value.restrictions;
  check(rights?.executionAllowed === false && rights.fileCreationAllowed === false && rights.fileWriteAllowed === false &&
    rights.approvalPersistenceAllowed === false && rights.automaticApprovalAllowed === false &&
    Object.entries(rights).every(([k, v]) => v === (k === "safePatchEngineOnly" || k === "singleFileMutationOnly")),
    "unsafe-restrictions");
}

function checkOrigin(proposal, expected, plan, pin) {
  checkPreview(proposal, pin);
  const { ok, proposalId, ...body } = proposal;
  const file = plan.filePlan.entries.find(f => f.plannedPath === expected.target);
  const origins = new Set([file.requirementId, ...file.relatedFeatures]);
  const requirements = plan.blueprint.requirements.filter(row => origins.has(row.id));
  const actual = proposal.target;
  check(proposalId === expected.proposalId && identity("project-change-proposal", body) === expected.proposalId &&
    actual?.plannedPath === expected.target && Object.keys(actual).every(k => same(file[k], actual[k])) &&
    actual.fileRole === (expected.target === "src/index.js" ? "entrypoint" : "source") && actual.fileType === "javascript" && actual.mutationPolicy === "no-write" &&
    proposal.requirements.length === origins.size && requirements.every(r => proposal.requirements.some(q => same(q, r))) &&
    same(file.dependsOn, proposal.relatedFiles.filter(f => f.relationship === "depends-on").map(f => f.plannedPath)),
    "proposal-integrity");
  const { compatibility, review } = proposal;
  check(review.humanReviewRequired && review.approvalStatus === "pending-preview" &&
    review.gates.every(g => g.decisionStatus === "pending-preview") &&
    compatibility.creationPolicy === "forbidden" && compatibility.safePatchCompatibility === "unsupported" &&
    compatibility.filesystemStateVerified === false && compatibility.filesystemState === "unknown", "invalid-review");
}

function checkSource(preview, expected, p, restrictions, pin, checkImports) {
  checkPreview(preview, pin);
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
    project: pin.project, target, fileRole: p.target.fileRole, responsibility: p.target.purpose, application: pin.application, imports,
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

module.exports = { check, checkData, checkPreview, checkOrigin, checkSource };
