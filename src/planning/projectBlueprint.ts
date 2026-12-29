import {
  createProjectGenerationBlueprintPreview, type ProjectGenerationBlueprintSection,
  type ProjectGenerationBlueprintSectionType
} from "../governance/projectGenerationBlueprintPreview.js";
import type { ProjectGenerationRiskSeverity } from "../governance/projectGenerationRiskPlanPreview.js";
import { orderedBy, type ProjectFeature, type ProjectIntent, type ProjectTemplate } from "./projectIntent.js";

export const planningMetadata = {
  version: "v14.5", source: "project-intent", command: "governance project-plan", readonly: true, previewOnly: true
} as const;

export type RequirementId = ProjectTemplate | ProjectFeature;

type Requirement = {
  id: RequirementId;
  functional: string;
  technical: string;
  acceptance: string;
  risk: string;
  severity: ProjectGenerationRiskSeverity;
  mitigation: string;
  recovery: string;
  limitation?: string;
};

// Each item describes one reviewable requirement. Its ID links every dependent
// file, check, risk and recovery step without parsing the rendered text.
const requirements: Record<RequirementId, Omit<Requirement, "id">> = {
  "node-cli": {
    functional: "Accept command-line options, show usage and distinguish success from invalid input.",
    technical: "Keep argument parsing separate from command logic. Reserve stdout for results and stderr for diagnostics.",
    acceptance: "Help exits successfully. Invalid options return a nonzero status and leave stdout empty.",
    risk: "Diagnostics mixed with results can corrupt piped output.",
    severity: "medium",
    mitigation: "Review the exit codes and test stdout and stderr separately.",
    recovery: "Keep the last reviewed command interface and compare help and exit codes before restoring it."
  },
  "csv-export": {
    functional: "Export records as UTF-8 CSV with a stable header and column order.",
    technical: "Escape quotes, embedded line breaks and commas. Share the record stream with other exporters.",
    acceptance: "Round-trip commas, quotes, Unicode and multiline cells. An empty set retains the header.",
    risk: "A spreadsheet may interpret untrusted cells as formulas.",
    severity: "high",
    mitigation: "Agree on a spreadsheet-safe cell policy and test formula-like values before release.",
    recovery: "Withdraw the CSV option and retain original records. Do not overwrite previous exports."
  },
  "json-export": {
    functional: "Export a JSON array with a documented record shape and stable field order.",
    technical: "Serialize records from the shared stream using the platform JSON encoder.",
    acceptance: "A parser reads the full array, including escaped characters, nulls and an empty collection.",
    risk: "Private fields or a truncated array could reach downstream consumers.",
    severity: "medium",
    mitigation: "Review the field allowlist and test interrupted output and round trips.",
    recovery: "Revert the export schema to the last reviewed shape and preserve prior exports."
  },
  worklog: {
    functional: "Validate, add, edit, list and remove work entries in one in-memory session. Total minutes by date and project and export public snapshots as CSV and JSON.",
    technical: "Use Gregorian YYYY-MM-DD dates in years 0001–9999, trimmed nonempty project names and 1–1440 integer minutes per entry. Allocate IDs from 1 after successful validation and never reuse them. Keep privateNote for editing only.",
    acceptance: "Check leap days, rejected edits without state changes, stable IDs and insertion order, sorted groups and totals above 24 hours. Export only date, project, minutes and description.",
    risk: "Private notes or internal IDs could reach exports, and invalid edits could corrupt totals.",
    severity: "high",
    mitigation: "Review the public columns and editing interface. Compare totals, grouping and snapshots with independent synthetic records.",
    recovery: "Reject inconsistent changes and review the previous entry and session contracts together. Closed sessions cannot be restored.",
    limitation: "Each session owns its data until discarded or the process exits. No storage, authentication, generated command parser or application entry point is supplied."
  },
  "worklog-cli": {
    functional: "Parse Worklog commands with quoted Unicode text, entry IDs and whole-minute or exact decimal-hour durations.",
    technical: "Parse one line of at most 4096 UTF-16 code units. Use JSON string escapes. Accept at most two decimal places and reject fractional minutes. Leave entry validation to the session.",
    acceptance: "Check commands, quoting, ID syntax, duplicate fields, duration conversion and rejection of private options without executing input.",
    risk: "Ambiguous quoting or arithmetic could change a command or silently round a duration.",
    severity: "high",
    mitigation: "Review exact minute conversion and compare malformed, duplicate and unsupported arguments with expected rejections.",
    recovery: "Withdraw the parser and review the command grammar together with its caller before reuse."
  },
  "local-storage": {
    functional: "Retain records locally between invocations of the proposed CLI.",
    technical: "Separate the storage adapter from commands. Specify a versioned data format and atomic replacement.",
    acceptance: "Review round trips, unreadable files and interrupted replacement without losing valid records.",
    risk: "Local records may be exposed or lost during an interrupted update.",
    severity: "high",
    mitigation: "Review access permissions, retention, backups and recovery with synthetic records.",
    recovery: "Preserve the current data and review a backup against its schema before considering restoration.",
    limitation: "The data location, retention period and permissions need approval. The planner stores nothing."
  },
  "static-site": {
    functional: "Present a responsive home page with semantic navigation and readable content.",
    technical: "Serve static HTML and CSS with relative links. Keep the primary content usable without scripting.",
    acceptance: "Verify keyboard navigation, landmark order, narrow screens and relative links in a browser review.",
    risk: "Broken relative links or inaccessible navigation can hide content.",
    severity: "medium",
    mitigation: "Review navigation from a subdirectory and check keyboard focus across screen sizes.",
    recovery: "Identify the previously reviewed static asset set and verify link consistency before any restoration."
  },
  "gallery": {
    functional: "Present a responsive gallery of local images with captions and alternative text.",
    technical: "Use semantic figures, responsive image sizes and a CSS grid with reserved image dimensions.",
    acceptance: "Check image alternatives, captions, missing images, layout stability and narrow-screen reflow.",
    risk: "Large images and missing text alternatives reduce accessibility.",
    severity: "medium",
    mitigation: "Review image rights, size budgets and alternatives before publishing.",
    recovery: "Review removal of the gallery link and restoration of the previous image references.",
    limitation: "The owner must supply licensed images and meaningful alternative text."
  },
  "contact-form": {
    functional: "Show labelled contact fields and accessible validation guidance with submission disabled.",
    technical: "Keep the form inert. Do not configure an endpoint, transmit data or embed credentials.",
    acceptance: "Review field labels and errors. Neither Enter nor a pointer action may submit or send a request.",
    risk: "An active form could disclose personal information without a reviewed backend.",
    severity: "high",
    mitigation: "Review consent, retention, accessibility and abuse controls before designing a submission service.",
    recovery: "Keep submission disabled and review reverting to the previous contact information page.",
    limitation: "Contact submission is a future integration requiring explicit backend design and human approval."
  },
  multilingual: {
    functional: "Offer language selection, translated navigation and an explicit fallback for missing text.",
    technical: "Separate local language resources from markup and update the document language with the selected locale.",
    acceptance: "Check language tags, fallback text, keyboard switching and longer translated strings.",
    risk: "Missing translations or incorrect language tags can make content misleading.",
    severity: "medium",
    mitigation: "Have a fluent reviewer check each locale, fallback and navigation label.",
    recovery: "Review returning to the default language while retaining the translation resources.",
    limitation: "Target locales, the default language and reviewed translations remain owner decisions."
  }
};

