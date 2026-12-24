import { createReadonlyGovernanceArtifact } from "./governanceArtifactFactory.js";
import {
  CONTROLLED_EVENTS_DISABLED, CONTROLLED_GENERATION_DISABLED,
  CONTROLLED_OBSERVABILITY_DISABLED, CONTROLLED_RUNTIME_DISABLED
} from "./governanceInvariants.js";
import { GOVERNANCE_SEVERITIES, type GovernanceSeverity } from "./governanceStatus.js";

const descriptions = {
  architecture: "Check component types, lifecycle phases and architecture dependencies.",
  components: "Resolve contract roles and detect missing or cyclic dependencies.",
  flow: "Match flow steps, prerequisites and transitions to their component contracts.",
  state: "Resolve snapshot fields and state transition endpoints.",
  events: "Check payload identifiers and lifecycle markers against event categories.",
  observability: "Check signal identifiers, kinds and corresponding event categories.",
  contracts: "Check contract groups and conflicting allowed and forbidden actions.",
  approvals: "Verify human review boundaries at approval and generation handoffs.",
  risks: "Identify blocked definitions and invalid risk classifications.",
  safety: "Check read-only, no-execution and mutation restrictions across the previews."
};

export type ControlledRuntimeDiagnosticCategory = keyof typeof descriptions;

export type ControlledRuntimeDiagnosticCheck = {
  checkId: string;
  category: ControlledRuntimeDiagnosticCategory;
  description: string;
  blockedReason: string | null;
};

export type ControlledRuntimeDiagnosticFinding = {
  findingId: string;
  kind: "structural" | "example";
  category: ControlledRuntimeDiagnosticCategory;
  severity: GovernanceSeverity;
  sourceModel: string;
  affectedIdentifier: string;
  explanation: string;
  recommendedCorrection: string;
};

export type ControlledRuntimeDiagnosticSummary = {
  totalChecks: number;
  blockedChecks: number;
  structuralFindings: number;
  exampleFindings: number;
  bySeverity: Record<GovernanceSeverity, number>;
};

export function createRuntimeDiagnosticChecks(): ControlledRuntimeDiagnosticCheck[] {
  return (Object.keys(descriptions) as ControlledRuntimeDiagnosticCategory[]).sort().map(category => ({
    checkId: `definition-${category}`, category, description: descriptions[category], blockedReason: null
  }));
}

export function createRuntimeDiagnosticFinding(
  category: ControlledRuntimeDiagnosticCategory, rule: string, sourceModel: string, affectedIdentifier: string,
  explanation: string, recommendedCorrection: string, severity: GovernanceSeverity = "high"
): ControlledRuntimeDiagnosticFinding {
  return {
    findingId: [category, rule, sourceModel, affectedIdentifier].join(":"),
    kind: "structural", category, severity, sourceModel, affectedIdentifier, explanation, recommendedCorrection
  };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortRuntimeDiagnosticChecks(checks: readonly ControlledRuntimeDiagnosticCheck[]) {
  return [...checks].sort((a, b) => compare(a.checkId, b.checkId));
}

export function sortRuntimeDiagnosticFindings(findings: readonly ControlledRuntimeDiagnosticFinding[]) {
  return [...findings].sort((a, b) =>
    GOVERNANCE_SEVERITIES.indexOf(b.severity) - GOVERNANCE_SEVERITIES.indexOf(a.severity)
    || compare(a.findingId, b.findingId) || compare(a.explanation, b.explanation));
}

export function findRuntimeDiagnosticsByCategory(
  findings: readonly ControlledRuntimeDiagnosticFinding[], category: ControlledRuntimeDiagnosticCategory
) {
  return sortRuntimeDiagnosticFindings(findings.filter(item => item.category === category));
}

export function findRuntimeDiagnosticsBySeverity(
  findings: readonly ControlledRuntimeDiagnosticFinding[], severity: GovernanceSeverity
) {
  return sortRuntimeDiagnosticFindings(findings.filter(item => item.severity === severity));
}

export function findBlockedRuntimeDiagnosticChecks(checks: readonly ControlledRuntimeDiagnosticCheck[]) {
  return sortRuntimeDiagnosticChecks(checks.filter(check => check.blockedReason !== null));
}

export function summarizeRuntimeDiagnostics(
  checks: readonly ControlledRuntimeDiagnosticCheck[], findings: readonly ControlledRuntimeDiagnosticFinding[]
): ControlledRuntimeDiagnosticSummary {
  const structural = findings.filter(finding => finding.kind === "structural");
  const bySeverity = { info: 0, warning: 0, high: 0, critical: 0 };
  for (const finding of structural) bySeverity[finding.severity]++;
  return {
    totalChecks: checks.length, blockedChecks: findBlockedRuntimeDiagnosticChecks(checks).length,
    structuralFindings: structural.length, exampleFindings: findings.length - structural.length, bySeverity
  };
}

export function createControlledRuntimeDiagnosticsPreview(
  findings: readonly ControlledRuntimeDiagnosticFinding[],
  checks: readonly ControlledRuntimeDiagnosticCheck[] = createRuntimeDiagnosticChecks()
) {
  const summary = summarizeRuntimeDiagnostics(checks, findings);
  const artifact = createReadonlyGovernanceArtifact({
    artifactType: "preview",
    summary: "Static inspection of in-memory definitions. No live runtime diagnostics or telemetry.",
    metadata: { version: "v13.6", source: "controlled-runtime-diagnostics", command: "governance controlled-runtime-diagnostics" }
  });
  return {
    schemaVersion: 1, title: "Controlled Runtime Diagnostics Preview", metadata: artifact.metadata,
    readonly: true, previewOnly: true, stdoutOnly: true, readonlyContract: artifact.readonlyContract,
    ...CONTROLLED_RUNTIME_DISABLED, ...CONTROLLED_GENERATION_DISABLED,
    ...CONTROLLED_EVENTS_DISABLED, ...CONTROLLED_OBSERVABILITY_DISABLED,
    scope: artifact.summary, checks: sortRuntimeDiagnosticChecks(checks), findings: sortRuntimeDiagnosticFindings(findings),
    summary
  } as const;
}

export type ControlledRuntimeDiagnosticsPreview = ReturnType<typeof createControlledRuntimeDiagnosticsPreview>;
