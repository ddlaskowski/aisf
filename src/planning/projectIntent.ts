export const projectTemplates = {
  "node-cli": {
    features: ["csv-export", "json-export", "local-storage", "worklog", "worklog-cli"],
    languages: ["javascript", "typescript"],
    projectType: "cli"
  },
  "static-site": {
    features: ["contact-form", "gallery", "multilingual"],
    languages: ["html"],
    projectType: "web-app"
  }
} as const;

export type ProjectTemplate = keyof typeof projectTemplates;
export type ProjectFeature = (typeof projectTemplates)[ProjectTemplate]["features"][number];
export type ProjectLanguage = (typeof projectTemplates)[ProjectTemplate]["languages"][number];

export type ProjectIntent = {
  readonly name: string;
  readonly template: ProjectTemplate;
  readonly features: readonly ProjectFeature[];
  readonly language: ProjectLanguage;
  readonly testing: "standard" | "extended";
};

export type ProjectIntentIssue = {
  code: "missing-input" | "invalid-name" | "unsupported-template" | "invalid-features" | "unsupported-feature"
    | "incompatible-feature" | "duplicate-feature" | "unsupported-language" | "unsupported-testing"
    | "invalid-input" | "unknown-option" | "missing-value" | "conflicting-option";
  field: string;
  severity: "error" | "warning";
  message: string;
};

export type ProjectIntentValidationResult =
  | { ok: true; intent: ProjectIntent; issues: ProjectIntentIssue[] }
  | { ok: false; issues: ProjectIntentIssue[] };

export function intentError(code: ProjectIntentIssue["code"], field: string, message: string): ProjectIntentIssue {
  return { code, field, severity: "error", message };
}

const supportedFeatures = new Set<string>(Object.values(projectTemplates).flatMap(template => template.features));
const fields = new Set(["name", "template", "features", "language", "testing"]);
const control = /[\u0000-\u001f\u007f]/;

function identifier(value: unknown): string {
  if (typeof value !== "string" || control.test(value) || !/^[A-Za-z0-9 -]+$/.test(value)) return "";
  return value.trim().toLowerCase();
}

export function isReservedName(value: string): boolean {
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(value);
}

// The historical previews use host collation. Planning uses code-unit order
// for stable identifiers across hosts, including punctuation and mixed case.
export function orderedBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const left = key(a), right = key(b);
    return left < right ? -1 : left > right ? 1 : 0;
  });
}

export function normalizeProjectIntent(input: unknown): ProjectIntentValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)
    || ![null, Object.prototype].includes(Object.getPrototypeOf(input))) {
    return { ok: false, issues: [intentError("invalid-input", "intent", "Provide a structured project intent.")] };
  }
  const issues: ProjectIntentIssue[] = [];
  const values: Record<string, unknown> = Object.create(null);
  for (const [field, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(input))) {
    if (!fields.has(field) || !("value" in descriptor)) {
      issues.push(intentError("unknown-option", "intent", "Only name, template, features, language and testing are supported."));
    } else {
      values[field] = descriptor.value;
    }
  }

  const name = typeof values.name === "string" ? values.name.trim() : "";
  if (values.name === undefined || (typeof values.name === "string" && !name)) {
    issues.push(intentError("missing-input", "name", "A nonempty project name is required."));
  } else if (typeof values.name !== "string" || control.test(values.name) || name.length > 64
    || !/^[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*$/.test(name) || isReservedName(name)) {
    issues.push(intentError("invalid-name", "name",
      "Use a 1–64 character project identifier starting with a letter. Use ASCII letters, digits and internal hyphens or underscores. Paths and reserved device names are invalid."));
  }

  const key = identifier(values.template);
  const template = Object.hasOwn(projectTemplates, key) ? key as ProjectTemplate : undefined;
  if (values.template === undefined || (typeof values.template === "string" && !values.template.trim())) {
    issues.push(intentError("missing-input", "template", "A project template is required."));
  } else if (!template) {
    issues.push(intentError("unsupported-template", "template", "Choose node-cli or static-site."));
  }

  const features = new Set<ProjectFeature>();
  const duplicates = new Set<ProjectFeature>();
  const requested = values.features === undefined ? [] : values.features;
  if (!Array.isArray(requested)) {
    issues.push(intentError("invalid-features", "features", "Features must be an array of supported identifiers."));
  } else {
    for (const value of requested) {
      const feature = identifier(value);
      if (!supportedFeatures.has(feature)) {
        issues.push(intentError("unsupported-feature", "features",
          `Unsupported feature${/^[a-z0-9-]{1,48}$/.test(feature) ? " '" + feature + "'" : ""}. See project-plan --help.`));
        continue;
      }
      const known = feature as ProjectFeature;
      if (features.has(known)) duplicates.add(known);
      features.add(known);
    }
  }

  for (const feature of [...features].sort()) {
    if (template && !projectTemplates[template].features.some(item => item === feature)) {
      issues.push(intentError("incompatible-feature", "features",
        `Feature '${feature}' is incompatible with ${template}. Choose from ${projectTemplates[template].features.join(", ")}.`));
    }
    if (duplicates.has(feature)) issues.push({
      code: "duplicate-feature", field: "features", severity: "warning", message: `Repeated feature '${feature}' was included once.`
    });
  }

  const languages = template && projectTemplates[template].languages;
  const language = values.language === undefined ? languages?.[0] : languages?.find(item => item === identifier(values.language));
  if (languages && !language) {
    issues.push(intentError("unsupported-language", "language", `Choose ${languages.join(" or ")} for ${template}.`));
  }
  if (template === "node-cli" && features.has("worklog-cli") && !features.has("worklog")) {
    issues.push(intentError("incompatible-feature", "features", "Worklog CLI requires explicit selection of 'worklog'."));
  }
  if (template === "node-cli" && (features.has("worklog") || features.has("worklog-cli"))) {
    if (language === "typescript") {
      issues.push(intentError("incompatible-feature", "language", "Worklog requires JavaScript."));
    }
    for (const required of ["csv-export", "json-export"] as const) {
      if (!features.has(required)) {
        issues.push(intentError("incompatible-feature", "features", `Worklog requires explicit selection of '${required}'.`));
      }
    }
    if (features.has("local-storage")) {
      issues.push(intentError("incompatible-feature", "features", "Worklog is in memory only. Remove 'local-storage'."));
    }
  }
  const testing = values.testing === undefined ? "standard" : identifier(values.testing);
  if (testing !== "standard" && testing !== "extended") {
    issues.push(intentError("unsupported-testing", "testing", "Choose standard or extended testing."));
  }

  const sortedIssues = orderedBy(issues, issue => issue.message);
  if (!template || !language || (testing !== "standard" && testing !== "extended") || issues.some(issue => issue.severity === "error")) {
    return { ok: false, issues: sortedIssues };
  }
  return { ok: true, intent: { name, template, features: [...features].sort(), language, testing }, issues: sortedIssues };
}
