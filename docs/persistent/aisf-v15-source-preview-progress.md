# AI Software Factory v15.0–v15.4

## Starting state

- `main` and local `origin/main` at `63081fbae3e47d6e7dfdb4c4f365df5a116411fa` (v14.5), remote `https://github.com/ddlaskowski/aisf.git`. The 7 modified and 11 untracked v14.10 paths are present but uncommitted. No other changes, no staged files or applicable AGENTS.md. Saved comparison digests and a separate v14.10 build.
- Windows, Node v26.13.1 and npm 12.2.2. Checkout build 12.702 s, runner syntax 0.447 s. Planning 18/18 in 23.756 s, proposals 19/19 in 39.446 s, planning CLI 9/9 in 23.007 s and proposal CLI 6/6 in 20.660 s. Covered 432 proposals across 48 plans. Git diff check passed.

## Milestones

| Phase | Status | Evidence or decision |
| --- | --- | --- |
| A | VERIFIED | Reuse the preview router, project options, actual plan and verified proposal. Creation is forbidden. Approval is pending. |
| B v15.0 | VERIFIED | Compared all supplied data to a newly calculated proposal. Frozen input, unmodified caller, unchanged CSV proposal ID. Rejected 46 altered fixtures, including rehashed changes. |
| C v15.1 | VERIFIED | ES module `createCsvStream(columns, records)`. One 64-line, 2,456-byte template. Syntax check via Node module stdin exited 0. No execution. |
| D v15.2 | VERIFIED | Independently recomputed exact UTF-8 content and canonical review IDs. Changing projects preserves the source and changes review identity. |
| E v15.3 | VERIFIED | Compiled CLI help, text and JSON passed. TypeScript target and `--write` returned 2 without source. |
| F v15.4 | VERIFIED | Initial suite 19/19, proposals 19/19, renderers 51/51. All 8 eligible configurations produced one identical content ID and separate review IDs. Other 424 proposals were rejected. |
| G | VERIFIED | Validation now rejects incomplete templates inside the generator. Reviewed 196 compiled modules, no static cycles. The API reaches only `node:crypto` and `node:util` outside 39 local modules. |
| H | VERIFIED | Updated `README.md` and `docs/source-generation-quickstart.md`. Verified PowerShell commands, source recovery, three comparison results, diagnostics and local links. |
| I | VERIFIED | Factory build passed in 6.363 s. All 21 scoped runs passed. Full regression retained all 1,134 outcomes and added 19 passes. |

## Decisions and scope

Only JavaScript `node-cli` with `csv-export` and `src/export/csv.js` is eligible. Compatible features and both testing preferences may coexist. TypeScript, shared files, other exporters, web assets, tests and manifests are unsupported. No sibling module API is specified. The caller will supply ordered columns and a synchronous or asynchronous record iterable. Review the spreadsheet risk separately. No generated source execution, files, patching or approvals.

## Implementation files

Updated `README.md` and added `docs/source-generation-quickstart.md`. Added this file, `src/generation/sourceGenerationInput.ts` and `src/planning/reviewIdentity.ts`. Shared the existing canonical identity logic and restrictions from `src/planning/projectChangeProposal.ts`. Added `src/generation/{generators/nodeCliCsvExporter,sourceGenerationReview}.ts` and `src/cli/projectSourcePreviewCommand.ts`. Extended `src/cli/{projectOptions,previewCommands}.ts` and `src/cliHelp.ts`.

Updated `scripts/run-scenarios.js` and `scripts/scenarios/project-proposal-safety.js`. Added `scripts/scenarios/{preview-safety,source-generation,source-generation-cli,source-generation-safety}.js`. The missing-module preflight initially lacked two resolved tarballs. After caching these existing public fixture packages, the offline retry passed. All seven existing optional scenarios reproduced.

After revising the template diagnostics and narrowing the TypeScript input, syntax, generation 19/19 and the CLI scope 7/7 passed. Two representative proposals rejected 307 altered fields, 307 omissions and 305 changes with recomputed IDs. All 382 input alterations or omissions failed. All 231 review field changes affected review identity and 12 array reversals preserved it.

## Final checks

- Runner and five helpers passed syntax checks. Runtime 58/58, controlled generation 65/65, project generation 138/138, planning 18/18, proposals 19/19, source generation 19/19, governance 9/9 and renderers 51/51. CLI 93/93 in 127.336 s including focused governance 15/15, planning 9/9, proposals 6/6 and source generation 7/7. Eight additional suites passed. Counts overlap.
- All 480 CLI JSON outputs matched v14.10, including 48 plans and 432 proposals. Another 1,048 in-process comparisons covered both renderers, help and errors. The source command returned stable results across 1,056 successful inputs with six simulated collations and six time zones. Separate LF and CRLF builds returned identical JSON, source and IDs.
- Guarded CLI matrix in 317.070 s. Eight eligible CSV previews, 424 rejections and 9 prohibited options correctly rejected. All 432 frozen v14.10 proposals gave the same decisions. Testing 1,954 malformed inputs twice gave consistent rejections. An in-memory TypeScript check rejected 11 incorrect API uses.
- Verified 550 files in the disposable offline regression copy, spanning all 22 fixture directories and 196 compiled factory modules. Default run exited 0 in 875.582 s. Of 1,153 distinct labels, 1,146 passed, 0 failed, 0 skipped and the same 7 optional cases remained unstable. All 1,134 old outcomes, seven assertion sets and [repair decisions](../architecture/repair-regression-investigation.md) matched. All 19 new labels passed. No duplicates or timeouts.
- Git diff and path checks passed with only line ending warnings. Relative to v14.10, 7 paths were edited and 11 added. The other 11 existing changes remain untouched. No owner fixture, package, lock, repair or runtime changes. The index is empty.

## Limits and next action

Review the [CSV example](../source-generation-quickstart.md) and all 29 pending paths, including v14.10, before staging. Approval remains pending. Creation is unsupported. Only structure and syntax were verified for the generated module. CSV round trips, stream errors, cancellation, backpressure and spreadsheet policy need separate behavioral review and authorization.
