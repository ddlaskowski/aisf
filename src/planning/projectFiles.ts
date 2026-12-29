import {
  createFilePlanEntry, createProjectGenerationFilePlanPreview, type ProjectGenerationFilePlanEntry,
  type ProjectGenerationFileRole, type ProjectGenerationFileType
} from "../governance/projectGenerationFilePlanPreview.js";
import { planningMetadata, type ProjectBlueprint, type RequirementId } from "./projectBlueprint.js";
import { isReservedName, orderedBy } from "./projectIntent.js";

export type PlannedFileIssue = {
  code: "invalid-path" | "duplicate-path" | "conflicting-role" | "unsupported-type" | "invalid-dependency";
  path: string;
  message: string;
};

const extensions: Record<ProjectGenerationFileType, string[]> = {
  javascript: ["js"], typescript: ["ts"], html: ["html"], css: ["css"], json: ["json"],
  markdown: ["md"], test: ["js", "ts"], script: ["js"], metadata: ["json"]
};

export function isCanonicalProjectPath(path: unknown): path is string {
  return typeof path === "string" && path.split("/").every(part =>
    /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(part) && !isReservedName(part.split(".")[0]));
}

export function validatePlannedFiles(entries: readonly ProjectGenerationFilePlanEntry[]): PlannedFileIssue[] {
  const issues: PlannedFileIssue[] = [];
  const paths = new Map<string, ProjectGenerationFileRole>();
  const targets = new Set(entries.map(row => row.plannedPath));
  for (const { plannedPath: path, fileRole, fileType, dependsOn } of entries) {
    if (!isCanonicalProjectPath(path)) {
      issues.push({ code: "invalid-path", path, message: "Use a normalized, project-relative path with forward slashes." });
      continue;
    }
    const key = path.toLowerCase();
    const previous = paths.get(key);
    if (previous) {
      issues.push({ code: "duplicate-path", path, message: "A file already occupies this path." });
      if (previous !== fileRole) issues.push({ code: "conflicting-role", path, message: "The path has conflicting file roles." });
    }
    paths.set(key, fileRole);
    const filename = path.slice(path.lastIndexOf("/") + 1);
    if (!Object.hasOwn(extensions, fileType) || !filename.includes(".") || !extensions[fileType].includes(filename.slice(filename.lastIndexOf(".") + 1))) {
      issues.push({ code: "unsupported-type", path, message: "The planned file type is unsupported or disagrees with its extension." });
    }
    for (const dependency of dependsOn) {
      if (!isCanonicalProjectPath(dependency) || dependency === path || !targets.has(dependency)) {
        issues.push({ code: "invalid-dependency", path, message: `Expected another planned file at '${dependency}'.` });
      }
    }
  }
  return issues;
}

