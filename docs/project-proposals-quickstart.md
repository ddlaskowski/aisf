# Review one proposed file

Use `governance project-proposal` to inspect one file in a calculated project plan. It describes responsibilities and human decisions. It generates no source code, file contents or patches and applies nothing. The path is a proposal. No target workspace is read, so the file may exist or be absent.

## Find a target

Run these PowerShell examples from the factory root with its development dependencies available. The build updates the factory's own `dist`. Both previews run offline, require no API key and print to stdout.

```powershell
npm.cmd run build
node dist/cli.js governance project-proposal --help
$plan = node dist/cli.js governance project-plan --name worklog --template node-cli --feature csv-export --json | ConvertFrom-Json
$plan.filePlan.entries | Select-Object plannedPath, fileRole, requirementId | Format-Table
node dist/cli.js governance project-proposal --name worklog --template node-cli --feature csv-export --file src/export/csv.js
```

Keep the same project arguments and supply `--file` exactly once. Use a project name beginning with an ASCII letter, with up to 64 characters and single internal hyphens or underscores. The [planning guide](project-planning-quickstart.md) covers normalization and reserved names.

| `--template` | Repeat `--feature` for any subset | `--language` |
| --- | --- | --- |
| `node-cli` | `csv-export`, `json-export`, `local-storage` | `javascript` by default, or `typescript` |
| `static-site` | `gallery`, `contact-form`, `multilingual` | `html` |

`--testing standard` is the default. `--testing extended` adds boundary or browser checks. The exact, case-sensitive path must appear in this configuration. Use forward slashes. Absolute paths, aliases such as `./`, traversal, backslashes, device names, wildcards, directories, repeated selections and unknown files are rejected. There is no input-file, output-file or execution option.

## Inspect the proposal

```powershell
$csv = node dist/cli.js governance project-proposal --name worklog --template node-cli --feature csv-export --file src/export/csv.js --json | ConvertFrom-Json
$csv.target
$csv.requirements | Select-Object id, functional, technical, acceptance
$csv.validationExpectations | Select-Object checkId, expectedSignal, relatedCheckFiles
$csv.risks | Select-Object riskId, severity, mitigations
$csv.review.gates | Select-Object gateId, decisionStatus, requiredFor
$csv.recovery.steps
$csv.compatibility
$csv.restrictions | Select-Object executionAllowed, fileWriteAllowed, automaticApprovalAllowed, approvalPersistenceAllowed
```

The CSV serializer must preserve header order and round-trip quotes, line breaks and Unicode. `risk-csv-export` calls for a spreadsheet-safe cell policy. Review the intended behavior, exposures, rejection criteria and recovery ownership together.

- `target.requirementId` and `target.relatedFeatures` identify the originating blueprint requirements. Shared export records include the CLI requirement and both requested formats.
- `relatedFiles` shows direct dependencies and reverse references. These paths stay outside the single target. `dependencies` lists requirement-level capabilities and applicable toolchain packages. `requiredBy` preserves the source references, including other consumers. The planner cannot infer actual imports.
- Checks use requirement IDs, a directly related checklist or the TypeScript configuration reference. A cross-page check can cover multiple features. Risk and recovery links use the planner's `risk-` and `recover-` IDs. A null requirement on a toolchain entry indicates project-level scope.
- Each gate retains its plan ID and shows the subset of references relevant to the review. `review-ready` means that the specification has the required information. All decisions remain `pending-preview`. If a structural check fails, the preview is blocked and has no proposal identifier.

## Compare review identities

```powershell
$shared = node dist/cli.js governance project-proposal --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/records.js --json | ConvertFrom-Json
$reordered = node dist/cli.js governance project-proposal --name worklog --template node-cli --feature json-export --feature csv-export --feature csv-export --file src/export/records.js --json | ConvertFrom-Json
$shared.requirements.id
$shared.proposalId -eq $reordered.proposalId
$shared.proposalId -eq $csv.proposalId
```

The comparisons return `True` and `False`. Text and JSON use the same `sha256:` value. It identifies review content. It grants no authority, proves no authorship and records no approval.

Schema 1 hashes UTF-8 bytes of `aisf/project-change-proposal/v1` followed by a line feed and compact canonical JSON. The field list in [projectChangeProposalId](../src/planning/projectChangeProposal.ts) covers the project, target, requirements, responsibilities, related files, dependencies, checks, risks, review, recovery, restrictions, compatibility, non-goals, limitations and preview metadata. It excludes `ok`, the ID itself, input warnings and rendering. Object keys and canonical encodings of unordered array items use code-unit order. Optional undefined properties are omitted. Nulls and the exact normalized scalar values are retained. The ID has no timestamp, machine path, random value or process ID.

## Other targets and an invalid selection

```powershell
node dist/cli.js governance project-proposal --name worklog --template node-cli --feature json-export --file src/export/json.js --json
node dist/cli.js governance project-proposal --name worklog --template node-cli --language typescript --testing extended --feature csv-export --file src/export/csv.ts --json
node dist/cli.js governance project-proposal --name portfolio --template static-site --feature gallery --file gallery.html --json
node dist/cli.js governance project-proposal --name portfolio --template static-site --feature contact-form --file contact.html --json
node dist/cli.js governance project-proposal --name worklog --template node-cli --file src/export/csv.js --json
$LASTEXITCODE
```

The contact form stays inert. A future backend, privacy review and human approval would be required for submission. The last request omits `csv-export`, so it returns `INVALID_FILE_SELECTION` with `unknown-planned-file` and exit 2. A TypeScript plan likewise rejects the corresponding absent `.js` target. JSON mode emits a single document including on error.

| Exit | Meaning |
| --- | --- |
| 0 | Preview or help, including a reviewable proposal for unsupported creation |
| 1 | Inconsistent plan or file-plan structure. Inspect `error.issues`. |
| 2 | Invalid arguments, project intent or file selection. Correct the inputs and preview again. |

## Boundaries and verification

`create-file` is descriptive. Creation is forbidden and unsupported by Safe Patch. `safePatchRequired` describes the controlled boundary for a separately eligible future modification. It never authorizes a fallback to the legacy editor. Actual target suitability is unknown. The [capability matrix](architecture/mutation-boundary-assessment.md) distinguishes supported text operations from conditional modification, unsupported creation and unknown workspace state.

No source generation, file writes, package changes, validation execution, patch application, approvals, persistence, runtime activation or rollback occur. Rejecting the proposal leaves the workspace unchanged. Revise the requirements and compare previews if needed.

```powershell
node scripts/run-scenarios.js --suite project-proposals
node scripts/run-scenarios.js --suite cli --cli-scope project-proposals
```

The focused suites avoid legacy repair resets. Use a disposable copy for the default runner. See the [repair investigation](architecture/repair-regression-investigation.md) for reproduction details.
