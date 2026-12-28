# Seven optional repair regressions

Reproduced on Windows with Node v26.13.1 and the committed v14.5 repair code (`63081fb`). These are existing failures. No scenario, assertion, classification, production repair path or safety decision was changed.

## Reproduction

Use a **disposable** build with the repository's existing dependencies, tracked `test-scenarios` fixtures, no `.env`, no Git metadata and an offline npm cache. [The runner](../../scripts/run-scenarios.js) restores original files and deletes fixture run trees and dependencies. Never run this procedure on work to preserve.

```powershell
$env:OPENAI_API_KEY = ''
$env:npm_config_offline = 'true'
$env:npm_config_ignore_scripts = 'true'
$env:npm_config_audit = 'false'
node scripts/run-scenarios.js
```

For the focused reproduction, a temporary copy selected just the seven names below in the existing end-to-end loop. It used the original `scaffoldScenarioFixtures`, `runScenario`, `resetScenario`, validation and optional classification. Each child runs `node dist/cli.js run --repo <disposable-fixture> --task <expected.json task> --yes`. All seven returned UNSTABLE in 20.678 s total. The optional loop exited 0. No external model call was needed.

Inspect the fixture's `.scenario-debug`, latest `.factory/runs/<run>`, original and final files. Compare `command-results-prevalidation.json`, `failure-classification-prevalidation.json`, `repair-strategy-prevalidation.json`, `changes.json`, `summary.json` and `final-report.md` with any target, intent, evidence, policy and retry records. A missing target here means no target artifact was written, not that the fixture file was absent.

## Findings by scenario

The severity reflects the effect on repair and its evidence. Each correction below requires separate work. The suggested production changes have not been made.

| Scenario | Expected → observed | Cause and evidence | Severity and separate correction |
| --- | --- | --- | --- |
| `missing-local-module-export` | Pass, select and change only `helper.js` to export `greet` → fail, no target, no changes or export | ESM linking failure, **A**. Missing-export strategy, unknown failure classification and no operations, **B**. | Medium. Production work on linker diagnostics and reviewed provider evidence. Test the independent repair path before expecting success. |
| `wrong-import-name` | Pass with a target and at most one changed file → fail, no target or change | `greet` is requested but the provider exports `sayHello`. Same linking failure, **A**. Error text selects missing export, **B**. | Medium. Production work on import/provider disambiguation. Require evidence for intended symbol mapping and manual review when ambiguous. |
| `helper-function-not-exported` | Pass after exporting `calculateTotal` from `helper.js` only → fail, no target or export, zero changes | The unexported declaration is present. The same **A** and **B** paths prevent the expected result. | Medium. Production work on provider detection, declaration evidence and a separately reviewed strategy. |
| `runtime-error-in-imported-file` | Pass, helper target, undefined-variable safe replacement, helper-only change → passes validation and changes only the helper, but the target artifact is absent | Actual ESM frame excluded. A separate path heuristic finds the helper, **C**. No target-linked intent or evidence. | High. Production work to unify path handling and require consistent evidence before editing. Keep the successful file and validation assertions. |
| `missing-export-with-intent` | Select `helper.js` and record a matching `missing-export` intent with single-file scope and safety notes → neither record exists | **A** prevents target selection. Intent construction is conditional on a target, **B**. | Medium. Production work on target selection and linked evidence. Recheck the real intent builder and its confidence after selection. |
| `wrong-import-name-with-intent` | Record a target and aligned single-file intent with notes → neither record exists | **A** and **B**. This fixture does not require a specific intent type. The diagnostic alone cannot prove the desired rename. | Medium. Production work on evidence and intent disambiguation. Retain the target and scope checks. |
| `retry-stop` | Fail with `retry-stop.json` reason `Same failure repeated twice` → fail, no retry-stop file, manual review in the summary | **D**. The first attempt stops for low-confidence evidence before a retry. | Low for production, medium for test coverage. Separately authorize a retry-eligible fixture and a distinct early-stop test. No production change needed for that test split. |

## Supporting implementation evidence

### A. Five ESM linking failures

