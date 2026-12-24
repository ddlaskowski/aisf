import type { ControlledProjectGenerationApprovalBoundaryContract, ControlledProjectGenerationApprovalGroup } from "../governance/controlledProjectGenerationApprovalBoundaryContract.js";
import {
  createApprovalGate, createProjectGenerationApprovalPlanPreview, type ProjectGenerationApprovalGateType
} from "../governance/projectGenerationApprovalPlanPreview.js";
import type { ProjectGenerationDependencyPlanPreview } from "../governance/projectGenerationDependencyPlanPreview.js";
import type { ProjectGenerationFilePlanPreview } from "../governance/projectGenerationFilePlanPreview.js";
import { createProjectGenerationRiskPlanPreview, createRiskEntry } from "../governance/projectGenerationRiskPlanPreview.js";
import { createProjectGenerationRollbackPlanPreview, createRollbackStep } from "../governance/projectGenerationRollbackPlanPreview.js";
import { createProjectGenerationValidationPlanPreview, createValidationPlanCheck } from "../governance/projectGenerationValidationPlanPreview.js";
import { orderedBy } from "./projectIntent.js";
import { planningMetadata, type ProjectBlueprint } from "./projectBlueprint.js";

function validation(blueprint: ProjectBlueprint) {
  const { intent, requirements } = blueprint;
  const cli = intent.template === "node-cli";
  const checks = requirements.map(row => createValidationPlanCheck({
    checkId: `check-${row.id}`, checkType: cli ? "test" : "manual-review",
    commandPreview: cli ? "node --test" : "Manual browser review",
    purpose: row.functional, expectedSignal: row.acceptance, requiredBy: [row.id],
    riskLevel: row.severity, requiresApproval: true, executionPolicy: "no-execute"
  }));
  if (intent.language === "typescript") checks.push(createValidationPlanCheck({
    checkId: "check-types", checkType: "typecheck", commandPreview: "tsc --noEmit",
    purpose: "Review type compatibility for the CLI and its tests.", requiredBy: ["tsconfig.json"],
    expectedSignal: "The proposed strict configuration reports no type errors.",
    riskLevel: "medium", requiresApproval: true, executionPolicy: "no-execute"
  }));
  if (intent.testing === "extended") checks.push(createValidationPlanCheck({
    checkId: "check-extended", checkType: cli ? "test" : "manual-review", commandPreview: cli ? "node --test" : "Manual browser matrix",
    purpose: cli ? "Review boundary cases for every requested command." : "Review compatibility and progressive enhancement.",
    expectedSignal: cli ? "Large inputs, conflicting options and interrupted writes fail predictably without silent data loss."
      : "Core navigation works in different browsers at high zoom and with scripting disabled.",
    requiredBy: requirements.map(row => row.id), riskLevel: "medium", requiresApproval: true, executionPolicy: "no-execute"
  }));
  for (const check of checks) check.requiredBy.sort();
  const preview = createProjectGenerationValidationPlanPreview({ title: `${intent.name} validation plan`, metadata: planningMetadata, checks });
  return { ...preview, checks: orderedBy(checks, row => row.checkId) };
}

export function createProjectReviews(
  blueprint: ProjectBlueprint, files: ProjectGenerationFilePlanPreview, dependencies: ProjectGenerationDependencyPlanPreview,
  approvals: ControlledProjectGenerationApprovalBoundaryContract
) {
  const { intent, requirements } = blueprint;
  const validationPlan = validation(blueprint);
  const risks = requirements.map(row => createRiskEntry({
    riskId: `risk-${row.id}`, riskType: row.id === intent.template ? "architecture" : "validation",
    title: `${intent.name} / ${row.id}`, description: row.risk, affectedPlan: row.id === intent.template ? "blueprint" : "validation-plan",
    severity: row.severity, likelihood: "possible", riskStatus: "requires-review", mitigationPolicy: "manual-review-required",
    requiresHumanApproval: true, recommendations: [row.mitigation]
  }));
  const steps = requirements.map(row => createRollbackStep({
    stepId: `recover-${row.id}`, stepType: "manual-recovery-review", title: `${intent.name} / ${row.id}`,
    description: row.recovery, appliesTo: "file-plan", rollbackPolicy: "manual-approval-required", recoveryPolicy: "manual-review-required",
    executionStatus: "not-executed", riskLevel: row.severity, requiresHumanApproval: true
  }));
  if (intent.language === "typescript") {
    risks.push(createRiskEntry({
      riskId: "risk-toolchain", riskType: "dependency", title: "Compiler compatibility",
      description: "Incompatible Node declarations and compiler versions can produce unreliable builds.",
      affectedPlan: "dependency-plan", severity: "medium", likelihood: "possible", riskStatus: "requires-review",
      mitigationPolicy: "manual-review-required", requiresHumanApproval: true,
      recommendations: ["Review a supported compiler, Node version and declaration set together."]
    }));
    steps.push(createRollbackStep({
      stepId: "recover-toolchain", stepType: "dependency-revert-preview", title: "Compiler recovery review",
      description: "Review the previous compiler, type declarations and configuration as one compatible set.",
      appliesTo: "dependency-plan", rollbackPolicy: "manual-approval-required", recoveryPolicy: "manual-review-required",
      executionStatus: "not-executed", riskLevel: "medium", requiresHumanApproval: true
    }));
  }
  const riskPlan = createProjectGenerationRiskPlanPreview({ title: `${intent.name} risk plan`, metadata: planningMetadata, risks });
  const rollbackPlan = createProjectGenerationRollbackPlanPreview({ title: `${intent.name} rollback plan`, metadata: planningMetadata, steps });

  function gate(group: ControlledProjectGenerationApprovalGroup, type: ProjectGenerationApprovalGateType, purpose: string, requiredFor: string[]) {
    const boundary = approvals.boundaries.find(row => row.group === group);
    if (!boundary) throw new Error(`Missing approval boundary: ${group}`);
    return createApprovalGate({
      gateId: boundary.boundaryId, gateType: type, title: boundary.title, purpose, requiredFor, riskLevel: boundary.riskLevel,
      approvalPolicy: "manual-approval-required", decisionStatus: "pending-preview", requiresHumanApproval: true
    });
  }
  const gates = [
    gate("blueprintApproval", "blueprint-review", `Confirm ${intent.name} scope and acceptance criteria.`, requirements.map(row => row.id)),
    gate("filePlanApproval", "file-plan-review", "Review paths, roles and dependencies without creating files.", files.entries.map(row => row.plannedPath)),
    gate("dependencyPlanApproval", "dependency-plan-review", "Confirm platform support and review any toolchain choices.", dependencies.entries.map(row => row.packageName)),
    gate("validationPlanApproval", "validation-plan-review", "Review proposed checks and expected results without running them.", validationPlan.checks.map(row => row.checkId)),
    gate("riskPlanApproval", "risk-review", "Review each risk and its proposed mitigation.", risks.map(row => row.riskId)),
    gate("rollbackPlanApproval", "manual-approval", "Confirm recovery assumptions and ownership.", steps.map(row => row.stepId))
  ];
  const approvalPlan = createProjectGenerationApprovalPlanPreview({ title: `${intent.name} approval plan`, metadata: planningMetadata, gates });
  for (const gate of gates) gate.requiredFor.sort();
  return {
    validationPlan,
    approvalPlan: { ...approvalPlan, gates: orderedBy(gates, row => row.gateId) },
    riskPlan: { ...riskPlan, risks: orderedBy(risks, row => row.riskId) },
    rollbackPlan: { ...rollbackPlan, steps: orderedBy(steps, row => row.stepId) }
  };
}
