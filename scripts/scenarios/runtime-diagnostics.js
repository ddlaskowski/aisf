const assert = require("node:assert/strict");
const { check, previewCli } = require("./check");

const definitions = () => require("../../dist/governance/controlledRuntimeDiagnosticsPreview.js");
const models = () => require("../../dist/governance/controlledRuntimeModels.js").createControlledRuntimeModels();
const inspect = input => require("../../dist/governance/controlledRuntimeConsistency.js").inspectControlledRuntime(input);
const render = preview => require("../../dist/cli/previewCommands.js").renderRuntimeDiagnostics(preview);

function expectDefects(cases) {
  for (const [rule, change] of cases) {
    const input = models();
    change(input);
    const before = JSON.stringify(input);
    const { diagnostics } = inspect(input);
    const result = diagnostics.findings.find(item => item.findingId.includes(rule));
    assert.ok(result, `Missing ${rule} in ${JSON.stringify(diagnostics.findings)}`);
    assert.equal(result.kind, "structural");
    assert.ok(result.sourceModel && result.affectedIdentifier && result.explanation && result.recommendedCorrection);
    assert.equal(JSON.stringify(input), before, "Inspection changed a model");
    assert.deepEqual(inspect(input).diagnostics, diagnostics);
  }
}

const units = [
  check("runtime-diagnostics-composition", () => {
    const input = models();
    const view = inspect(input);
    assert.equal(view.models, input);
    assert.deepEqual(view.diagnostics.findings, []);
    assert.equal(view.diagnostics.summary.totalChecks, 10);
    assert.equal(view.diagnostics.readonlyContract.safePatchEngineOnly, true);
    assert.ok(view.models.contracts.designContract.summary.totalAllowed > 0);
    assert.ok(view.models.contracts.noExecutionGuarantees.length);
    assert.equal(view.diagnostics.models, undefined);
    const step = input.flow.steps[0];
    const role = step.componentId;
    step.componentId = "missing-component";
    const broken = inspect(input).diagnostics.findings;
    assert.equal(broken.length, 1);
    assert.equal(broken[0].affectedIdentifier, step.stepId);
    assert.match(broken[0].explanation, /missing-component/);
    step.componentId = role;
    assert.deepEqual(inspect(input).diagnostics.findings, []);
  }),
  check("runtime-diagnostics-empty-filter-and-order", () => {
    const d = definitions();
    const empty = d.createControlledRuntimeDiagnosticsPreview([], []);
    assert.equal(empty.summary.totalChecks, 0);
    assert.equal(empty.summary.structuralFindings, 0);
    const checks = d.createRuntimeDiagnosticChecks().reverse();
    checks[0].blockedReason = "Example missing input";
    const sample = { ...d.createRuntimeDiagnosticFinding("flow", "sample", "flow", "step", "Example", "Review."), kind: "example" };
    const critical = d.createRuntimeDiagnosticFinding("safety", "flag", "state", "flag", "Unsafe", "Correct.", "critical");
    const findings = [sample, critical];
    const preview = d.createControlledRuntimeDiagnosticsPreview(findings, checks);
    assert.deepEqual(preview, d.createControlledRuntimeDiagnosticsPreview([...findings].reverse(), [...checks].reverse()));
    assert.equal(findings[0], sample);
    assert.deepEqual(d.findRuntimeDiagnosticsByCategory(findings, "flow"), [sample]);
    assert.deepEqual(d.findRuntimeDiagnosticsBySeverity(findings, "critical"), [critical]);
    assert.deepEqual(d.findRuntimeDiagnosticsBySeverity(findings, "warning"), []);
    assert.deepEqual(d.findBlockedRuntimeDiagnosticChecks(checks), [checks[0]]);
    assert.equal(preview.summary.blockedChecks, 1);
    assert.equal(preview.summary.exampleFindings, 1);
    assert.equal(preview.summary.structuralFindings, 1);
    assert.equal(preview.summary.bySeverity.high, 0);
    assert.match(render(preview), /\[example\]/);
  }),
  check("runtime-diagnostics-reference-errors", () => expectDefects([
    ["duplicate-id:architecture.components", m => m.architecture.components.push(m.architecture.components[0])],
    ["unknown-dependency", m => m.architecture.components[0].dependencies.push("missing")],
    ["cycle", m => m.architecture.components[0].dependencies.push("audit")],
    ["missing-component", m => m.architecture.components.pop()],
    ["duplicate-id:components.entries", m => m.components.entries.push(m.components.entries[1])],
    ["unknown-dependency", m => m.components.entries[0].dependencies.push("missing")],
    ["cycle", m => m.components.entries[0].dependencies.push("planning")],
    ["duplicate-id:flow.steps", m => m.flow.steps.push(m.flow.steps[0])],
    ["unknown-dependency", m => m.flow.steps[0].requiredPreviousSteps.push("unknown")],
    ["missing-next", m => m.flow.steps[0].nextSteps.push("nowhere")],
    ["invalid-transition", m => m.flow.transitions[0].toStep = "missing"],
    ["invalid-transition", m => m.flow.transitions[1].fromStep = m.flow.transitions[1].toStep],
    ["invalid-transition", m => m.flow.transitions[0].toStep = m.flow.steps[3].stepId],
    ["invalid-policy", m => m.flow.transitions[0].transitionPolicy = "automatic"],
    ["missing-phase", m => m.architecture.phases.shift()],
    ["duplicate-reference", m => m.flow.steps[0].nextSteps.push(m.flow.steps[1].stepId)],
    ["invalid-policy:state", m => m.state.transitions[0].transitionPolicy = "automatic"],
    ["invalid-category:state", m => m.state.fields[0].category = "unrecognized"],
    ["invalid-category:events", m => m.events.events[0].category = "unrecognized"],
    ["unknown-field", m => m.state.snapshots[0].includedFields.push("wrong")],
    ["invalid-transition:state", m => m.state.transitions[0].fromState = "unknown"],
    ["invalid-phase", m => m.events.events[0].lifecycleMarkers[0].phase = "missing"],
    ["invalid-id:events.payloadFields", m => m.events.events[0].payloadFields[0].fieldId = "../x"],
    ["duplicate-id:events.payloadFields", m => m.events.events[0].payloadFields.push(m.events.events[0].payloadFields[0])],
    ["invalid-signal", m => m.observability.metrics[0].category = "unknown-signals"],
    ["invalid-signal", m => m.observability.logs[0].signalType = "trace"],
    ["invalid-signal", m => m.observability.metrics[0].category = "request-events"],
    ["blocked-definition", m => m.observability.traces[0].status = "blocked"],
    ["invalid-risk", m => m.components.entries[0].riskLevel = "unknown"]
  ])),
  check("runtime-diagnostics-safety-contradictions", () => expectDefects([
    ["flag.readonly", m => m.contracts.inputContract.fields[0].readonly = false],
    ["missing-boundary:approval:blueprintApproval", m => m.contracts.approvalBoundaryContract.boundaries.shift()],
    ["missing-boundary:output:rollbackPlanPreviewOutput", m => {
      const rows = m.contracts.outputContract.fields;
      rows.find(row => row.group === "rollbackPlanPreviewOutput").group = rows[0].group;
    }],
    ["section-count", m => m.contracts.sections[0].entryCount++],
    ["section-count", m => m.contracts.sections.pop()],
    ["invalid-output-policy", m => m.contracts.outputContract.fields[0].outputPolicy = "write"],
    ["invalid-input-policy", m => m.contracts.inputContract.fields[0].validationPolicy = "execute"],
    ["conflicting-action", m => m.components.entries[0].allowedOutputs.push("runtime execution")],
    ["conflicting-action", m => m.flow.steps[0].allowedInputs.push("project generation")],
    ["flag.fileWriteAllowed", m => delete m.components.fileWriteAllowed],
    ["flag.noFileWrite", m => m.contracts.outputContract.fields[0].noFileWrite = false],
    ["flag.previewOnly", m => m.architecture.metadata.previewOnly = false],
    ["flag.runtimeExecutionAllowed", m => m.architecture.runtimeExecutionAllowed = true],
    ["flag.noExecution", m => m.components.entries[0].noExecution = false],
    ["flag.executionAllowed", m => m.components.entries[0].executionAllowed = true],
    ["flag.noRouting", m => m.flow.transitions[0].noRouting = false],
    ["flag.noPersistence", m => m.state.fields[0].noPersistence = false],
    ["flag.persistencePolicy", m => m.state.fields[0].persistencePolicy = "persist"],
    ["state-writer", m => m.state.fields[0].allowedWriters.push("runtime")],
    ["flag.noEmission", m => m.events.events[0].lifecycleMarkers[0].noEmission = false],
    ["flag.eventBusEnabled", m => m.events.eventBusEnabled = true],
    ["flag.noCollection", m => m.observability.logs[0].noCollection = false],
    ["flag.traceEmissionAllowed", m => delete m.observability.traceEmissionAllowed],
    ["approval-input", m => m.contracts.inputContract.fields.find(f => f.group === "approvalPreferences").allowedValues.push("automatic")],
    ["invalid-default", m => m.contracts.inputContract.fields[0].defaultValue = "infer intent"],
    ["approval-boundary", m => m.contracts.approvalBoundaryContract.boundaries[0].approvalPolicy = "automatic"],
    ["flag.metricCollectionAllowed", m => m.observability.metricCollectionAllowed = true],
    ["flag.traceEmissionAllowed", m => m.observability.traceEmissionAllowed = true],
    ["flag.logWritingAllowed", m => m.observability.logWritingAllowed = true],
    ["flag.activationAllowed", m => m.contracts.runtimeBoundaryContract.boundaries[0].activationAllowed = true],
    ["flag.runtimeActivationEnabled", m => m.contracts.runtimeBoundaryContract.runtimeActivationEnabled = true],
    ["flag.policyEnforcementEnabled", m => m.contracts.policyEnforcementEnabled = true],
    ["flag.projectGenerationEnabled", m => m.flow.projectGenerationEnabled = true],
    ["flag.approvalPersistenceAllowed", m => m.contracts.approvalBoundaryContract.approvalPersistenceAllowed = true],
    ["mutation-boundary", m => m.contracts.mutationBoundaryContract.boundaries.find(b => b.group === "safePatchBoundary").safePatchRequired = false],
    ["mutation-boundary", m => m.contracts.mutationBoundaryContract.boundaries.find(b => b.group === "multiFileMutationBoundary").mutationPolicy = "preview-only"],
    ["conflicting-action", m => m.contracts.mutationBoundaryContract.boundaries[0].allowed.push("file creation")],
    ["missing-boundary", m => m.contracts.mutationBoundaryContract.boundaries.pop()],
    ["approval-boundary", m => m.contracts.approvalBoundaryContract.boundaries[0].autoApprovalAllowed = true],
    ["approval-boundary", m => m.contracts.approvalBoundaryContract.boundaries[0].manualApprovalRequired = false],
    ["transition-gate", m => m.flow.transitions[4].approvalRequired = false],
    ["missing-review", m => m.flow.steps[5].approvalRequired = false],
    ["phase-gate", m => m.architecture.phases[4].requiresHumanApproval = false],
    ["state-gate", m => m.state.transitions[2].transitionPolicy = "preview-only"]
  ]))
];

