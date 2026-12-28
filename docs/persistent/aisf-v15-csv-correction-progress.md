# AI Software Factory v15.10 — CSV correction

## Scope and baseline

Fix implicit resolution of synchronous records in the JavaScript CSV exporter. Only the exact revised `worklog`, JavaScript `node-cli`, `csv-export`, standard-testing preview of `src/export/csv.js` can run in the Program IV verifier. No product execution, output files, approval or new targets.

Started on clean `main` at `288199ad42c903d5df033cd530d01d792051e6e7`, also local `origin/main`. Both origin URLs matched `https://github.com/ddlaskowski/aisf.git`. No staged work, existing owner edits or applicable AGENTS.md. Windows, Node v26.13.1 and npm 12.2.2. Inspected the generator, CLI, review inputs, validation, repair boundaries, runner and verifier. Retained all five historical evidence files outside Git. Their SHA-256 values matched Program IV.

## Phases

| Phase | State | Evidence |
| --- | --- | --- |
| A Baseline | VERIFIED | Compiled 1.0.0 preview matched the three authorized identities. Previous independent run had 84/88 passes and four synchronous `then` failures. Regression had 1,165 distinct results, 1,158 PASS and seven optional UNSTABLE. |
| B Reconstruction | VERIFIED | Spliced only emitted lines 45–61 in memory using the supplied replacement. Both versions passed the module stdin syntax check. Revised bytes match the advance authorization. |
| C Generator | VERIFIED | Factory build passed. Only the authorized block changed in the output of `nodeCliCsvExporter.ts`. Version and descriptive review changes are in `sourceGenerationInput.ts` and `sourceGenerationReview.ts`. |
| D Identity and authorization | VERIFIED | Independent comparison matched all 3,085 bytes and the complete revised context. Both versions rejected mixed revision requests. All 566 altered inputs stopped before launch. |
| E Coverage | VERIFIED | All 13 verifier self-tests and the guest driver syntax check passed. The fixed catalog contains 88 existing cases plus 35 additions. Execution is tracked separately in F. |
| F Isolated execution | VERIFIED | The exact 1.0.1 worklog passed all 88 original checks and 35 additions, exit 0. No failures or blocks. Each of three campaigns verified the image, in-guest identity, isolation and cleanup. |
| G Compatibility | VERIFIED | Both output formats matched the expected results across 912 comparisons each. All targeted suites passed. Unfiltered regression exited 0 in 1,178.159 s with 1,167 distinct labels. |
| H Architecture and docs | VERIFIED | Checked all 196 source modules and 196 compiled modules. The verifier remains test-only. Both guides and README are current. All 24 local links and 78 PowerShell examples in the four documents were checked. |
| I Reconciliation | VERIFIED | All 1,165 historical labels retained. Two added passes. Confirmed all 22 repair reports, seven unchanged optional decisions and cleanup of the probes, runs and offline cache. Verified the 16 pending paths and empty index. |

## Independently derived expectations before editing

- Unchanged proposal `sha256:b14d56cbcc65fdfb7f37b2a787c648ae6117a98100068c2d9d89a93ba4a971db`.
- Historical 1.0.0, 2,456 bytes and 64 lines. Content `sha256:8670ace7749eba9cd0a93b24407811f58ec976529de637911bdf3c7369fe119c`. Review `sha256:86bd8a2a9ecd793db939cad54d8a083b960444719204216936c74c21d75c050b`.
- Authorized 1.0.1, 3,085 bytes and 81 lines. Content `sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9`. Expected review `sha256:ad9cf5c60927118aab77edc6fbc063693a309f84220453c7ad539293e2916101`.
- Recomputed the old proposal and review using independent schema 1 encoding. The expected canonical review changes only the generator version, content ID, an added assumption on direct synchronous consumption and Promise handling, and a limitation distinguishing preview execution from separate tests. Byte and line counts are derived outside the review.

The unchanged copy passed source 19/19 and verifier 12/12. For the offline historical fixture, npm selected `get-intrinsic@1.3.2` with three additional dependencies. Cached those exact selections in isolation. The retry passed `missing-module` and reproduced all seven optional cases. No dependency or lockfile changes in the owner checkout.

## Isolated evidence

The existing local Linux amd64 image `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634` ran Node v24.24.0. The independent probe and each campaign confirmed the [Program IV isolation limits](../generated-csv-behavioral-verification.md), including removal after a forced timeout. No pulls or context changes.

