import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM template. No proposal data is interpolated into the source.
function recordsModule(): string {
  return String.raw`function checkText(text) {
  if (/[\uD800-\uDFFF]/u.test(text)) {
    throw new TypeError("Unpaired surrogate in export text.");
  }
}

function readValue(record, key) {
  const field = Object.getOwnPropertyDescriptor(record, key);
  if (!field) return null;
  if (!Object.hasOwn(field, "value")) throw new TypeError("Expected a data property.");
  const value = field.value;
  if (value === null || value === undefined) return null;
  if (typeof value === "string") checkText(value);
  else if (typeof value !== "boolean" && typeof value !== "bigint" && !Number.isFinite(value)) {
    throw new TypeError("Expected a scalar export value.");
  }
  return value;
}

export function prepareRecords(columns, records) {
  if (!Array.isArray(columns)) throw new TypeError("Expected columns.");
  const keys = Object.freeze([...columns]);
  if (!keys.length || new Set(keys).size !== keys.length) {
    throw new TypeError("Expected distinct columns.");
  }
  for (const key of keys) {
    if (typeof key !== "string" || !key.trim()) throw new TypeError("Invalid column.");
    checkText(key);
  }
  if (records === null || typeof records !== "object") throw new TypeError("Expected records.");
  const asyncMethod = records[Symbol.asyncIterator];
  const useAsync = asyncMethod !== null && asyncMethod !== undefined;
  const method = useAsync ? asyncMethod : records[Symbol.iterator];
  if (typeof method !== "function") throw new TypeError("Expected iterable records.");
  const source = {
    [useAsync ? Symbol.asyncIterator : Symbol.iterator]() {
      return Reflect.apply(method, records, []);
    }
  };

  function project(record) {
    if (record === null || typeof record !== "object" || Array.isArray(record) ||
        ![null, Object.prototype].includes(Object.getPrototypeOf(record))) {
      throw new TypeError("Expected a plain record.");
    }
    const row = Object.create(null);
    for (const key of keys) row[key] = readValue(record, key);
    return row;
  }

  async function* rows() {
    if (useAsync) {
      for await (const record of source) yield project(record);
    } else {
      for (const record of source) yield project(record);
    }
  }

  return { columns: keys, records: rows() };
}
`.replace(/\r\n?/g, "\n");
}

export function validateRecordsModule(source: string) {
  const complete = typeof source === "string" && source.endsWith("}\n") && !source.includes("\r")
    && source.includes("export function prepareRecords(columns, records) {")
    && !source.includes("import ") && source.includes("for (const record of source) yield project(record);")
    && source === recordsModule();
  if (!complete) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The records module failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliExportRecords(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-export-records");
  if (!checked.ok) return checked;
  const source = recordsModule();
  return validateRecordsModule(source) ?? { ...checked, source } as const;
}
