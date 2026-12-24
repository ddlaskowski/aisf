import type { ControlledRuntimeArchitectureComponentType, ControlledRuntimeArchitecturePhaseType } from "./controlledRuntimeArchitecturePreview.js";
import type { ControlledRuntimeComponentRole } from "./controlledRuntimeComponentContract.js";
import { runtimeSignalCategories } from "./controlledRuntimeObservabilityPreview.js";
import { runtimeStateCategories } from "./controlledRuntimeStateModelPreview.js";
import { runtimeEventCategories } from "./controlledRuntimeEventModelPreview.js";
import { requiresManualHandoff, type ControlledRuntimeFlowPhase } from "./controlledRuntimeFlowPreview.js";
import {
  createControlledRuntimeDiagnosticsPreview, createRuntimeDiagnosticFinding as finding,
  sortRuntimeDiagnosticFindings, type ControlledRuntimeDiagnosticCategory as Category,
  type ControlledRuntimeDiagnosticFinding as Finding
} from "./controlledRuntimeDiagnosticsPreview.js";
import { createControlledRuntimeModels, type ControlledRuntimeModels } from "./controlledRuntimeModels.js";
import { validateControlledRuntimeSafety } from "./controlledRuntimeSafety.js";

// v13.0 groups two roles under governance validation. Audit and completion
// are distinct flow steps for a single architecture phase.
const architectureTypes: Record<ControlledRuntimeComponentRole, ControlledRuntimeArchitectureComponentType> = {
  "input-intake": "input-intake", "contract-validation": "governance-validation",
  "governance-review": "governance-validation", planning: "planning", approval: "approval",
  "generation-preview": "generation", "validation-preview": "validation", review: "review", export: "export", audit: "audit"
};

const phases: Record<ControlledRuntimeFlowPhase, [ControlledRuntimeArchitecturePhaseType, ControlledRuntimeComponentRole]> = {
  "request-intake": ["request-intake", "input-intake"],
  "contract-validation": ["contract-validation", "contract-validation"],
  "governance-review": ["governance-review", "governance-review"],
  "plan-bundle-review": ["plan-creation", "planning"],
  "human-approval-check": ["human-approval", "approval"],
  "generation-preview": ["generation", "generation-preview"],
  "validation-preview": ["validation", "validation-preview"],
  "review-pack-preview": ["review", "review"],
  "export-preview": ["export", "export"],
  "audit-preview": ["completion", "audit"],
  "completion-preview": ["completion", "audit"]
};

function identifiers(out: Finding[], category: Category, source: string, ids: string[]) {
  const seen = new Set<string>();
  if (!ids.length) out.push(finding(category, "empty", source, source,
    "The definition list is empty.", "Supply the referenced definitions before reviewing relationships."));
  for (const id of ids) {
    if (typeof id !== "string" || !/^[a-zA-Z][a-zA-Z0-9._-]*$/.test(id)) {
      out.push(finding(category, "invalid-id", source, id || "(empty)",
        "Invalid definition identifier.", "Start with a letter and use only letters, digits, dot, underscore or hyphen."));
    }
    if (seen.has(id)) out.push(finding(category, "duplicate-id", source, id,
      `Duplicate identifier '${id}'.`, "Use a unique identifier and update its references."));
    seen.add(id);
  }
  return seen;
}

function checkGraph(out: Finding[], category: Category, source: string, graph: Map<string, string[]>) {
  const complete = new Set<string>();
  const path = new Set<string>();
  function visit(id: string) {
    if (complete.has(id)) return;
    path.add(id);
    for (const ref of [...graph.get(id) ?? []].sort()) {
      if (!graph.has(ref)) out.push(finding(category, `unknown-dependency.${ref}`, source, id,
        `'${id}' depends on unknown '${ref}'.`, "Use a declared dependency in this model."));
      else if (path.has(ref)) out.push(finding(category, `cycle.${ref}`, source, id,
        `The edge from '${id}' to '${ref}' closes a cycle.`, "Remove the circular dependency."));
      else visit(ref);
    }
    path.delete(id);
    complete.add(id);
  }
  for (const id of [...graph.keys()].sort()) visit(id);
}

function checkComponents({ architecture, components }: ControlledRuntimeModels, out: Finding[]) {
  identifiers(out, "architecture", "architecture.components", architecture.components.map(row => row.id));
  const types = identifiers(out, "architecture", "architecture.componentType", architecture.components.map(row => row.componentType));
  identifiers(out, "architecture", "architecture.phases", architecture.phases.map(row => row.id));
  identifiers(out, "architecture", "architecture.phaseType", architecture.phases.map(row => row.phaseType));
  checkGraph(out, "architecture", "architecture.components", new Map(architecture.components.map(c => [c.componentType, c.dependencies])));
  identifiers(out, "components", "components.entries", components.entries.map(row => row.componentId));
  identifiers(out, "components", "components.role", components.entries.map(row => row.role));
  checkGraph(out, "components", "components.entries", new Map(components.entries.map(row => [row.role, row.dependencies])));
  for (const row of components.entries) {
    if (!types.has(architectureTypes[row.role])) out.push(finding("architecture", "missing-component", "components", row.componentId,
      `No architecture component covers role '${row.role}'.`, "Restore the matching component type or correct the contract role."));
  }
}

