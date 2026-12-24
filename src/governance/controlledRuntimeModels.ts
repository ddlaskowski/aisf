import { createControlledProjectGenerationContractBundle } from "./controlledProjectGenerationContractBundle.js";
import { createControlledRuntimeArchitecturePreview } from "./controlledRuntimeArchitecturePreview.js";
import { createControlledRuntimeComponentContract } from "./controlledRuntimeComponentContract.js";
import { createControlledRuntimeFlowPreview } from "./controlledRuntimeFlowPreview.js";
import { createControlledRuntimeStateModelPreview } from "./controlledRuntimeStateModelPreview.js";
import { createControlledRuntimeEventModelPreview } from "./controlledRuntimeEventModelPreview.js";
import { createControlledRuntimeObservabilityPreview } from "./controlledRuntimeObservabilityPreview.js";

function preview(version: string, command: string, title: string) {
  return {
    title,
    metadata: {
      version,
      source: `${command}-cli-preview`,
      command: `governance ${command}`,
      readonly: true,
      previewOnly: true
    }
  };
}

// Individual CLI commands and composition must describe the same defaults.
export function buildControlledProjectGenerationContractBundlePreview() {
  return createControlledProjectGenerationContractBundle(preview(
    "v12.6", "controlled-project-generation-contract-bundle", "Controlled Project Generation Contract Bundle"
  ));
}

export function buildControlledRuntimeArchitecturePreview() {
  return createControlledRuntimeArchitecturePreview(preview(
    "v13.0", "controlled-runtime-architecture", "Controlled Runtime Architecture Preview"
  ));
}

export function buildControlledRuntimeComponentContractPreview() {
  return createControlledRuntimeComponentContract(preview(
    "v13.1", "controlled-runtime-components", "Controlled Runtime Component Contract"
  ));
}

export function buildControlledRuntimeFlowPreview() {
  return createControlledRuntimeFlowPreview(preview("v13.2", "controlled-runtime-flow", "Controlled Runtime Flow Preview"));
}

export function buildControlledRuntimeStateModelPreview() {
  return createControlledRuntimeStateModelPreview(preview(
    "v13.3", "controlled-runtime-state-model", "Controlled Runtime State Model Preview"
  ));
}

export function buildControlledRuntimeEventModelPreview() {
  return createControlledRuntimeEventModelPreview(preview(
    "v13.4", "controlled-runtime-event-model", "Controlled Runtime Event Model Preview"
  ));
}

export function buildControlledRuntimeObservabilityPreview() {
  return createControlledRuntimeObservabilityPreview(preview(
    "v13.5", "controlled-runtime-observability", "Controlled Runtime Observability Preview"
  ));
}

export function createControlledRuntimeModels() {
  return {
    contracts: buildControlledProjectGenerationContractBundlePreview(),
    architecture: buildControlledRuntimeArchitecturePreview(),
    components: buildControlledRuntimeComponentContractPreview(),
    flow: buildControlledRuntimeFlowPreview(),
    state: buildControlledRuntimeStateModelPreview(),
    events: buildControlledRuntimeEventModelPreview(),
    observability: buildControlledRuntimeObservabilityPreview()
  };
}

export type ControlledRuntimeModels = ReturnType<typeof createControlledRuntimeModels>;
