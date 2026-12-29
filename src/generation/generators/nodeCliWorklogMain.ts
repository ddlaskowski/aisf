import { sourceFailure, validateSourceGenerationInput, type SourceGenerationInput } from "../sourceGenerationInput.js";

// Fixed ESM bytes. No project name, options or commands are interpolated.
const source = String.raw`import { Buffer } from "node:buffer";
import { parseCommand } from "./cli.js";
import { createWorklog } from "./worklog/session.js";

const help = [
  "add --date YYYY-MM-DD --project NAME (--minutes N | --hours H) [--description TEXT]",
  "edit ID [--date DATE] [--project NAME] [--minutes N | --hours H] [--description TEXT]",
  "remove ID",
  "list",
  "summary",
  "export --format csv|json",
  "help",
  "exit",
  "Use JSON double quotes for text containing spaces. Data lasts for this session only."
];

async function run(book, cmd) {
  switch (cmd.name) {
    case "help": return help;
    case "add": return book.add(cmd.fields);
    case "edit": return book.update(cmd.id, cmd.fields);
    case "remove":
      book.remove(cmd.id);
      return { removed: cmd.id };
    case "list": return book.list();
    case "summary": return book.summary();
    case "exit": return { closed: true };
    case "export": {
      const stream = cmd.format === "csv" ? book.exportCsv() : book.exportJson();
      let text = "";
      for await (const chunk of stream.setEncoding("utf8")) {
        if (text.length + chunk.length > 16384) return null;
        text += chunk;
      }
      return { format: cmd.format, text };
    }
    default: throw new Error("Unknown command.");
  }
}

export async function main(lines, send) {
  const book = createWorklog();
  for await (const line of lines) {
    let cmd;
    let reply;
    try {
      cmd = parseCommand(line);
      const data = await run(book, cmd);
      reply = JSON.stringify({ ok: true, data });
      if (data === null || Buffer.byteLength(reply) > 16384) {
        reply = JSON.stringify({ ok: false, error: "output-limit" });
      }
    } catch {
      const error = !cmd ? "invalid-command" : cmd.name === "export" ? "export-failed" : "invalid-entry";
      reply = JSON.stringify({ ok: false, error });
    }
    await send(reply + "\n");
    if (cmd?.name === "exit") return;
  }
}
`.replace(/\r\n?/g, "\n");

export function validateWorklogMainModule(text: string) {
  if (text !== source || !text.endsWith("}\n") || /[\uFEFF\r]/.test(text)
      || !text.startsWith('import { Buffer } from "node:buffer";') || !text.includes("export async function main(lines, send) {")) {
    return sourceFailure("SOURCE_GENERATION_FAILED", "invalid-generated-source", "source",
      "The Worklog main loop failed structural checks. No source preview is available.");
  }
}

export function generateNodeCliWorklogMain(input: SourceGenerationInput) {
  const checked = validateSourceGenerationInput(input, "node-cli-worklog-main");
  if (!checked.ok) return checked;
  return validateWorklogMainModule(source) ?? { ...checked, source } as const;
}
