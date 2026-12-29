import { isDeepStrictEqual } from "node:util";
import { createProjectChangeProposal } from "../planning/projectChangeProposal.js";
import { createProjectPlan } from "../planning/projectPlan.js";
import { reviewIdentity } from "../planning/reviewIdentity.js";
import {
  createSourceGenerationInput, exportModules, freezePreview, isPreviewData, sourceRestrictions,
  worklogContract, worklogModules, worklogCliContract, worklogCliModules
} from "./sourceGenerationInput.js";
import { createGeneratedSourcePreview, generatedSourceContentId, type GeneratedSourcePreview } from "./sourceGenerationReview.js";

function blocked(error: "invalid-export-module-set" | "invalid-worklog-application-set" | "invalid-worklog-cli-set") {
  return {
    ok: false, error, reviewStatus: "blocked",
    readonly: true, previewOnly: true, stdoutOnly: true, restrictions: sourceRestrictions
  } as const;
}

// Each entry point selects a fixed review scope. Rebuild the proposals in
// manifest order and never reuse caller-owned preview data.
function assemble(input: readonly GeneratedSourcePreview[], scope: "exports" | "session" | "cli") {
  const graph = scope === "cli" ? worklogCliModules : scope === "session" ? worklogModules : exportModules;
  if (!isPreviewData(input) || !Array.isArray(input) || input.length !== graph.length) return;
  // Read each supplied slot once. A sparse array or an overridden search
  // method cannot substitute a missing or duplicate preview.
  const supplied = new Map<string, GeneratedSourcePreview>();
  for (let i = 0; i < graph.length; i++) {
    const item = Object.getOwnPropertyDescriptor(input, i)?.value as GeneratedSourcePreview | undefined;
    if (!item || typeof item.target !== "string" || supplied.has(item.target)) return;
    supplied.set(item.target, item);
  }
  const plan = createProjectPlan({
    name: "worklog", template: "node-cli", language: "javascript",
    features: ["csv-export", "json-export", ...(scope === "exports" ? [] : ["worklog"]),
      ...(scope === "cli" ? ["worklog-cli"] : [])],
    testing: "standard"
  });
  const previews: GeneratedSourcePreview[] = [];
  for (const { target } of graph) {
    const proposal = createProjectChangeProposal(plan, target);
    if (!proposal.ok) return;
    const derived = createSourceGenerationInput(proposal);
    if (!derived.ok) return;
    const expected = createGeneratedSourcePreview(derived.input);
    if (!expected.ok || !isDeepStrictEqual(supplied.get(target), expected)) return;
    previews.push(expected);
  }

  const modules = previews.map((item, index) => {
    const { target, generatorId, generatorVersion, contentSchemaVersion, sourceByteCount, sourceLineCount,
      proposalId, contentId, reviewId } = item;
    const { imports, preparedBy } = graph[index];
    return { target, generatorId, generatorVersion, contentSchemaVersion, sourceByteCount, sourceLineCount,
      proposalId, contentId, reviewId, imports: [...imports], preparedBy };
  });
  const header = scope === "cli" ? "aisf/worklog-cli/v1\n"
    : scope === "session" ? "aisf/worklog-session/v1\n" : "aisf/worklog-exports/v1\n";
  const manifest = header + modules.map(m => m.target + " " + m.contentId + "\n").join("");
  const context = {
    schemaVersion: 1, project: previews[0].project, readonly: true, previewOnly: true, stdoutOnly: true,
    reviewStatus: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
    restrictions: sourceRestrictions, sourceSetId: generatedSourceContentId(manifest), modules
  } as const;
  return { context, previews };
}

export function createWorklogExportSet(input: readonly GeneratedSourcePreview[]) {
  const set = assemble(input, "exports");
  if (!set) return blocked("invalid-export-module-set");
  const { context, previews } = set;
  return freezePreview({
    ok: true, ...context, moduleSetReviewId: reviewIdentity("aisf/export-module-set-review/v1", context), previews
  } as const);
}

export function createWorklogApplicationSet(input: readonly GeneratedSourcePreview[]) {
  const set = assemble(input, "session");
  if (!set) return blocked("invalid-worklog-application-set");
  const context = { ...set.context, application: worklogContract };
  return freezePreview({
    ok: true, ...context, applicationSetReviewId: reviewIdentity("aisf/worklog-application-set-review/v1", context),
    previews: set.previews
  } as const);
}

export function createWorklogCliSet(input: readonly GeneratedSourcePreview[]) {
  const set = assemble(input, "cli");
  if (!set) return blocked("invalid-worklog-cli-set");
  const context = { ...set.context, application: worklogCliContract };
  return freezePreview({
    ok: true, ...context, applicationSetReviewId: reviewIdentity("aisf/worklog-cli-application-set-review/v1", context),
    previews: set.previews
  } as const);
}
