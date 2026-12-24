# AI Software Factory v13.6–v14.5

Deliver structural runtime diagnostics and a deterministic, input-driven project plan on stdout. Both commands are previews. No generation, execution, persistence or new mutation path.

## Baseline

- Verified `main` at `85c2c608b828f3af87043b3e4c9a589ad1d9f7d6` (v13.5, origin/main on ddlaskowski/aisf). Clean worktree and index, no applicable AGENTS.md or owner edits.
- Windows, Node v26.13.1, npm 12.2.2. Build 7.570 s after sandbox write access to dist was granted. Runner syntax 0.413 s, diff check 0.203 s. Runtime 51/51 in 17.126 s, governance CLI 13/13 in 27.903 s, renderers 47/47 in 0.460 s, CLI 69/69 in 95.838 s. No skips in these selections. External timings because the original runner printed zero.

## Milestones

| Phase | Status | Engineering result |
| --- | --- | --- |
| A | VERIFIED | Found disconnected v11 samples, v12 contracts, six independent v13 models, repeated flags, advisory scores, eager OpenAI loading and repeated test setup. |
| B v13.6–13.10 | VERIFIED | Composed existing factories. Matched component roles, phases, fields, event and signal categories and v12 boundaries. Broken links produce findings that clear when corrected. No live observations. |
| C v14.0–14.5 | VERIFIED | Two templates, six optional features, JS or HTML defaults, TypeScript for CLI, standard or extended checks. Seven connected v11 models and v12 review gates. Each repeated feature produces one warning. All reviews pending. |
| D | VERIFIED | Deferred run-only imports. Corrected duration and scope filtering. Preserved 1,036 original default check calls and 69 original CLI checks. Verified reuse of test-only fixtures. |
| E | VERIFIED | Tested PowerShell examples in README and the quick start with the compiled CLI. CSV takes worklog from 5 proposed files to 8, adding validation, risk and recovery coverage. |
| F | VERIFIED | All requested suites passed. Default runner finished with seven pre-existing optional scenarios marked UNSTABLE. |
| G | VERIFIED | Reviewed 13 modified and 20 new files. No package, lock, repair or orchestration changes. Git index empty. |

## Changed files

- `README.md`, `docs/project-planning-quickstart.md` and this file.
- `src/{cli,cliHelp}.ts`, `src/cli/{previewCommands,projectPlanCommand}.ts`, `src/planning/project{Intent,Blueprint,Files,Dependencies,Reviews,Plan}.ts`.
- In `src/governance/`, `controlledRuntime{ArchitecturePreview,ComponentContract,FlowPreview,StateModelPreview,EventModelPreview,ObservabilityPreview,Models,Consistency,Safety,DiagnosticsPreview}.ts`, `governanceInvariants.ts` and `projectGeneration{FilePlan,PlanBundle}Preview.ts`.
- `scripts/run-scenarios.js` and `scripts/scenarios/{check,governance-fixtures,preview-guard,project-intent,project-planning,runtime-diagnostics}.js`.

## Evidence

- All 78 comparisons of 26 legacy commands plus four exports were byte-identical to v13.5. No cycles found in 187 compiled modules. The new inspector detected all 1,489 toggled flag instances. Structural checks cannot prove the absence of side effects.
- 48 plans, 96 feature orders, 90 duplicate inputs, 864 locale comparisons and 43 invalid inputs passed. Nine CLI cases passed with Node denying writes, network, child processes and workers. Test snapshots and API guards cover common operations. The older editor also supports whole-file operations. The previews never invoke it.
- Governance flow help loaded 166 modules, down from 363. The lifecycle setup called 27 commands before each of 32 checks. After two matching preparations of 54 files (21.226 and 21.737 s), reuse took 0.033 and 0.036 s. Every command under test still ran. Sequential runs of the identical 22 project-generation CLI checks took 41.092 s on v13.5 and 24.753 s on v14.5.
- Final checkout build 16.422 s, runner syntax 0.517 s, all six helper syntax checks and Git diff check passed. Only line-ending warnings. Runtime 58/58, controlled-generation 65/65, project-generation 138/138, planning 18/18, governance 9/9, renderers 49/49, CLI 80/80 (88.102 s). All six CLI scopes and the other eight suites passed. These selections overlap.
- Default runner in an isolated copy with npm offline and no model key finished in 1,020.410 s. 1,108 PASS, 0 FAIL, 0 SKIP, 7 optional UNSTABLE, exit 0. All 1,089 original labels accounted for and 26 additions passed. No timeout. Active checkout fixtures were untouched.
- The initial v13.5 copy omitted README. Its check passed when rerun with the original file. The missing-module test skipped until the isolated cache contained Express. Verified it separately using Windows trusted certificates and again offline. In both versions six optional repair scenarios lack expected evidence and retry-stop reaches manual review. Matched assertion details, repair strategies and stop reasons. Legacy behavior and tests remain intact.

## Handoff

No implementation blocker or unfinished program phase. Next action is owner review of the diff and the quick-start examples before staging. Future work would define a human-reviewed single-file change specification with evidence and rollback criteria. This release stops at planning.