const rendering = check("runtime-diagnostics-rendering", () => {
  const output = render(inspect().diagnostics);
  assert.match(output, /No live runtime diagnostics/);
  assert.match(output, /Findings:\n  none/);
  assert.match(output, /Project generation and execution are disabled/);
});

const cli = [
  check("runtime-diagnostics-cli", () => {
    const args = ["controlled-runtime-diagnostics"];
    assert.equal(previewCli(args), render(inspect().diagnostics) + "\n");
    const output = previewCli([...args, "--json"]);
    assert.equal(output, previewCli([...args, "--json"]));
    const data = JSON.parse(output);
    assert.deepEqual(data, JSON.parse(JSON.stringify(inspect().diagnostics)));
    assert.ok(data.readonly && data.previewOnly && data.stdoutOnly);
    for (const key of ["runtimeActivationAllowed", "runtimeRoutingAllowed", "runtimePersistenceAllowed", "runtimeExecutionAllowed",
      "fileWriteAllowed", "telemetryCollectionAllowed", "eventEmissionAllowed", "projectGenerationEnabled"]) assert.equal(data[key], false);
  }),
  check("runtime-diagnostics-help", () => {
    assert.match(previewCli(["controlled-runtime-diagnostics", "--help"]), /stdout-only/);
    assert.ok(JSON.parse(previewCli(["controlled-runtime-diagnostics", "--json", "--run"], 1)).error);
  })
];

module.exports = { units, rendering, cli, all: [...units, rendering, ...cli] };