const previewTransitionPolicies = ["preview-only", "manual-approval-required", "blocked", "not-applicable"];

function checkFlow({ architecture, components, flow }: ControlledRuntimeModels, out: Finding[]) {
  const roles = new Set<string>(components.entries.map(row => row.role));
  const steps = new Map(flow.steps.map(row => [row.stepId, row]));
  identifiers(out, "flow", "flow.steps", flow.steps.map(row => row.stepId));
  identifiers(out, "flow", "flow.transitions", flow.transitions.map(row => row.transitionId));
  checkGraph(out, "flow", "flow.requiredPreviousSteps", new Map(flow.steps.map(s => [s.stepId, s.requiredPreviousSteps])));
  const edges = new Set<string>();
  for (const edge of flow.transitions) {
    const { transitionId: id, fromStep, toStep } = edge;
    const from = steps.get(fromStep), to = steps.get(toStep);
    const key = `${fromStep}>${toStep}`;
    if (!from || !to || from === to || edges.has(key) || !from.nextSteps.includes(toStep) || !to.requiredPreviousSteps.includes(fromStep)) {
      out.push(finding("flow", "invalid-transition", "flow.transitions", id,
        `'${fromStep}' to '${toStep}' must be a unique, non-reflexive edge declared by both steps.`,
        "Align the endpoints, next steps and required previous steps."));
    }
    edges.add(key);
    if (!previewTransitionPolicies.includes(edge.transitionPolicy)) {
      out.push(finding("flow", "invalid-policy", "flow.transitions", id,
        `Unknown transition policy '${edge.transitionPolicy}'.`, "Choose a defined non-executing transition policy."));
    }
    // A review within a step is distinct from a manual gate on the incoming edge.
    if (edge.approvalRequired !== (edge.transitionPolicy === "manual-approval-required")
      || (edge.approvalRequired && !to?.approvalRequired)
      || (to && requiresManualHandoff(to.phase) && !edge.approvalRequired)) {
      out.push(finding("approvals", "transition-gate", "flow.transitions", id,
        "Transition and destination disagree on the manual review gate.", "Require manual approval consistently on protected handoffs.", "critical"));
    }
  }
  for (const step of flow.steps) {
    const { stepId: id, componentId, phase } = step;
    const [phaseType, role] = Object.hasOwn(phases, phase) ? phases[phase] : [];
    const definition = architecture.phases.find(row => row.phaseType === phaseType);
    if (!roles.has(componentId) || role !== componentId) out.push(finding("flow", "unknown-component", "flow.steps", id,
      `'${componentId}' is not a matching component role for '${phase}'.`, `Reference the declared '${role ?? "component"}' contract.`));
    if (!definition) out.push(finding("flow", "missing-phase", "flow.steps", id,
      `No architecture phase matches '${phase}'.`, "Restore the corresponding lifecycle phase."));
    if (!step.approvalRequired && (step.status === "approval-required" || (definition?.requiresHumanApproval && phase !== "audit-preview")
      || phase === "human-approval-check" || phase === "generation-preview")) {
      out.push(finding("approvals", "missing-review", "flow.steps", id,
        "A required human review is missing from this step.", "Restore approvalRequired without executing an approval.", "critical"));
    }
    if (new Set(step.nextSteps).size !== step.nextSteps.length
      || new Set(step.requiredPreviousSteps).size !== step.requiredPreviousSteps.length) {
      out.push(finding("flow", "duplicate-reference", "flow.steps", id,
        "A next step or prerequisite is listed twice.", "Keep one reference for each handoff."));
    }
    for (const next of step.nextSteps) {
      if (!steps.has(next) || !edges.has(`${id}>${next}`)) out.push(finding("flow", `missing-next.${next}`, "flow.steps", id,
        `No matching transition to '${next}'.`, "Declare the next step and matching transition."));
    }
    for (const previous of step.requiredPreviousSteps) {
      if (steps.has(previous) && !edges.has(`${previous}>${id}`)) out.push(finding("flow", `missing-previous.${previous}`, "flow.steps", id,
        `No transition from prerequisite '${previous}'.`, "Add the missing handoff or fix the prerequisite."));
    }
  }
}

