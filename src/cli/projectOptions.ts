import { intentError, projectTemplates, type ProjectIntentIssue } from "../planning/projectIntent.js";
import { createProjectPlan, invalidProjectIntent } from "../planning/projectPlan.js";

export const projectOptionHelp = (includeFile = false) => [
  "Required",
  "  --name <id>          1–64 ASCII characters, starting with a letter. Internal - and _ are allowed.",
  "  --template <name>    node-cli or static-site",
  ...(includeFile ? ["  --file <path>        One exact, case-sensitive relative path from project-plan. Use forward slashes."] : []),
  "Optional",
  "  --feature <id>       Repeat for each feature. Duplicate requests are included once.",
  "  --language <id>      Implementation language. The first listed language is the default.",
  "  --testing <level>    standard (default) or extended",
  "  --json               Print one JSON document, including on invalid input",
  "  --help, -h           Show this help",
  "",
  ...Object.entries(projectTemplates).map(([name, template]) =>
    `${name} (${template.languages.join(", ")})  ${template.features.join(", ")}`),
  "worklog requires JavaScript node-cli, csv-export and json-export. Do not select local-storage.",
  "worklog-cli also requires explicit worklog. It selects a command parser and a session loop.",
  ""
];

export function parseProjectOptions(args: readonly string[], command: "project-plan" | "project-proposal" | "project-source-preview") {
  const flags = ["--name", "--template", "--feature", "--language", "--testing"];
  if (command !== "project-plan") flags.push("--file");
  const values: Record<string, string> = {};
  const features: string[] = [];
  const issues: ProjectIntentIssue[] = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === "--json") continue;
    const equals = token.indexOf("=");
    const flag = equals < 0 ? token : token.slice(0, equals);
    if (!flags.includes(flag)) {
      const label = /^--[a-z-]{1,32}$/.test(flag) ? ` '${flag}'` : "";
      issues.push(intentError("unknown-option", "options", `Unexpected argument${label}. See ${command} --help.`));
      continue;
    }
    const field = flag.slice(2);
    const value = equals >= 0 ? token.slice(equals + 1)
      : args[i + 1] !== undefined && !args[i + 1].startsWith("-") ? args[++i] : undefined;
    if (value === undefined || !value.trim()) {
      issues.push(intentError("missing-value", field, `${flag} requires a value.`));
    } else if (field === "feature") {
      features.push(value);
    } else if (Object.hasOwn(values, field)) {
      issues.push(intentError("conflicting-option", field, `Provide ${flag} only once.`));
    } else {
      values[field] = value;
    }
  }
  const { file, ...intent } = values;
  const plan = issues.length ? invalidProjectIntent(issues) : createProjectPlan({ ...intent, features });
  return { plan, file };
}
