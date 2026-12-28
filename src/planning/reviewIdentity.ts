import { createHash } from "node:crypto";
import { orderedBy } from "./projectIntent.js";

// Version 1 has only set-like arrays, including identified rows. Preserve the
// exact normalized scalar values. Omit absent object properties, retain null.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).sort().join(",") + "]";
  if (value && typeof value === "object") {
    const fields = Object.entries(value).filter(([, item]) => item !== undefined);
    return "{" + orderedBy(fields, ([name]) => name)
      .map(([name, item]) => JSON.stringify(name) + ":" + canonicalJson(item)).join(",") + "}";
  }
  return JSON.stringify(value);
}

export function reviewIdentity(domain: "aisf/project-change-proposal/v1" | "aisf/generated-source-review/v1", content: object): string {
  return "sha256:" + createHash("sha256").update(domain + "\n").update(canonicalJson(content), "utf8").digest("hex");
}
