# Program VIII · Interactive Worklog CLI

Started on 29 December 2026 on `main` at `d5d4e1cbfc46dd90a35d7778225b789c9dd6c755`. The local `origin/main` reference matched. Fetch and push URLs both matched `https://github.com/ddlaskowski/aisf.git`. Programs VI and VII had been committed. No pending, staged or unrelated changes were present. Node v26.13.1, npm 12.2.2, TypeScript 5.9.3 and Windows.

| Phase | State | Evidence |
| --- | --- | --- |
| A Baseline inspection and preservation | VERIFIED | Compared all 50 plan, 457 proposal and 457 source results in text and JSON with Program VII. All matched, including 38 eligible reviews, 419 unsupported and five generated sources. |
| B v16.10 Command parser generation | VERIFIED | Fixed parser template, 59 lines, 2,078 bytes. Parser is pure. Planning and eligibility require the four explicit features. |
| C v16.11 Application entry point generation | VERIFIED | Fixed main template, 60 lines, 1,946 bytes. The entrypoint depends on the parser and session and declares node:buffer. |
| D Seven-module identity and dependency verification | VERIFIED | All pins matched. In the restricted guest, the entry point loaded all seven verified byte buffers and resolved exactly 12 import edges. The loader denied 24 additional paths or pairs. |
| E v16.12 Interactive isolated execution | VERIFIED | All seven modules ran in the pinned guest. No changes to the earlier three execution policies. The owner command served 19 prompts before EOF and closed with code 0. Real Windows console input and Ctrl+C were also exercised. |
| F Automated terminal conversation tests | VERIFIED | 23 verifier checks, 246 isolated checks, two byte-identical 17-step sessions and real owner transport tests passed. Confirmed cleanup on interrupts, corrupt input, connection failure, EOF, 64 commands, 180 seconds idle and 600 seconds active. |
| G Compatibility and architecture review | VERIFIED | No production dependency on Docker or verification. All seven templates are fixed, with no interpolation. All 16 targeted suites and all 74 script syntax checks passed. The full CLI suite passed 108 checks. |
| H Complete regression | VERIFIED | Disposable unfiltered run exited 0 in 891.439 s. All 1,234 prior labels retained in order, 43 new passes, 1,270 PASS, seven existing optional UNSTABLE, zero failures, skips or duplicates. All 18 historical expectation messages matched. |
| I Documentation and final reconciliation | VERIFIED | Checked 29 guide links, 26 preview examples and the 19-command demonstration. Verified cleanup, untouched fixtures and the 41-path pending inventory. No submission. The external report holds the final raw file fingerprint. |

## Planning decision

Retain the existing Worklog core contract. Its limitation explicitly excludes a command parser and application entry point. Its planned parser consumes the session, its entry point only depends on the parser, and invalid options require a nonzero process exit with empty stdout. The new parser is pure. The new main loop owns a session and replies with a bounded JSON error while continuing. Changing the existing proposal would invalidate verified identities. Use the authorized additive `worklog-cli` feature with explicit `worklog`, `csv-export` and `json-export` in the same JavaScript node-cli planner. Reuse the two planned paths. No additional application paths are required.

## Boundaries

Keep all five earlier templates unchanged. Only the exact standard seven-module set can run in its own development-only verification policy. Generated code is confined to the restricted guest in memory. All factory previews remain read-only, with review pending, file creation forbidden and production execution disabled. No storage, package, project assembly, repair behavior or approval changes.

## Independent reference

Before implementing either generator, reconstructed the standard application contract from the source-free Program VII reference plus explicit CLI requirements. Checked the seven digests and manifest independently. The development build matched the full ordered plan and all proposals and reviews without changing the expected values. Two additional standard and extended configurations add 25 proposals with 14 eligible previews. All historical outputs matched.

- Ordered test plan `sha256:290c4aa0bae647d0cafeb1c38ea68e70777e34b467d798bbf8b2700b9aed066d`
- Seven-module manifest `sha256:65210d2e0eba3cc73b5870fb84fea53c540323759d58b1466f651d0e439bacbe`
- Contextual review `sha256:c6ce72e08765b3e926306c923ce0dc625a9297624523f81e2f60ad60c5a6f0a5` in the `aisf/worklog-cli-application-set-review/v1` domain

