# AI Software Factory v14.6–v14.10

## Baseline

- Verified `main` and local `origin/main` at `63081fbae3e47d6e7dfdb4c4f365df5a116411fa`, the committed v14.5 implementation. Remote `https://github.com/ddlaskowski/aisf.git`. Clean worktree and index, no owner changes or applicable AGENTS.md.
- Node v26.13.1 and npm 12.2.2. Build passed in 6.401 s, runner syntax in 0.393 s. Planning 18/18 in 26.520 s, runtime architecture 58/58 in 16.606 s, planning CLI 9/9 in 20.017 s. Git diff check passed. The v14.5 full log is retained separately for label and outcome comparison.

## Milestones

| Phase | Status | Result |
| --- | --- | --- |
| A | VERIFIED | Captured clean baseline, original compiled planner and isolated fixtures. |
| B v14.6 | VERIFIED | Traced editor, schema, policy, approvals, Git and artifacts. Typed content patches can lose fields in the legacy union. Safe Patch handles one supplied string and has no create operation. |
| C v14.7 | VERIFIED | Selected exactly one planned file for each of 432 targets across 48 configurations. A proposed creation is unsupported and state is unknown. |
| D v14.8 | VERIFIED | Verified references against normalized intent, kept actual plan content and hashed a versioned review representation. All 432 identifiers matched JSON round trips. |
| E v14.9 | VERIFIED | Printed a CSV preview and help, rejected a missing feature with exit 2. Compared 160 project-plan command results against v14.5 byte for byte. |
| F v14.10 | VERIFIED | Expanded proposal suite 19/19. Separate guarded CLI and in-process checks passed under Node permissions. Explicit capability vocabulary and cross-page check links. |
| G | VERIFIED | All seven reproduced offline in 20.678 s. Five ESM linker diagnostics, one helper URL with fallback editing, one early manual-review stop. Confirmed a separate encoded-space path failure in the imported-helper fallback on both builds. |
| H | VERIFIED | Found only `node:crypto` outside 35 local API modules. No cycles in the static graph of 193 emitted modules. Added checks for contradictory counts, blocked sections and missing failure details. |
| I | VERIFIED | Updated `README.md` and `docs/project-proposals-quickstart.md`. Verified PowerShell examples and local documentation links. |
| J | VERIFIED | Checkout build, 19 scoped runs and 528 guarded CLI invocations passed. The isolated default run retained every prior result and added 19 passes. |

## Decisions and files

Use `filePlan.entries` for selection and preserve both `requirementId` and `relatedFeatures`. The planner supplies requirement-level capabilities. Actual imports remain unknown. No workspace discovery, content, approval or mutation. Added this file and `docs/architecture/{mutation-boundary-assessment,repair-regression-investigation}.md`. Reproductions used a separate copy of the v14.5 build without model credentials.

Source changes in `src/planning/project{Files,ChangeReview,ChangeProposal}.ts`, `src/cli/{projectOptions,projectPlanCommand,projectProposalCommand,previewCommands}.ts` and `src/cliHelp.ts`.

Added `scripts/scenarios/project-proposal{s,-cli,-safety}.js` and updated `scripts/run-scenarios.js` and `scripts/scenarios/preview-guard.js`. Offline `missing-module` first skipped after the runner removed its fixture lock. Cached the same public fixture packages at the versions requested by npm, then the offline probe passed in 13.828 s. No owner dependency changes.

## Verification

- Checkout build 6.998 s, runner and four helper syntax checks 1.943 s. Runtime 58/58, controlled generation 65/65, project generation 138/138, planning 18/18, proposals 19/19, governance 9/9, renderers 50/50. CLI 86/86 in 110.753 s, including governance 15/15, planning 9/9 and proposals 6/6. All eight supplemental suites passed. Counts overlap.
- Recomputed all 432 identities from parsed JSON, matching across four time zones and six simulated collation settings. Two independent 27-command fixture preparations and one reuse produced the same 54 files and identical lifecycle stdout. Setup took 22.118 s, 21.243 s and 0.036 s respectively.
- In 363.938 s, 48 pairs of actual CLI plan outputs matched v14.5 byte for byte. All 432 separate proposal processes matched the API with no writes, network, workers or subprocess permissions. Legacy auto-approval had no effect. All 467 review scalar changes altered the ID in two representative proposals, while reversing 31 unordered collections left it unchanged.
- An additional sweep rejected 8,640 path variants. All 1,158 Boolean flips blocked review and each correction cleared the finding. All 96 feature orders preserved the expected identities for 980 previews.
- Verified 534 files in the disposable runner copy, including all 22 fixture directories. The offline default run exited 0 in 873.827 s with 1,134 distinct labels, 1,127 passes, 0 failures, 0 skips and the same 7 optional unstable scenarios. No timeouts or duplicates. All 1,115 v14.5 labels and outcomes, the seven assertion sets and their repair decisions matched. All 19 new labels passed.
- Reviewed the 7 modified and 11 new files. No changes to production repair, manifests, lockfile or tracked fixtures. The index is empty.

## Limits and next action

The proposal is ready for human review only. The target state remains unknown, Safe Patch cannot create files and approval stays pending. The seven optional repair scenarios and the legacy patch schema issue require separate work. Review the [CSV and shared-file examples](../project-proposals-quickstart.md) and the 18 paths before staging. No generation or execution work is pending in this program.