function section(sectionType: ProjectGenerationBlueprintSectionType, title: string, summary: string, items: string[]): ProjectGenerationBlueprintSection {
  return {
    sectionType, title, summary, items, status: sectionType === "humanApprovalPlan" ? "requires-approval" : "preview",
    risks: [], warnings: [], recommendations: [], readonly: true, previewOnly: true
  };
}

export function createProjectBlueprintFromIntent(intent: ProjectIntent) {
  const { name, template, language, testing, features } = intent;
  const selected: Requirement[] = [template, ...features].map(id => ({ id, ...requirements[id] }));
  // A line protocol reports errors in-band and continues. Keep the earlier
  // one-shot argument and exit-code contract for every other CLI plan.
  if (features.includes("worklog-cli")) {
    Object.assign(selected[0], {
      functional: "Dispatch each Worklog command against one in-memory session and send one JSON reply per line.",
      technical: "Keep parsing separate from session ownership. Await each reply before the next command. Stop on exit or EOF.",
      acceptance: "Invalid commands preserve state and the loop continues. Check public exports, bounded replies and clean termination.",
      risk: "Misframed replies or an unexpected restart could lose session state or expose command text.",
      severity: "medium",
      mitigation: "Check reply order, output limits, generic errors and cleanup in one isolated process.",
      recovery: "End the session and review the last approved command and response contracts. In-memory data cannot be recovered."
    });
    const session = selected.find(row => row.id === "worklog");
    if (session) session.limitation = "One in-memory session per main call. No persistent storage, authentication, private-note commands or standalone package.";
  }
  const cli = template === "node-cli";
  const architecture = cli ? `Node.js command-line application in ${language === "typescript" ? "TypeScript" : "JavaScript"}.`
    : "Static website with semantic HTML and responsive CSS.";
  const multilingual = selected.find(row => row.id === "multilingual");
  if (multilingual) {
    if (features.includes("gallery")) multilingual.acceptance += " Verify translated captions and image alternatives.";
    if (features.includes("contact-form")) multilingual.acceptance += " Verify translated contact labels and errors.";
  }
  const limitations = selected.flatMap(row => row.limitation ? [row.limitation] : []);
  const sections = [
    section("projectIntent", name, `Plan a ${template} project named ${name}.`, [template, language, ...features]),
    section("requirements", "Functional requirements", "Review the requested behavior.",
      selected.map(row => `[${row.id}] ${row.functional}`)),
    section("architecture", "Technical requirements", architecture, selected.map(row => row.technical)),
    section("filePlan", "Proposed structure", cli ? "CLI entrypoint, command logic and tests." : "Static pages, styles and browser checklists.",
      selected.map(row => row.id)),
    section("dependencyPlan", "Capabilities", "Prefer platform capabilities. No installation is allowed.",
      cli ? ["Node.js", "Node test runner", ...(language === "typescript" ? ["TypeScript compiler and Node declarations"] : [])] : ["Browser HTML and CSS"]),
    section("validationPlan", "Validation expectations", `Proposed ${testing} coverage. No checks are run.`,
      selected.map(row => row.acceptance)),
    section("humanApprovalPlan", "Human review", "All review decisions are pending.",
      ["Blueprint", "Paths", "Dependencies", "Validation design", "Risks", "Recovery"]),
    section("governancePlan", "Limitations", "Read-only planning. Generation and execution are disabled.",
      ["No files, installations or approvals.", ...limitations]),
    section("riskPlan", "Risks", "Review exposures before any implementation decision.", selected.map(row => row.risk)),
    section("rollbackPlan", "Recovery", "Human review only. No rollback is performed.", selected.map(row => row.recovery))
  ];
  const preview = createProjectGenerationBlueprintPreview({ title: `${name} blueprint`, metadata: planningMetadata, sections });
  return { ...preview, sections: orderedBy(sections, row => row.sectionType), intent, requirements: selected, limitations };
}

export type ProjectBlueprint = ReturnType<typeof createProjectBlueprintFromIntent>;
