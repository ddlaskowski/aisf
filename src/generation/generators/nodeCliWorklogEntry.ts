import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM template. No proposal data is interpolated into the source.
const source = String.raw`const allowed = ["date", "project", "minutes", "description", "privateNote"];

function validDate(text) {
  if (text.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function readFields(input, partial = false) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(input))) {
    throw new TypeError("Expected a plain work entry.");
  }
  const keys = Reflect.ownKeys(input);
  if (!keys.length) throw new TypeError("Empty work entry.");
  const fields = Object.create(null);
  for (const key of keys) {
    if (!allowed.includes(key)) throw new TypeError("Unknown field.");
    const field = Object.getOwnPropertyDescriptor(input, key);
    if (!field || !Object.hasOwn(field, "value")) throw new TypeError("Expected data.");
    const value = field.value;
    if (key === "minutes") {
      if (!Number.isInteger(value) || value < 1 || value > 1440) {
        throw new RangeError("Expected 1 to 1440 whole minutes.");
      }
    } else {
      if (typeof value !== "string" || /[\uD800-\uDFFF]/u.test(value)) {
        throw new TypeError("Invalid text.");
      }
      if (key === "date" && !validDate(value)) throw new RangeError("Invalid work date.");
      if (key === "project" && !value.trim()) throw new TypeError("Empty project.");
    }
    fields[key] = key === "project" ? value.trim() : value;
  }
  if (!partial && !["date", "project", "minutes"].every(key => Object.hasOwn(fields, key))) {
    throw new TypeError("Missing required field.");
  }
  return fields;
}
`.replace(/\r\n?/g, "\n");

export function validateWorklogEntryModule(text: string) {
  if (text !== source || !text.endsWith("}\n") || /[\uFEFF\r]/.test(text)
      || text.includes("import ") || !text.includes("export function readFields(input, partial = false) {")) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The Worklog entry module failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliWorklogEntry(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-worklog-entry");
  if (!checked.ok) return checked;
  return validateWorklogEntryModule(source) ?? { ...checked, source } as const;
}
