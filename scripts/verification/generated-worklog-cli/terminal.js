"use strict";

const { lines, write } = require("./frames");

const banner = [
  "AI Software Factory",
  "Generated Worklog CLI",
  "",
  "Isolated demonstration for synthetic data only.",
  "One in-memory session. Nothing is saved after exit.",
  "10 minutes maximum, 3 minutes idle, 64 commands.",
  "4,096 UTF-16 units per command. Replies up to 16,384 UTF-8 bytes plus LF.",
  "256 MiB memory, one CPU, 64 processes. No network or writable project.",
  "Type help for commands, exit to finish or Ctrl+C to interrupt."
].join("\n");

const errors = Object.freeze({
  "invalid-command": "Invalid command or unsupported option. Type help for the syntax.",
  "invalid-entry": "Invalid entry or unknown ID. Check the date, project and duration (1 to 1440 minutes).",
  "output-limit": "Reply too large. Shorten descriptions or remove entries and try again.",
  "export-failed": "Export failed. No partial output was displayed."
});

function safe(text) {
  return String(text).replace(/[\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u206f]/gu,
    c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

function duration(minutes) {
  return Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0");
}

function entry(row, title) {
  return ["Entry #" + safe(row.id) + title, "", "Date          " + safe(row.date),
    "Project       " + safe(row.project), "Duration      " + duration(row.minutes),
    ...(row.description ? ["Description   " + safe(row.description)] : [])].join("\n");
}

function group(title, rows, key) {
  const width = Math.min(42, Math.max(12, ...rows.map(row => safe(row[key]).length)));
  return ["", title, ...rows.map(row => safe(row[key]).padEnd(width) + "   " + duration(row.minutes))];
}

// Only presentation. Entries, order, totals, groups and export bytes all
// come from the single guest. The verb is used solely to caption a success.
function render(response, editing) {
  if (!response.ok) return errors[response.error];
  const value = response.data;
  if (value.closed) return "Session closed.";
  if (value.removed) return "Entry #" + safe(value.removed) + " removed.";
  if (value.id) return entry(value, editing ? " updated" : " added");
  if (Array.isArray(value)) {
    if (!value.length) return "No entries.";
    if (typeof value[0] === "string") return ["COMMANDS", ...value.map(safe)].join("\n");
    return value.map(row => entry(row, "")).join("\n\n");
  }
  if (value.format === "csv") {
    // Indent every physical line. Even an embedded CRLF stays inside the
    // display block. Escape all remaining controls and never print raw CR.
    return "CSV EXPORT\n" + value.text.replace(/\r\n$/, "").split("\r\n").map(line => "  " + safe(line)).join("\n");
  }
  if (value.format === "json") {
    const pretty = JSON.stringify(JSON.parse(value.text), null, 2);
    return "JSON EXPORT\n" + pretty.split("\n").map(safe).join("\n");
  }
  if (Number.isInteger(value.count)) {
    return ["WORKLOG SUMMARY", "", "Entries         " + value.count, "Total minutes   " + safe(value.totalMinutes),
      "Total time      " + safe(value.totalTime), ...(value.count ? [
        ...group("BY PROJECT", value.byProject, "project"), ...group("BY DATE", value.byDate, "date")
      ] : [])].join("\n");
  }
  throw new Error("invalid-reply");
}

async function demonstrate(channel, limits) {
  // Native cooked input works with both consoles and pipes. No readline
  // history, temporary file, persistent transcript or shell.
  const input = lines(process.stdin, 3 * limits.commandCodeUnits,
    limits.maxCommands * (3 * limits.commandCodeUnits + 2), true);
  const display = text => channel.wait(write(process.stdout, text));
  try {
    await display(banner + "\n\n");
    for (let n = 0; n < limits.maxCommands; n++) {
      await display("worklog> ");
      const item = await channel.input(input.next());
      if (item.done) {
        await display("\nInput ended. Session closed.\n");
        return "eof";
      }
      const { value } = await channel.exchange(item.value);
      await display(render(value, item.value.trimStart().startsWith("edit")) + "\n\n");
      if (value.ok && value.data.closed) return "exit";
    }
    await display("64 commands reached. Session closed.\n");
    return "command-limit";
  } finally {
    process.stdin.destroy();
  }
}

module.exports = { demonstrate, render, safe, banner };
