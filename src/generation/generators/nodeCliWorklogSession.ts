import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM template. No proposal data is interpolated into the source.
const source = String.raw`import { readFields } from "./entry.js";
import { prepareRecords } from "../export/records.js";
import { createCsvStream } from "../export/csv.js";
import { createJsonStream } from "../export/json.js";

const columns = Object.freeze(["date", "project", "minutes", "description"]);

function visible({ id, date, project, minutes, description }) {
  return { id, date, project, minutes, description };
}

function group(rows, key) {
  const sums = new Map();
  for (const row of rows) sums.set(row[key], (sums.get(row[key]) ?? 0) + row.minutes);
  return [...sums.keys()].sort().map(name => ({ [key]: name, minutes: sums.get(name) }));
}

export function createWorklog() {
  const entries = new Map();
  let nextId = 1;

  function getForEdit(id) {
    if (!entries.has(id)) throw new RangeError("Unknown entry.");
    return entries.get(id);
  }

  function add(input) {
    const fields = readFields(input);
    if (!Number.isSafeInteger(nextId)) throw new RangeError("No entry IDs left.");
    const row = Object.freeze({ id: nextId, description: "", privateNote: "", ...fields });
    entries.set(nextId, row);
    nextId++;
    return visible(row);
  }

  function update(id, patch) {
    const row = Object.freeze({ ...getForEdit(id), ...readFields(patch, true) });
    entries.set(id, row);
    return visible(row);
  }

  function remove(id) {
    getForEdit(id);
    entries.delete(id);
  }

  function list() {
    return Array.from(entries.values(), visible);
  }

  function summary() {
    const rows = list();
    const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0);
    const totalTime = Math.floor(totalMinutes / 60) + ":" + String(totalMinutes % 60).padStart(2, "0");
    return {
      count: rows.length, totalMinutes, totalTime,
      byDate: group(rows, "date"), byProject: group(rows, "project")
    };
  }

  function exportCsv() {
    const data = prepareRecords(columns, list());
    return createCsvStream(data.columns, data.records);
  }

  function exportJson() {
    return createJsonStream(columns, list());
  }

  return Object.freeze({ add, update, remove, getForEdit, list, summary, exportCsv, exportJson });
}
`.replace(/\r\n?/g, "\n");

export function validateWorklogSessionModule(text: string) {
  if (text !== source || !text.endsWith("}\n") || /[\uFEFF\r]/.test(text)
      || text.match(/^import /gm)?.length !== 4 || !text.includes("export function createWorklog() {")) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The Worklog session module failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliWorklogSession(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-worklog-session");
  if (!checked.ok) return checked;
  return validateWorklogSessionModule(source) ?? { ...checked, source } as const;
}
