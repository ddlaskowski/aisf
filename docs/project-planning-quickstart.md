# Inspect a project plan

From the repository root with the development dependencies installed, build the CLI. The build updates the factory's own `dist` directory. Planning needs no API key or network connection.

```powershell
npm.cmd run build
node dist/cli.js governance project-plan --help
```

## Try a Node CLI

```powershell
node dist/cli.js governance project-plan --name worklog --template node-cli
node dist/cli.js governance project-plan --name worklog --template node-cli --feature csv-export
```

The first command proposes five files and one check for argument handling, help and exit codes. The CSV option adds `src/export/records.js`, `src/export/csv.js` and `test/csv-export.test.js`. It also adds a streaming capability, an escaping and round-trip check, a spreadsheet formula risk and a recovery step. Six reviews remain pending in both plans.

To compare the proposed paths in PowerShell, keep both plans in memory.

```powershell
$base = node dist/cli.js governance project-plan --name worklog --template node-cli --json | ConvertFrom-Json
$csv = node dist/cli.js governance project-plan --name worklog --template node-cli --feature csv-export --json | ConvertFrom-Json
Compare-Object $base.filePlan.entries.plannedPath $csv.filePlan.entries.plannedPath
```

### Inspect the JSON

```powershell
$plan = node dist/cli.js governance project-plan --name worklog --template node-cli --feature csv-export --feature json-export --json | ConvertFrom-Json
$plan.summary.description
$plan.filePlan.entries | Select-Object plannedPath, requirementId, mutationPolicy | Format-Table
$plan.validationPlan.checks | Select-Object checkId, expectedSignal | Format-List
$plan.approvalPlan.gates | Select-Object gateId, decisionStatus | Format-Table
$plan.restrictions | Select-Object commandExecutionAllowed, projectGenerationEnabled, singleFileMutationOnly | Format-List
```

Both exporters use the same record module and `node:stream` capability. The `relatedFeatures` list on each shared entry names both exporters. The combined plan has ten proposed files and three checks. `dependencyPlan.entries[].kind` distinguishes built-in platform capabilities from packages. Versions remain unspecified or subject to review. Every installation policy is `no-install`.

## Try a static site

```powershell
node dist/cli.js governance project-plan --name portfolio --template static-site --feature gallery
$site = node dist/cli.js governance project-plan --name business-site --template static-site --feature gallery --feature contact-form --feature multilingual --json | ConvertFrom-Json
$site.blueprint.limitations
$site.summary.description
```

The gallery plan uses `index.html`, `gallery.html`, a stylesheet and browser review checklists. Combining all three features adds language coverage for captions, field labels and errors. The contact form stays inert. Submission needs an explicit backend design, privacy review and human approval. The planner makes no requests and takes no credentials.

## Inputs

Use `--name` and `--template` once each. The trimmed name keeps its case, starts with an ASCII letter and has at most 64 characters. Use ASCII letters and digits with single internal hyphens or underscores. Device names such as `CON`, paths and shell expressions are invalid.

| Template | Optional features in any combination | `--language` |
| --- | --- | --- |
| `node-cli` | `csv-export`, `json-export`, `local-storage` | `javascript` (default) or `typescript` |
| `static-site` | `contact-form`, `gallery`, `multilingual` | `html` (default) |

Repeat `--feature` for additional features. `--language` selects the implementation language. For multilingual content, the owner still chooses locales and supplies translations. `--testing standard` is the default. `extended` adds CLI edge cases or a browser compatibility checklist.

```powershell
$typescript = node dist/cli.js governance project-plan --name worklog --template node-cli --language typescript --testing extended --feature local-storage --json | ConvertFrom-Json
$typescript.dependencyPlan.entries.packageName
$typescript.validationPlan.checks.checkId
```

TypeScript adds compiler and Node declaration review. Local storage describes a proposed data adapter. The planner never saves records. Unknown options, repeated scalar options, file input and execution flags are rejected.

## Output and errors

A successful `--json` invocation prints one schema-version-1 document with `ok: true`. Reordering features or changing the case of template, feature, language or testing identifiers leaves the JSON byte-identical. Project names retain their case. Repeated features produce one warning per duplicate feature and one set of entries. There are no timestamps or machine paths in the plan.

| Field | What to inspect |
| --- | --- |
| `intent` and `blueprint` | Normalized preferences, requirements by ID, technical design, acceptance criteria and limitations |
| `filePlan.entries` and `dependencyPlan.entries` | Proposed relative paths, file relationships and capabilities linked to requirements |
| `validationPlan.checks` and `approvalPlan.gates` | Expected results and pending human decisions. Command previews are descriptive text. |
| `riskPlan.risks` and `rollbackPlan.steps` | Risks, proposed mitigations and unexecuted recovery steps |
| `summary`, `warnings` and `recommendations` | Counts by plan section and outstanding owner decisions |
| `contracts`, `readonlyContract` and `restrictions` | v12 input mappings, output and mutation policies, and prohibited actions |

An incompatible feature returns exit code 2 and no plan.

```powershell
node dist/cli.js governance project-plan --name worklog --template node-cli --feature gallery --json
$LASTEXITCODE
```

Read `ok: false`, `error.code` (`INVALID_PROJECT_INTENT`) and `error.issues`. Each input issue gives a code, field, severity and message. This example reports `incompatible-feature`. Other codes include `missing-input`, `invalid-name`, `unsupported-template`, `unsupported-feature`, `unsupported-language`, `unsupported-testing` and `conflicting-option`. Exit 0 means help or a plan. Exit 1 with `INVALID_FILE_PLAN` indicates a structural problem in the planner's own file definitions. Its issues identify paths.

## Boundaries and verification

v14.0–v14.3 validate and normalize intent and derive the blueprint, paths and capabilities. v14.4 connects the CLI to the v11 previews and v12 boundaries. v14.5 verifies the integrated path. Plans are stdout-only proposals. No source, manifests, project directories or plan files are written. No approval is granted or stored. Generation, runtime activation, policy enforcement, validation, installation and recovery are disabled on this path. The existing deterministic repair path uses the Safe Patch Engine for supported single-file patches. The separate `run` workflow also has legacy editor operations such as whole-file replacement. Neither preview calls it.

```powershell
node dist/cli.js governance controlled-runtime-diagnostics
node dist/cli.js governance controlled-runtime-diagnostics --json
node scripts/run-scenarios.js --suite runtime-architecture
node scripts/run-scenarios.js --suite project-planning
node scripts/run-scenarios.js --suite cli --cli-scope project-planning
```

v13.6–v13.10 diagnostics inspect in-memory contracts and references. A structural finding names a source, affected identifier and suggested correction. Example findings have a separate kind and count. The signal model exposes categories only. A clean inspection cannot establish the absence of all side effects or authorize execution. The planning tests separately compare isolated filesystem contents and guard common Node write, subprocess and network APIs.

The scoped suites above avoid the older repair fixtures. Use a disposable checkout for the default runner without `--suite`. That runner resets repair scenarios and writes legacy governance test artifacts.