Node reports a `file:///…/index.js:1` source line and the missing named export, followed by loader frames. [parseNodeStackTrace](../../src/repair/stackTraceParser.ts) looks for `at …:line:column` within the project. Its header parser also takes the first meaningful line, which can be a location instead of the error. All five captured diagnostics returned null with their project roots. Converting URLs alone still returned null because there was no application stack frame. [selectContextAwareRepairTarget](../../src/repair/contextAwareRepairTarget.ts) returns before collecting context. A diagnostic-only control with the real error line and a synthetic local frame at line 1, column 1 selected `helper.js` in all five cases, including both ambiguous imports. This tests where selection stops. It proves neither intended ownership nor a successful repair.

### B. Selection and strategy are distinct

[runTask](../../src/orchestrator/runTask.ts) saves a target only on successful selection and builds [intent](../../src/repair/repairIntentBuilder.ts), evidence and patch policy inside that branch. The five classification records say `unknown`. [decideRepairStrategy](../../src/repair/repairStrategy.ts) identifies `missing-export` and recommends proceeding. Its more specific wrong-import branch requires a suggested name signal absent here. The dispatch uses the failure classification. The [builder's no-key path](../../src/ai/generateCode.ts) returns no operations for these tasks. The retry records show no operations and `Same failure repeated twice`. A parser fix alone cannot establish that the exports would be repaired. No online behavior was tested.

### C. Imported runtime error

The stack contains a `file:///…/helper.js:2:18` frame. Slash normalization alone never makes that URL start with the local project path. Replaying the captured stack with a project root returned null. Converting locations to native paths in memory recovered the helper with low confidence. Isolating the actual `ReferenceError` header and a corresponding local frame recovered high confidence. Separately, `findErrorFileFromStack` and `readFailureTargetFile` in `runTask` recover a project-relative path from the raw error. [safeReplacement](../../src/fixers/safeReplacement.ts) produced a legacy replacement for `missingValue`. The original and final helper differed, the entrypoint did not, and validation passed. The unchecked evidence gap deserves review independent of the successful result.

#### Directory names with spaces

The default comparison uses a disposable root without spaces, as in the v14.5 reference run. A second offline run of all seven fixtures under `repair space` took 14.134 s. The same seven were UNSTABLE, but the imported helper also failed validation there. Its additional failures were the missing successful status, unchanged helper text and empty change list.

To isolate this difference, repeat `runtime-error-in-imported-file` with the same original JS files, package and expectations in disposable roots with and without a space. The v14.5 and v14.10 compiled orchestrator, stack parser, editor and fixer were byte-identical across the four runs.

| Test root | v14.5 | v14.10 | Target evidence |
| --- | --- | --- | --- |
| No space | Validation passed, one helper change | Same | Absent in both |
| Contains a space | Validation failed, zero changes | Same | Absent in both |

In `repair%20space` the fallback regex in `findErrorFileFromStack` captured a suffix starting at `20space/…`. Resolving it relative to the fixture did not locate the helper. The run stopped after a repeated failure. The owner's checkout path also contains spaces. These isolated results explain a potential difference without exercising repair there.

For a separate production correction, parse Node file URLs with `fileURLToPath`, distinguish source-location lines from error headers, and verify project containment and target evidence before considering a change. Retest both path forms and preserve the original assertions. A decoded path alone does not establish a safe repair.

### D. Manual review precedes retry

The custom error has a local `index.js` frame. [Target decision](../../src/repair/repairTargetDecision.ts) falls back to low confidence. The strategy is `runtime-targeted-fix` / `collect-more-context`, intent is `unknown`, and [evidence validation](../../src/repair/repairEvidenceValidator.ts) reports `ok: true` but `allowedRepairMode: manual-review`. [Patch policy](../../src/repair/repairPatchPolicy.ts) blocks mutation. `runTask` sets the evidence stop flag and records `Repair evidence validation requires manual review` in the summary. Its retry loop does not run. `validateScenario` reads `retryStop?.reason` from a retry-specific file, so it reports “got missing”. This is an expectation mismatch with the earlier safety stop. Do not weaken manual review to reach a retry.
