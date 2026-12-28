import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// The v1 template has no substitution sites. The compiled factory may itself
// have CRLF line endings, so normalize the module text before measuring it.
function csvModule(): string {
  return String.raw`import { Buffer } from "node:buffer";
import { Readable } from "node:stream";

function quoteCell(value) {
  if (value === null || value === undefined) return '""';
  if (typeof value !== "string" && typeof value !== "boolean" &&
      typeof value !== "bigint" && !Number.isFinite(value)) {
    throw new TypeError("CSV cells accept text, booleans, finite numbers, bigints, null or undefined.");
  }
  const text = String(value);
  if (/[\uD800-\uDFFF]/u.test(text)) {
    throw new TypeError("CSV text contains an unpaired surrogate.");
  }
  return '"' + text.replaceAll('"', '""') + '"';
}

function encodeRow(cells) {
  return Buffer.from(cells.map(quoteCell).join(",") + "\r\n", "utf8");
}

function readCell(record, key) {
  const field = Object.getOwnPropertyDescriptor(record, key);
  if (!field) return undefined;
  if (!Object.hasOwn(field, "value")) {
    throw new TypeError("CSV fields must be data properties.");
  }
  return field.value;
}

/**
 * Return a UTF-8 Readable for ordered column names and a sync or async iterable
 * of plain records. Missing, null and undefined cells become empty fields.
 * Invalid arguments throw. Record and iteration errors propagate on the stream.
 * Quoting preserves formula-like text. Review untrusted data before spreadsheet use.
 */
export function createCsvStream(columns, records) {
  if (!Array.isArray(columns) || columns.length === 0) {
    throw new TypeError("Provide a nonempty array of column names.");
  }
  const keys = [...columns];
  if (keys.some(key => typeof key !== "string" || !key.trim()) ||
      new Set(keys).size !== keys.length) {
    throw new TypeError("Column names must be distinct, nonblank strings.");
  }
  const iterableError = "Provide a synchronous or asynchronous iterable of records.";
  if (records === null || typeof records !== "object") {
    throw new TypeError(iterableError);
  }
  const asyncMethod = records[Symbol.asyncIterator];
  const useAsync = asyncMethod !== null && asyncMethod !== undefined;
  const method = useAsync ? asyncMethod : records[Symbol.iterator];
  if (typeof method !== "function") throw new TypeError(iterableError);

  // Select the protocol once and open the iterator only after the header.
  const source = {
    [useAsync ? Symbol.asyncIterator : Symbol.iterator]() {
      return Reflect.apply(method, records, []);
    }
  };

  function encodeRecord(record) {
    if (record === null || typeof record !== "object" || Array.isArray(record) ||
        ![null, Object.prototype].includes(Object.getPrototypeOf(record))) {
      throw new TypeError("Each CSV record must be a plain object.");
    }
    return encodeRow(keys.map(key => readCell(record, key)));
  }

  const header = encodeRow(keys);
  async function* rows() {
    yield header;
    if (useAsync) {
      for await (const record of source) yield encodeRecord(record);
    } else {
      // Encode sync records before yielding so a field named then stays data.
      for (const record of source) yield encodeRecord(record);
    }
  }

  return Readable.from(rows(), { objectMode: false });
}
`.replace(/\r\n?/g, "\n");
}

// A guard against incomplete template assembly. Syntax checks belong only
// to the test harness. No source is evaluated or loaded here.
export function validateCsvModule(source: string) {
  const complete = typeof source === "string" && !source.includes("\r") && source.endsWith("}\n")
    && source.startsWith('import { Buffer } from "node:buffer";\nimport { Readable } from "node:stream";\n')
    && source.match(/^(?:export|import) /gm)?.length === 3
    && source.includes("export function createCsvStream(columns, records) {")
    && source.includes("const asyncMethod = records[Symbol.asyncIterator];")
    && source.includes("const method = useAsync ? asyncMethod : records[Symbol.iterator];")
    && source.includes("return Reflect.apply(method, records, []);")
    && source.includes("function encodeRecord(record) {")
    && source.includes("return encodeRow(keys.map(key => readCell(record, key)));")
    && source.includes("yield header;\n    if (useAsync) {\n      for await (const record of source) yield encodeRecord(record);")
    && source.includes("for (const record of source) yield encodeRecord(record);")
    && source.includes("return Readable.from(rows(), { objectMode: false });")
    && source === csvModule();
  if (!complete) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The CSV module failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliCsvExporter(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input);
  if (!checked.ok) return checked;
  const source = csvModule();
  return validateCsvModule(source) ?? { ...checked, source } as const;
}