export function createFilePlanFromBlueprint(blueprint: ProjectBlueprint) {
  const { intent, requirements } = blueprint;
  const { name, template, language, features, testing } = intent;
  const cli = template === "node-cli";
  const ext = language === "typescript" ? "ts" : "js";
  const sourceType = language === "typescript" ? "typescript" : "javascript";
  const byId = new Map(requirements.map(row => [row.id, row]));

  function file(plannedPath: string, fileRole: ProjectGenerationFileRole, fileType: ProjectGenerationFileType,
    purpose: string, requirementId: RequirementId = template, dependsOn: string[] = []) {
    const requirement = byId.get(requirementId);
    if (!requirement) throw new Error(`Unresolved file requirement ${requirementId}`);
    return {
      ...createFilePlanEntry({
        plannedPath, fileRole, fileType, generationStatus: "requires-approval", mutationPolicy: "no-write",
        requiresApproval: true, dependsOn
      }),
      dependsOn: [...dependsOn].sort(), purpose, requirementId,
      relatedFeatures: features.filter(feature => feature === requirementId),
      riskLevel: requirement.severity
    };
  }

  const entries = [file("README.md", "documentation", "markdown", `Document ${name} usage, constraints and review steps.`)];
  if (cli) {
    const main = `src/index.${ext}`, commands = `src/cli.${ext}`;
    const shared = `src/export/records.${ext}`;
    const formats = features.filter(feature => feature === "csv-export" || feature === "json-export");
    const modules: string[] = [];
    if (formats.length) entries.push({
      ...file(shared, "source", sourceType, "Select public record fields and define shared export order."),
      relatedFeatures: formats
    });
    for (const feature of formats) {
      const format = feature === "csv-export" ? "csv" : "json";
      const module = `src/export/${format}.${ext}`;
      entries.push(file(module, "source", sourceType, `Serialize the record stream as ${format.toUpperCase()}.`, feature, [shared]),
        file(`test/${format}-export.test.${ext}`, "test", "test", `Verify ${format.toUpperCase()} encoding and edge cases.`, feature, [module]));
      modules.push(module);
    }
    if (features.includes("worklog")) {
      const entry = "src/worklog/entry.js", session = "src/worklog/session.js";
      entries.push(file(entry, "source", "javascript",
        "Validate calendar dates, project names, whole minutes and optional text for creation and editing.", "worklog"), {
        ...file(session, "source", "javascript",
          "Own session entries and IDs, group working time and stream fixed public fields as CSV and JSON.",
          "worklog", [entry, shared, ...modules]),
        relatedFeatures: features.filter(feature => feature !== "worklog-cli")
      });
      // The interactive main loop owns the session. Earlier plans link it to cli.js.
      modules.splice(0, modules.length, session);
    }
    if (features.includes("local-storage")) {
      const storage = `src/storage/local.${ext}`;
      entries.push(file(storage, "source", sourceType, "Isolate local record access and recovery rules.", "local-storage"),
        file(`test/local-storage.test.${ext}`, "test", "test", "Cover missing and damaged synthetic data.", "local-storage", [storage]));
      modules.push(storage);
    }
    entries.push(file("package.json", "metadata", "json", `Describe ${name} as a CLI and review its entrypoint mapping.`, template, [main]));
    if (features.includes("worklog-cli")) {
      entries.push({
        ...file(main, "entrypoint", sourceType, "Own one Worklog session, dispatch parsed commands and await a bounded JSON reply for each line.", template, [commands, ...modules]),
        relatedFeatures: ["worklog", "worklog-cli"]
      },
      file(commands, "source", sourceType, "Parse Worklog command lines and convert exact decimal hours to whole minutes without application state.", "worklog-cli"),
      file("test/cli.test.js", "test", "test", "Check line parsing, response framing and multi-command session behavior.", "worklog-cli", [commands, main]));
    } else {
      entries.push(
        file(main, "entrypoint", sourceType, `Handle ${name} arguments, output channels and exit codes.`, template, [commands]),
        file(commands, "source", sourceType, "Validate command options and select the requested behavior.", template, modules),
        file(`test/cli.test.${ext}`, "test", "test", "Cover help and invalid arguments.", template, [main])
      );
    }
    if (language === "typescript") entries.push(file("tsconfig.json", "config", "json", "Review strict typing and compiler output boundaries."));
    if (testing === "extended") entries.push(file(`test/edge-cases.test.${ext}`, "test", "test",
      "Check argument combinations, large inputs and interrupted output.", template, [main]));
  } else {
    const styles = "assets/styles.css";
    const assets = [styles];
    const pages = ["index.html"];
    entries.push(file(styles, "source", "css", "Define responsive layout, contrast and focus states."));
    if (features.includes("multilingual")) {
      assets.push("assets/languages.js");
      entries.push(file("assets/languages.js", "source", "javascript",
        "Keep translation tables and switching logic local, with a default language.", "multilingual"));
    }
    if (features.includes("gallery")) {
      pages.push("gallery.html");
      entries.push(file("gallery.html", "source", "html", "Describe the image grid, captions and alternatives.", "gallery", assets),
        file("checks/gallery.md", "test", "markdown", "Review images, captions, reflow and missing assets.", "gallery", ["gallery.html"]));
    }
    if (features.includes("contact-form")) {
      pages.push("contact.html");
      entries.push(file("contact.html", "source", "html", "Describe an inert form with no submission endpoint.", "contact-form", assets),
        file("checks/contact-form.md", "test", "markdown", "Review labels, error guidance and disabled submission.", "contact-form", ["contact.html"]));
    }
    entries.push(file("index.html", "entrypoint", "html", `Present ${name} and link its sections.`, template, [...assets, ...pages.slice(1)]),
      file("checks/accessibility.md", "test", "markdown", "Review landmarks, keyboard navigation and reflow.", template, pages));
    if (features.includes("multilingual")) entries.push(file("checks/languages.md", "test", "markdown",
      "Review language tags and fallback coverage on every page.", "multilingual", pages));
    if (testing === "extended") entries.push(file("checks/browser-matrix.md", "test", "markdown",
      "Check multiple browsers, zoom levels and operation without scripts.", template, pages));
  }

  const preview = createProjectGenerationFilePlanPreview({ title: `${name} file plan`, metadata: planningMetadata, entries });
  return { ...preview, entries: orderedBy(entries, row => row.plannedPath), issues: validatePlannedFiles(entries) };
}