The four original `sync-getter-*` and `sync-callable-*` cases had zero getter reads and calls. Selected invalid cells failed after the header. Unselected ones exported the original data. The four async controls passed. Additional coverage includes ordinary data, throwing getters, settled Promises, protocol selection, opening errors and cooperative cleanup. A producer may resolve its own values.

Each run matched the three historical byte counts and digests. Both paused producers stopped with one outstanding row and drained all 4,096 on resume. Measured elapsed milliseconds include runtime overhead.

| Rows | 1.0.0 historical | 1.0.1 initial | Repeat | With CPU measurements |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 17.993 | 218.693 | 177.454 | 20.031 |
| 10,000 | 208.255 | 294.375 | 837.091 | 544.342 |
| 100,000 | 847.222 | 1552.495 | 1319.596 | 999.229 |

The slower larger cases prompted two repeats of the same authorized target. The last added process CPU and progress observations to the test harness. One quarter of the 10,000-row run took about 296 ms with about 313 ms of CPU time. The 100,000-row quarters took about 240–265 ms each. Variation and the absence of paired historical CPU data limit attribution. No speed claim or absolute threshold.

## Compatibility and scope

The original and current builds produced identical text and JSON for 48 plans, 432 proposals and 424 rejected previews. Independently recomputed all proposal IDs. For the other eight previews, the complete expected change matched the revised responses in both formats. All eight share the authorized content digest and have distinct review IDs. The only isolated target was the standard worklog example with CSV alone.

The build, 18 JavaScript syntax checks, generated module syntax on stdin and 10 targeted suites passed. Separate suite counts were 13 verifier, 20 source, 18 planning, 19 proposals, 58 runtime architecture, 65 controlled generation, 138 project generation, 51 renderers, 7 source CLI and 93 full CLI. These sets overlap.

Three compiled modules changed. The source preview command still reaches 42 local modules and only `node:crypto` and `node:util` externally. No production verifier dependency, write permission, new target or approval. Pending review, `behaviorVerified: false`, unknown filesystem state, forbidden creation and unsupported Safe Patch remain unchanged.

Five captured CSV examples matched a second reader. All 35 new observations and all original results were checked against historical labels and expected values. The large output digests and each quarter's byte count were independently reproduced. Same-runtime controls account for `end` followed by `close` on explicit destruction. These checks cover cooperative producers only.

Created a verified copy of 576 files including 131 fixture inputs across 22 scenarios, the docs, new files and 196 compiled modules. Omitted credentials, Git metadata and 66 old scenario debug outputs. Ran the unmodified default runner from that copy with the separate offline cache.

## Final reconciliation

The unfiltered result was 1,160 PASS, zero FAIL, zero SKIP and seven optional UNSTABLE. The only new labels were `source-generation-csv-iteration` and `generated-csv-verification-revision-separation`. Removing these and the elapsed time reproduces the previous result log line for line. The full CLI suite also covers six scope checks absent from both default runs. Suite counts are separate.

All 18 diagnostic lines matched. The unchanged optional cases were `missing-local-module-export`, `wrong-import-name`, `helper-function-not-exported`, `runtime-error-in-imported-file`, `missing-export-with-intent`, `wrong-import-name-with-intent` and `retry-stop`. No child timeouts or unexpected errors. Four policy fixtures normalized line endings only in the disposable copies. All 197 tracked owner fixture files and 3,031 installed dependency files retained their original hashes.

A second .NET reconstruction matched both reviews and the supplied content identity. Changing one byte at each of 3,085 positions or changing encoding or length in six ways failed both structural and authorization checks. Seven other configurations and a renamed project with identical source were denied. No launches. The old and new builds also agreed on 101 invalid CLI inputs, 355 changed proposals and 209 changed generator inputs. A clean in-memory compile reproduced all 196 JavaScript files.

Docker remained on `desktop-linux`. All seven owned containers were removed, including four deliberately stalled probes. Preserved three JSON campaigns, a text rendering of the instrumented run, the regression log and validation evidence outside the checkout. The regression log SHA-256 is `ccfeac702593c17a7ef65ebabf2ef5aaea6f6375362b4321e7dd6e88192c9a14`.

HEAD remained unchanged. Fourteen tracked files changed and two files were added to the working tree. Git whitespace checks passed, including separate checks of the new files. Nothing was staged, committed or pushed. No production execution permission was added.

## Next action

No implementation or verification blocker remains in v15.10. Review the pending diff. Any subsequent isolated execution needs fresh authorization. The timing variation warrants a paired benchmark before making performance claims.
