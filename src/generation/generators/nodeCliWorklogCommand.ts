import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM bytes. No project name, options or commands are interpolated.
const source = String.raw`function invalid() {
  throw new SyntaxError("Invalid command.");
}

function duration(raw, hours) {
  if (!hours) {
    if (!/^[1-9]\d{0,3}$/.test(raw)) invalid();
    return Number(raw);
  }
  if (!/^(0|[1-9]\d?)(\.\d{1,2})?$/.test(raw)) invalid();
  const [whole, fraction = ""] = raw.split(".");
  const part = Number(fraction.padEnd(2, "0")) * 60;
  if (part % 100 !== 0) invalid();
  return Number(whole) * 60 + part / 100;
}

export function parseCommand(line) {
  if (typeof line !== "string" || line.length > 4096 || /[\r\n]/.test(line)) invalid();
  const input = line.trim();
  const token = /[ \t]*("(?:[^"\\]|\\.)*"|[^\s"\\]+)(?=[ \t]|$)/uy;
  const args = [];
  while (token.lastIndex < input.length) {
    const match = token.exec(input);
    if (!match) invalid();
    args.push(match[1]);
  }

  const name = args.shift();
  if (["help", "list", "summary", "exit"].includes(name) && !args.length) return { name };
  if (name === "export" && args.length === 2 && args[0] === "--format" &&
      ["csv", "json"].includes(args[1])) return { name, format: args[1] };
  if (!["add", "edit", "remove"].includes(name)) invalid();

  let id;
  if (name !== "add") {
    const raw = args.shift();
    if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) invalid();
    id = Number(raw);
  }
  if (name === "remove") {
    if (args.length) invalid();
    return { name, id };
  }

  const fields = Object.create(null);
  if (!args.length || args.length % 2 !== 0) invalid();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    const raw = args[i + 1];
    if (!["--date", "--project", "--minutes", "--hours", "--description"].includes(flag)) invalid();
    if (raw.startsWith("--")) invalid();
    const key = flag === "--hours" ? "minutes" : flag.slice(2);
    if (Object.hasOwn(fields, key)) invalid();
    fields[key] = key === "minutes" ? duration(raw, flag === "--hours") :
      raw.startsWith('"') ? JSON.parse(raw) : raw;
    if (key !== "minutes" && fields[key].length > 1024) invalid();
  }
  return { name, id, fields };
}
`.replace(/\r\n?/g, "\n");

export function validateWorklogCommandModule(text: string) {
  if (text !== source || !text.endsWith("}\n") || /[\uFEFF\r]/.test(text)
      || text.includes("import ") || !text.includes("export function parseCommand(line) {")) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The Worklog command parser failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliWorklogCommand(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-worklog-command");
  if (!checked.ok) return checked;
  return validateWorklogCommandModule(source) ?? { ...checked, source } as const;
}
