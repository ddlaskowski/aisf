import { createHash } from "node:crypto";
import { reviewIdentity } from "../planning/reviewIdentity.js";
import { generateNodeCliCsvExporter } from "./generators/nodeCliCsvExporter.js";
import { generateNodeCliExportRecords } from "./generators/nodeCliExportRecords.js";
import { generateNodeCliJsonExporter } from "./generators/nodeCliJsonExporter.js";
import { generateNodeCliWorklogCommand } from "./generators/nodeCliWorklogCommand.js";
import { generateNodeCliWorklogMain } from "./generators/nodeCliWorklogMain.js";
import { generateNodeCliWorklogEntry } from "./generators/nodeCliWorklogEntry.js";
import { generateNodeCliWorklogSession } from "./generators/nodeCliWorklogSession.js";
import { freezePreview, invalidGenerationInput, isPreviewData, type SourceGenerationInput } from "./sourceGenerationInput.js";

export function generatedSourceContentId(source: string): string {
  return "sha256:" + createHash("sha256").update(source, "utf8").digest("hex");
}

const csvReview = freezePreview({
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

const recordsReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "Node.js 18 or newer with .js interpreted as an ES module.",
    "prepareRecords(columns, records) returns frozen ordered columns and a lazy async iterable of null-prototype rows.",
    "Only selected own data properties are projected. Missing, null and undefined fields become null. Finite numbers, bigints, booleans and valid Unicode strings are accepted.",
    "The async protocol takes precedence. Synchronous records are read directly and Promise objects are invalid records."
  ],
  limitations: [
    "An arbitrary producer can resolve its own values. Proxy traps can run during reflection.",
    "The caller must choose public fields. An iterator error can occur after earlier rows were delivered.",
    "This preview does not load the module or verify a target project."
  ],
  rejectionCriteria: [
    "Reject an unsafe column selection, unsupported values or a different missing-value policy.",
    "Reject any request to treat an identifier or this pending review as approval."
  ]
} as const);

const jsonReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "Node.js 18 or newer with .js interpreted as an ES module.",
    "createJsonStream(columns, records) returns a Node Readable of UTF-8 bytes containing one JSON array and a final LF.",
    "The named prepareRecords import from ./records.js provides ordered columns and projected rows. The caller chooses public fields.",
    "Missing, null and undefined fields become null. Numbers must be finite. Negative zero serializes as zero."
  ],
  limitations: [
    "Bigints cause a stream TypeError. Nested values, selected accessors and malformed Unicode are unsupported.",
    "Discard partial output after any error. The stream provides no atomic completion guarantee.",
    "This preview does not load dependencies or verify a target project."
  ],
  rejectionCriteria: [
    "Reject incompatible records, unsafe field choices or an incompatible records module.",
    "Reject any request to treat an identifier or this pending review as approval."
  ]
} as const);

const entryReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "Node.js 18 or newer with .js interpreted as an ES module.",
    "readFields(input, partial = false) accepts own data fields on plain or null-prototype objects. Partial edits must supply at least one field.",
    "Validate Gregorian dates without time zones, trim project edges and accept 1–1440 whole minutes per entry."
  ],
  limitations: [
    "Private notes are valid editing data. The returned fields are internal and must not be exposed as public records.",
    "Reflection can invoke Proxy traps. The validation contract assumes ordinary data objects."
  ],
  rejectionCriteria: [
    "Reject unknown fields, caller-assigned IDs, accessors or malformed Unicode.",
    "Reject any request to treat an identifier or this pending review as approval."
  ]
} as const);

const sessionReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "Node.js 18 or newer with .js interpreted as an ES module.",
    "createWorklog() owns a new Map and ID counter. Its frozen interface provides add, update, remove, getForEdit, list, summary, exportCsv and exportJson.",
    "Summaries use integer minutes, unbounded hours and code-unit ordering. Each export captures date, project, minutes and description in insertion order."
  ],
  limitations: [
    "Sessions and snapshots use memory proportional to entry count. There is no storage across processes.",
    "getForEdit exposes a frozen record including privateNote to any caller. There is no access control.",
    "CSV preserves formula-like text. Handle stream failures and discard partial output."
  ],
  rejectionCriteria: [
    "Reject ID reuse, state changes after rejection, inconsistent totals or disclosure of private notes in public output.",
    "Reject any request to treat an identifier or this pending review as approval."
  ]
} as const);

const commandReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "parseCommand(line) reads one complete string of at most 4096 UTF-16 code units and returns a command without accessing a session.",
    "Use JSON double quotes for spaces and escapes. Text fields allow 1024 UTF-16 code units.",
    "Decimal hours have at most two places and must convert to whole minutes without rounding."
  ],
  limitations: [
    "Syntax validation leaves required fields, calendar dates and the 1 to 1440 minute range to the Worklog session.",
    "Only the fixed Worklog grammar is available. Private notes, shell operations and file options are unavailable."
  ],
  rejectionCriteria: [
    "Reject evaluation of input, implicit rounding, duplicate options or access to private fields.",
    "Reject any request to treat this pending preview as permission to execute."
  ]
} as const);

const mainReview = freezePreview({
  status: "pending-preview", humanReviewRequired: true, behaviorVerified: false,
  assumptions: [
    "main(lines, send) creates one Worklog session per call. The caller supplies complete lines and an asynchronous reply writer.",
    "Dispatch commands in order and await one JSON reply plus LF per line. Stop on exit or EOF.",
    "Replies are limited to 16384 UTF-8 bytes before LF. Export text is collected in memory within a separate code-unit limit."
  ],
  limitations: [
    "Data ends with the session. No authentication, persistence or standalone process launcher is supplied.",
    "An oversized result returns output-limit. CSV preserves formula-like text. The caller must bound input, output and lifetime."
  ],
  rejectionCriteria: [
    "Reject state resets between commands, partial invalid edits, private data disclosure or diagnostics containing raw commands.",
    "Reject any request to turn this pending preview into execution or file creation."
  ]
} as const);

const reviews = {
  "node-cli-worklog-command": commandReview,
  "node-cli-worklog-main": mainReview,
  "node-cli-export-records": recordsReview,
  "node-cli-json-exporter": jsonReview,
  "node-cli-csv-exporter": csvReview,
  "node-cli-worklog-entry": entryReview,
  "node-cli-worklog-session": sessionReview
} as const;

export type GeneratedSourceReview = (typeof reviews)[keyof typeof reviews];

function generate(input: SourceGenerationInput) {
  if (!isPreviewData(input)) return invalidGenerationInput();
  switch (input?.generatorId) {
    case "node-cli-worklog-command": return generateNodeCliWorklogCommand(input);
    case "node-cli-worklog-main": return generateNodeCliWorklogMain(input);
    case "node-cli-worklog-entry": return generateNodeCliWorklogEntry(input);
    case "node-cli-worklog-session": return generateNodeCliWorklogSession(input);
    case "node-cli-export-records": return generateNodeCliExportRecords(input);
    case "node-cli-json-exporter": return generateNodeCliJsonExporter(input);
    case "node-cli-csv-exporter": return generateNodeCliCsvExporter(input);
    default: return invalidGenerationInput();
  }
}

export function createGeneratedSourcePreview(input: SourceGenerationInput) {
  const result = generate(input);
  if (!result.ok) return result;
  const { source } = result;
  const review = reviews[result.input.generatorId];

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
