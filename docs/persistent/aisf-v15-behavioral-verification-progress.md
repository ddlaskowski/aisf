# AI Software Factory v15.5–v15.9

## Objective and baseline

Verify the exact v15.4 JavaScript CSV exporter in a disposable test-only Linux environment. Keep the product preview offline, pending and non-executable. No generated project or source files.

- Started on clean `main` at `081fc6b74840a572db039523e5fea4a5e1807617`, also local `origin/main`. Remote `https://github.com/ddlaskowski/aisf.git`. No staged files, owner changes or applicable AGENTS.md.
- Windows host, Node v26.13.1 and npm 12.2.2. Factory build passed in 18.417 s. The retained v15.4 regression has 1,153 distinct results, 1,146 passes and 7 optional unstable cases. Baseline suites passed. Source 19/19, plans 18/18, proposals 19/19, runtime 58/58, controlled 65/65, project generation 138/138, renderers 51/51, source CLI 7/7 and full CLI 93/93.
- Only `worklog`, JavaScript `node-cli`, `csv-export`, `src/export/csv.js`, `node-cli-csv-exporter` 1.0.0, schema 1. Compiled preview matches all three supplied identities, 2,456 UTF-8 bytes and 64 lines. Content `sha256:8670ace7749eba9cd0a93b24407811f58ec976529de637911bdf3c7369fe119c`. Never update this pin from output.
- Existing Docker Desktop Linux engine 29.9.3. No local official Node tags. One authorized preparation pull of `node:24-bookworm-slim` resolved `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202`, Linux amd64 image `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634`. No context or configuration change.

## Milestones

| Version | State | Evidence |
| --- | --- | --- |
| 15.5 | VERIFIED | Pin and opt-in checks passed. Trusted timeout and SIGINT both removed the owned container and confirmed absence. |
| 15.6 | VERIFIED | Exact byte comparisons, independent reader, Unicode, empty data, ordering and deterministic output passed in Linux. |
| 15.7 | FAILED | Sync then getter ran once in both selections. Callable then replaced a row in both selections. The four wrapped async controls passed. No source edits. |
| 15.8 | VERIFIED | Both paused producers stabilized without exhaustion, resumed in order and drained. Eight cooperative cancellations and all three lazy vectors passed. |
| 15.9 | VERIFIED | Reports, 12 Docker-free scenarios, registration in `scripts/run-scenarios.js`, `README.md` and `docs/generated-csv-behavioral-verification.md` complete. Behavioral verdict remains FAIL. |

## Implementation and evidence

`scripts/verify-generated-csv.js` uses `scripts/verification/generated-csv/{authorization,container,isolation,probe}.js`. The host checks a fresh compiled CLI pair, consumes one private copy, inspects the exact container and bounds streams. A fixed guest probe runs before import.

The proposal digest excludes `ok`. The reference check now validates that field separately. The guest uses cgroup v1 here and the UDP connect callback reports the route error. After correcting both probe assumptions, Node v24.24.0 confirmed uid/gid 1000, no capabilities, no new privileges, seccomp, private cgroups, 256 MiB, no extra swap, one CPU, 64 tasks, read-only writes denied and loopback only. No mount, log or pull. The intentionally stalled probe was removed by verified ID. All probe containers are absent.

`driver.js` registers 88 cases from `fixtures.js`, `functional.js`, `edge-cases.js` and `streaming.js`. `report.js` and `self-test.js` keep the behavioral evidence separate from `scripts/scenarios/generated-csv-verification.js` and the ordinary runner. The driver passed stdin syntax verification. The independent .NET and JavaScript reference vectors matched.

The legacy missing-module preflight initially skipped after the runner removed its fixture lock. Caching the 16 additional exact versions selected by npm fixed the offline retry. It passed and reproduced seven optional unstable cases in 33.720 s. No application credentials or install scripts.

The first campaign passed 80/88. Four destroy cases incorrectly expected no end flag. Plain Node streams stopped after 1 and 7 of 50 values and finalized without exhaustion, yet emitted end then close. Updated the assertion to verify the control events, early exit, cleanup and stable reads. A single corrected campaign executed 88/88 with 84 PASS, 4 FAIL and 0 blocked. The same four sync `then` failures remain. Both original JSON reports are preserved outside Git. No more behavioral execution is needed.

Final build passed in 8.902 s. All 14 JavaScript syntax checks, 12 harness checks and the nine targeted suites passed. Every targeted label matched the baseline. All 196 source and 196 emitted modules matched the baseline and the production dependency graph has no test imports. The 48 plans and 432 proposal selections matched in text and JSON, including 8 previews with 1 content ID and 8 review IDs, plus 424 rejections. Six plain and guarded public CLI comparisons matched. All 565 altered in-memory inputs were rejected before launch.

The unfiltered offline regression ran in a digest-verified 574-file disposable copy and exited 0 in 1185.901 s. All 1,153 previous labels and all 18 historical assertion messages matched in order. With 12 new passing self-tests, 1,165 distinct results comprised 1,158 PASS, 0 FAIL, 0 SKIP and 7 optional UNSTABLE. The seven repair decision records matched the precheck and v15.4 evidence. No timeouts. All 22 reports were checked. Four expected JSON files had only the same line-ending changes seen in the disposable precheck.

Both disposable runs and the offline cache were removed. The local Docker context was unchanged and the verifier label matched no remaining containers. Tracked and new-file whitespace checks passed. Only two tracked files and 15 new paths are pending, with nothing staged. The 197 tracked fixture files remain unchanged. No approval or product permissions changed.

## Next action

Review the four preserved failures before extending generation. A callable `then` can substitute a record and a getter can run before descriptor checks. Keep this baseline unchanged. A future revision needs separate approval to split sync and async iteration, specify promise handling and retest a newly authorized digest. No further execution is pending for Program IV.
