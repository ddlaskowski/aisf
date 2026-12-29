import {
  createDependencyPlanEntry, createProjectGenerationDependencyPlanPreview,
  type ProjectGenerationDependencyType
} from "../governance/projectGenerationDependencyPlanPreview.js";
import { orderedBy } from "./projectIntent.js";
import { planningMetadata, type ProjectBlueprint, type RequirementId } from "./projectBlueprint.js";

type Capability = {
  name: string;
  type: ProjectGenerationDependencyType;
  purpose: string;
  package?: true;
};

const recordStream: Capability = { name: "node:stream", type: "runtime", purpose: "Write exported records incrementally with backpressure." };
const recordJson: Capability = { name: "JSON", type: "runtime", purpose: "Encode and decode structured records with the platform JSON API." };

const capabilities: Record<RequirementId, Capability[]> = {
  "node-cli": [
    { name: "node:util", type: "runtime", purpose: "Parse command options with the Node platform." },
    { name: "node:test", type: "test", purpose: "Check CLI behavior with the built-in test runner." }
  ],
  "csv-export": [recordStream],
  "json-export": [
    recordStream,
    recordJson
  ],
  worklog: [{ name: "Map", type: "runtime", purpose: "Keep each session’s entries in insertion order and group minutes by exact date and project." }],
  "worklog-cli": [recordJson],
  "local-storage": [
    { name: "node:fs/promises", type: "runtime", purpose: "Isolate future local data access behind an adapter." },
    recordJson
  ],
  "static-site": [
    { name: "HTML", type: "runtime", purpose: "Provide semantic content, navigation and native keyboard access." },
    { name: "CSS", type: "runtime", purpose: "Support responsive layouts and visible focus." }
  ],
  gallery: [{ name: "CSS Grid", type: "runtime", purpose: "Reflow image figures without a gallery framework." }],
  "contact-form": [{ name: "HTML forms", type: "runtime", purpose: "Describe labelled controls with submission disabled." }],
  multilingual: [{ name: "Intl", type: "runtime", purpose: "Use browser locale conventions with reviewed local translations." }]
};

const typescript: Capability[] = [
  { name: "typescript", type: "build", purpose: "Review compilation and static type checks.", package: true },
  { name: "@types/node", type: "development", purpose: "Supply type declarations compatible with the reviewed Node version.", package: true }
];

export function createDependencyPlanFromBlueprint({ intent, requirements }: ProjectBlueprint) {
  const selected = new Map<string, { capability: Capability; requiredBy: RequirementId[] }>();
  for (const { id } of requirements) {
    let items = capabilities[id];
    if (id === "node-cli" && intent.features.includes("worklog-cli")) {
      items = [
        { name: "node:buffer", type: "runtime", purpose: "Measure the UTF-8 byte length of each Worklog reply before sending it." },
        ...items.filter(item => item.name !== "node:util")
      ];
    } else if (id === "node-cli" && intent.language === "typescript") {
      items = [...items, ...typescript];
    }
    for (const capability of items) {
      const current = selected.get(capability.name);
      if (current) current.requiredBy.push(id);
      else selected.set(capability.name, { capability, requiredBy: [id] });
    }
  }
  const entries = orderedBy([...selected.values()], row => row.capability.name).map(({ capability, requiredBy }) => {
    return {
      ...createDependencyPlanEntry({
        packageName: capability.name, purpose: capability.purpose, dependencyType: capability.type,
        requiredBy, requiresApproval: true, riskLevel: capability.package ? "medium" : "low",
        installationPolicy: "no-install", versionPolicy: capability.package ? "manual-review-required" : "unspecified"
      }),
      kind: capability.package ? "package" : "platform",
      requiredBy: [...requiredBy].sort(), relatedFeatures: requiredBy.filter(id => id !== intent.template).sort()
    };
  });
  const preview = createProjectGenerationDependencyPlanPreview({
    title: `${intent.name} dependency plan`, metadata: planningMetadata, entries
  });
  return { ...preview, entries };
}