| Target | Expected proposal | Expected review |
| --- | --- | --- |
| `src/cli.js` | `sha256:f06db938e65ccec24a2ad78c3281c07fc372efce37d2302e9602f11708d19d80` | `sha256:23e9c1bc47dce9ee6a9c4cb3eb1a08a11f2e7fce8ec46aec8d6f4cd211c70edd` |
| `src/index.js` | `sha256:9b7db74c2b5855af303cc66ab2427a99963b9f609d3d0e28dd462eb11a62eb77` | `sha256:3f2df41687f370e04ad755af61016ba4f67bf0a40aa928c9f1043bc9d8b3eabc` |
| `src/worklog/entry.js` | `sha256:24e8686b8cdb90e69ace5adcd13f38cd8c726d3a1c1960d090aa4a3c4fc277a0` | `sha256:bb5fb14a4d480a60976e8512366bf1c62438b3b56f8538e48d07313f1b102b1a` |
| `src/worklog/session.js` | `sha256:7f40ddf1ed07fc9a3839a9b430df814fe1af71baf1a55ce334f4640dce8c5a7e` | `sha256:31871155d0ee7450c611ce0c0c6290583911dd69fc02f5aa7e0dead24a1fb3d6` |
| `src/export/records.js` | `sha256:af1778cbc1737ae0e70b3306ab8213cda70c887a45aa7d793fa97e3e4b4f16de` | `sha256:f95b5dd87fb17b728ded9d25a17682ea426b4c2fa58f207bd04b19a59c555f83` |
| `src/export/json.js` | `sha256:abd6f516211e18e14e8ef2ca885a148ed70278413385718d6fe0c5e90893d173` | `sha256:d5c75c59e56dc5109a5f419285d35c41fc3355cb41f766d29205583403dcb241` |
| `src/export/csv.js` | `sha256:3b5af9d468c1ba505db8ff0f60e3dd975b1dec2daf56030c969732e8f4b62c64` | `sha256:2a6fbf4dc45f284966d2edcffb3e5d03ae15cd89ac03eb2eb2a06086780695c6` |

## Isolated verification

The first preflight timed out before application startup. Its unique container was confirmed absent. Subsequent runs passed without relaxing time or resource limits. Production preview rights remain unchanged.

The verified owner interface displayed 15:30, 16:30, 16:30 after rejecting an invalid edit, 8:30 after removing entry 1 and 10:00 after a new international entry received ID 3. Both isolated reference sessions returned 17 replies before EOF. The initial snapshots were 122 CSV bytes and 162 JSON bytes. Exact error envelopes excluded command content. Tested 10,000 decimal-hour values. The loader observed 12 allowed edges and rejected 24 invalid pairs.

Ordinary exit, EOF and the 64-command cap returned 0. The direct interrupt tests returned 130. The Windows PowerShell console reported 1 for the interrupted invocation and displayed confirmed closure. Malformed input, a 4,097-unit command, a broken output pipe, idle timeout and lifetime expiry returned 2. All observed cleanup records confirmed absence. The isolated campaign also required guest exit 2 on a corrupt command frame.

## Final compatibility and isolation

- All 50 earlier configurations retain their 457 proposals, 38 eligible reviews, 419 unsupported selections and five contents. Two new configurations add 25 proposals, 14 eligible and 11 unsupported. Across 52 plans there are 482 proposals, 52 eligible reviews, 430 unsupported selections and seven distinct contents.
- Rebuilt 203 modules from clean inputs and compared the full matrix under original, LF and CRLF inputs. Only the seven compiled template wrappers changed line endings. Explicit English, Polish, Turkish, Swedish and Norwegian collators gave identical previews. The two ignored legacy dist files stayed intact.
- The 49 modules reachable from source generation, preview and project options depend externally only on `node:crypto` and `node:util`. No production cycles, dynamic resolution or unresolved local modules were found. No repair, approval, editor, installation, Safe Patch or project creation permissions changed.
- All 16 requested suites returned 0 with 622 passes including overlaps, 409 distinct checks and all 366 previous targeted labels. The six historical CLI scope checks remain targeted-only. No application behavioral checks were added to the default runner.
- The disposable copy had 440 input files and 203 corresponding compiled files. All 3,031 parent dependency files matched the owner bytes. The offline installation matched 68 dependency entries. All 22 end-to-end child runs exited 0 and matched the previous classifications, final status, changed targets and evidence availability. The same seven fixtures remain optional unstable.
- Dedicated isolated campaigns returned 0 with 123 CSV, 166 combined export, 183 Worklog session and 246 CLI checks. All 51 recorded ownership labels were separately confirmed absent. The direct owner run and Windows console also confirmed cleanup. No generated project or application data was written. Source-free verification evidence is kept outside the repository.
- Git remained on `main` at the starting commit. A read-only live check of `origin/main` also matched using the Windows certificate store with TLS verification enabled. The reviewed inventory has 20 modified and 21 new files with no staged files. Only this progress record was finalized after the regression snapshot.

## Next action

The authorized program ends at v16.12. The owner can use the [interactive guide](../generated-worklog-cli.md) or inspect the changes. Repair and mutation remediation require a separate program.
