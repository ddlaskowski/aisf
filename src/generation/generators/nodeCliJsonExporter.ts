import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM template. No proposal data is interpolated into the source.
function jsonModule(): string {
  return String.raw`import { Buffer } from "node:buffer";
import { Readable } from "node:stream";
import { prepareRecords } from "./records.js";

export function createJsonStream(columns, records) {
  const input = prepareRecords(columns, records);
  const names = input.columns.map(key => JSON.stringify(key) + ":");

  async function* chunks() {
    yield Buffer.from("[");
    let prefix = "";
    for await (const row of input.records) {
      const fields = input.columns.map((key, index) => {
        const value = row[key];
        if (typeof value === "bigint") throw new TypeError("JSON does not support bigint.");
        return names[index] + JSON.stringify(value);
      });
      yield Buffer.from(prefix + "{" + fields.join(",") + "}");
      prefix = ",";
    }
    yield Buffer.from("]\n");
  }

  return Readable.from(chunks(), { objectMode: false });
}
`.replace(/\r\n?/g, "\n");
}

export function validateJsonModule(source: string) {
  const complete = typeof source === "string" && source.endsWith("}\n") && !source.includes("\r")
    && source.includes("export function createJsonStream(columns, records) {")
    && source.includes('import { prepareRecords } from "./records.js";') && !source.includes("JSON.stringify(record)")
    && source === jsonModule();
  if (!complete) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The JSON module failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliJsonExporter(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-json-exporter");
  if (!checked.ok) return checked;
  const source = jsonModule();
  return validateJsonModule(source) ?? { ...checked, source } as const;
}