function checkState({ state }: ControlledRuntimeModels, out: Finding[]) {
  const fields = identifiers(out, "state", "state.fields", state.fields.map(row => row.fieldId));
  const states = new Set(state.fields.map(row => row.category));
  for (const field of state.fields) {
    if (!runtimeStateCategories.includes(field.category)) out.push(finding("state", "invalid-category", "state.fields", field.fieldId,
      "Unknown state category.", "Choose a declared state category."));
  }
  identifiers(out, "state", "state.snapshots", state.snapshots.map(row => row.snapshotId));
  identifiers(out, "state", "state.transitions", state.transitions.map(row => row.transitionId));
  for (const snapshot of state.snapshots) {
    if (!states.has(snapshot.category) || !snapshot.includedFields.length) out.push(finding("state", "invalid-snapshot", "state.snapshots", snapshot.snapshotId,
      "Snapshot lacks a known state or field list.", "Specify an existing category and at least one field."));
    for (const field of snapshot.includedFields) {
      if (!fields.has(field)) out.push(finding("state", `unknown-field.${field}`, "state.snapshots", snapshot.snapshotId,
        `Snapshot references unknown field '${field}'.`, "Reference a declared state field ID."));
    }
  }
  for (const transition of state.transitions) {
    const { fromState, toState, transitionId } = transition;
    if (!states.has(fromState) || !states.has(toState) || fromState === toState) out.push(finding("state", "invalid-transition", "state.transitions", transitionId,
      `Unknown or identical state endpoints '${fromState}' and '${toState}'.`, "Use two different declared state categories."));
    if (transition.transitionPolicy !== "no-persistence" && !previewTransitionPolicies.includes(transition.transitionPolicy)) {
      out.push(finding("state", "invalid-policy", "state.transitions", transitionId,
        "The transition policy is outside the state model.", "Select a defined non-persisting transition policy."));
    }
    if ((fromState === "approvalState" || toState === "approvalState") && transition.transitionPolicy !== "manual-approval-required") {
      out.push(finding("approvals", "state-gate", "state.transitions", transitionId,
        "Approval state handoff lacks a manual gate.", "Restore the manual approval policy.", "critical"));
    }
  }
}

function checkEventsAndSignals({ events, observability }: ControlledRuntimeModels, out: Finding[]) {
  const categories = new Set<string>(events.events.map(event => event.category));
  identifiers(out, "events", "events", events.events.map(row => row.eventId));
  identifiers(out, "events", "events.payloadFields", events.events.flatMap(event => event.payloadFields.map(field => field.fieldId)));
  identifiers(out, "events", "events.lifecycleMarkers", events.events.flatMap(event => event.lifecycleMarkers.map(marker => marker.markerId)));
  for (const event of events.events) {
    if (!runtimeEventCategories.includes(event.category)) out.push(finding("events", "invalid-category", "events", event.eventId,
      "Unknown event category.", "Choose a declared event category."));
    if (!event.payloadFields.length || !event.lifecycleMarkers.length) out.push(finding("events", "incomplete-event", "events", event.eventId,
      "An event has no payload fields or lifecycle markers.", "Describe its fields and phase without emitting an event."));
    for (const marker of event.lifecycleMarkers) {
      // v13.4 uses event categories, not flow step IDs, as marker phases.
      if (!categories.has(marker.phase) || marker.phase !== event.category) out.push(finding("events", "invalid-phase", "events.lifecycleMarkers", marker.markerId,
        `Marker phase '${marker.phase}' does not match '${event.category}'.`, "Reference the parent event category."));
    }
  }
  const groups = [
    ["metric", observability.metrics], ["log", observability.logs], ["trace", observability.traces],
    ["health", observability.healthSignals], ["audit", observability.auditSignals]
  ] as const;
  const ids: string[] = [];
  for (const [type, signals] of groups) {
    for (const signal of signals) {
      ids.push(signal.signalId);
      // Signals carry a category, not a live source or an individual event ID.
      const source = signal.category === "intake-signals" ? "request-events" : String(signal.category).replace(/-signals$/, "-events");
      if (!runtimeSignalCategories.includes(signal.category) || !categories.has(source)
        || (signal.signalType !== type && !(type === "audit" && signal.signalType === "diagnostic"))) {
        out.push(finding("observability", "invalid-signal", "observability", signal.signalId,
          `'${signal.category}' must correspond to '${source}' and use the correct signal kind.`,
          "Check the category against the event model and the signal group."));
      }
    }
  }
  identifiers(out, "observability", "observability.signals", ids);
}

export function validateControlledRuntimeConsistency(models: ControlledRuntimeModels): Finding[] {
  const out: Finding[] = [];
  checkComponents(models, out);
  checkFlow(models, out);
  checkState(models, out);
  checkEventsAndSignals(models, out);
  return sortRuntimeDiagnosticFindings([...out, ...validateControlledRuntimeSafety(models)]);
}

export function inspectControlledRuntime(models = createControlledRuntimeModels()) {
  const findings = validateControlledRuntimeConsistency(models);
  return { models, diagnostics: createControlledRuntimeDiagnosticsPreview(findings) };
}
