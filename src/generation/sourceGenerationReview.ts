import { createHash } from "node:crypto";
import { reviewIdentity } from "../planning/reviewIdentity.js";
import { generateNodeCliCsvExporter } from "./generators/nodeCliCsvExporter.js";
import { freezePreview, type SourceGenerationInput } from "./sourceGenerationInput.js";

export function generatedSourceContentId(source: string): string {
  return "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
}

const review = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "Node.js 18 or newer with .js interpreted as an ES module.",
    "createCsvStream(columns, records) returns a Node Readable of UTF-8 bytes with CRLF record separators.",
    "The caller supplies ordered, unique column names and a sync or async iterable of plain records. No sibling API is assumed.",
    "Missing, null and undefined cells are empty. Other cells accept strings, booleans, finite numbers and bigints.",
    "Synchronous records are read without awaiting them. Promise objects are invalid records. An async producer may resolve values before returning them."
  ],
  limitations: [
    "CSV quoting preserves formula-like text. It does not prevent spreadsheet evaluation.",
    "A later record or iteration error can leave a partial stream. The consumer must handle errors.",
    "This preview does not execute the module. No target, package configuration or integration was verified."
  ],
  rejectionCriteria: [
    "Reject if the chosen columns, empty-cell policy or error handling would lose required information.",
    "Reject spreadsheet use until a policy for untrusted headers and cell values has been reviewed.",
    "Reject any request to treat an identifier or this pending review as approval."
  ]
} as const);

export type GeneratedSourceReview = typeof review;

export function createGeneratedSourcePreview(input: SourceGenerationInput) {
  const result = generateNodeCliCsvExporter(input);
  if (!result.ok) return result;
  const { source } = result;

  // Bind the entire verified projection and pending review. Rendering, line
  // and byte counts are derived. Exact source bytes are bound by contentId.
  const context = {
    ...result.input, language: result.input.project.language,
    readonly: true, previewOnly: true, stdoutOnly: true, sourcePreviewEligible: true,
    contentSchemaVersion: 1, contentId: generatedSourceContentId(source), review
  } as const;
  return freezePreview({
    ok: true, ...context, reviewId: reviewIdentity("aisf/generated-source-review/v1", context),
    sourceByteCount: Buffer.byteLength(source, "utf8"), sourceLineCount: source.split("\n").length - 1, source
  } as const);
}

export type SourceGenerationResult = ReturnType<typeof createGeneratedSourcePreview>;
export type GeneratedSourcePreview = Extract<SourceGenerationResult, { ok: true }>;
export type GeneratedSourceIdentity = Pick<GeneratedSourcePreview,
  "generatorId" | "generatorVersion" | "contentSchemaVersion" | "proposalId" | "contentId" | "reviewId">;
