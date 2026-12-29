# Behavioral verification of the generated JavaScript CSV exporter

**Program V · 1.0.1 — PASS.** The isolated verifier ran 123 checks and exited 0. All 88 original checks and 35 additions passed, including the four cases that failed in [Program IV](persistent/aisf-v15-behavioral-verification-progress.md). There were no failed or blocked checks.

This evidence covers one set of bytes in one Linux environment. The [production preview](source-generation-quickstart.md) still prints source for human review only. Review remains `pending-preview`, `behaviorVerified` stays false and the application cannot execute or write the module. Neither a test pin nor a result grants approval.

## Program VI compatibility

Two authorized reruns of the exact CSV-only campaign each passed all 123 checks and exited 0. The source, generator version, proposal ID and review ID below remain unchanged. The [combined Worklog test](generated-export-modules.md) used identical CSV source bytes with a different proposal and review, feeding the existing API rows from `prepareRecords`. Its separate command and one-use authorization cannot be substituted here. Both commands reuse the same restricted container transport.

## What this CSV-only verifier can run

The only target is `worklog`, JavaScript `node-cli` with just `csv-export`, standard testing, `src/export/csv.js`. Generator `node-cli-csv-exporter` 1.0.1 emits schema 1, 3,085 UTF-8 bytes and 81 lines. The public interface is `createCsvStream(columns, records)`.

| Identity | SHA-256 |
| --- | --- |
| Canonical proposal, both revisions | `sha256:b14d56cbcc65fdfb7f37b2a787c648ae6117a98100068c2d9d89a93ba4a971db` |
| Source 1.0.1 | `sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9` |
| Canonical review 1.0.1 | `sha256:ad9cf5c60927118aab77edc6fbc063693a309f84220453c7ad539293e2916101` |
| Historical source 1.0.0 | `sha256:8670ace7749eba9cd0a93b24407811f58ec976529de637911bdf3c7369fe119c` |
| Historical review 1.0.0 | `sha256:86bd8a2a9ecd793db939cad54d8a083b960444719204216936c74c21d75c050b` |

The historical identities are retained for comparison and rejection. Program V independently replaced lines 45–61 in the verified 1.0.0 preview with the owner-supplied block, preserving all other bytes. The [expected review](persistent/aisf-v15-csv-correction-progress.md) was derived before changing the implementation. Only the version, content ID, an additional assumption about iteration and a limitation about preview execution changed in the canonical context. Byte and line counts are derived separately.

The [verifier](../scripts/verify-generated-csv.js) reads one proposal and one preview through the compiled CLI. It independently reconstructs the identities, checks metadata and restrictions, then consumes a private copy once. Only the fixed driver and those bytes travel over attached stdin. The guest checks the digest and length again before importing the in-memory module. There is no input option for a path, source string, command, digest or image.

## Commands and environment

From the repository root with factory development dependencies installed, run the ordinary checks without Docker. The Windows host used Node v26.13.1 and npm 12.2.2.

```powershell
npm.cmd run build
node scripts/verify-generated-csv.js --help
node scripts/verify-generated-csv.js --self-test --json
node scripts/run-scenarios.js --suite generated-csv-verification
```

No arguments show help. Both self-test commands check the same 13 scenarios, including rejection before launch, without executing generated source. The default regression includes these CSV verifier checks and the separate combined verifier self-tests. It never runs generated code.

The two isolated modes require a trusted local Linux amd64 engine. The verified setup used Docker Desktop 29.9.3 with its existing `desktop-linux` named pipe, cgroup v1 and Node v24.24.0 in the guest. The verifier also recognizes the standard local Unix socket and cgroup v2 layout. Those alternatives were not exercised in this campaign. Docker endpoint or configuration overrides block the check.

The official `docker.io/library/node:24-bookworm-slim` image must already be present. The preparation pull resolved the following identities. The harness inspects them locally, launches by image ID and always uses `--pull=never`.

| Image identity | Value |
| --- | --- |
| Registry digest | `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202` |
| Linux amd64 image ID | `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634` |

Use `node scripts/verify-generated-csv.js --probe-isolation --json` for trusted probes and timeout cleanup alone. A behavioral run repeats that preflight. Use **one** of the following forms only with explicit authorization for the run. Program V authorized only its own tests of the exact 1.0.1 worklog preview. A new run or a different revision needs separate authorization.

```powershell
node scripts/verify-generated-csv.js --run-pinned-csv
node scripts/verify-generated-csv.js --run-pinned-csv --json
```

`--json` emits a single document on stdout. Inspect `status`, `summary`, `coverage`, `results`, `identity`, `environment`, `preflight`, `isolation` and `cleanup` for a completed run. Save reports outside the checkout. The `coverage` counts separate the original cases from additions. Repeated campaigns do not add distinct checks.

| Status | Exit | Interpretation |
| --- | --- | --- |
| NOT_RUN | 0 | Help only. |
| PASS | 0 | Checks for the requested mode passed. A self-test or probe says nothing about CSV behavior. |
| FAIL | 1 | At least one check failed. Read the case name, reason and evidence. |
| BLOCKED | 2 | Invalid request, authorization mismatch, isolation issue or incomplete evidence. No successful behavioral claim. Treat `execution: unconfirmed` as possibly started. |

## Isolation and cleanup

Each container has a random name and matching `io.aisf.csv-verification` label. Before start the host inspects the full ID, image, fixed command, namespaces, empty mounts, environment, privileges, resources, disabled logging and auto-removal. No repository, Docker socket, host directories, application credentials, package installs or network access are supplied to the guest.

The probe checks UID/GID 1000, zero capability masks, no new privileges, seccomp filtering, read-only root, denied writes in `/tmp` and `/home/node`, no Docker socket, loopback only and no external route. The numeric UDP route lookup sends no datagram or DNS query. The same probe runs in the actual test container before import.

Limits are 256 MiB with no additional swap, 128 MiB V8 old space, one CPU, 64 tasks, 90 seconds per attached session, 128 KiB stdout and 8 KiB stderr. Host deadlines and an in-container watchdog bound execution. A deliberately stalled probe must be forcibly removed and confirmed absent before the behavioral stage.

The verifier handles interruption and checks absence even after failure. If cleanup is unconfirmed, stop and check the recorded name on the same local engine.

```powershell
$name = '<exact name from cleanup>'
docker container ls --all --no-trunc --filter "label=io.aisf.csv-verification=$name" --format '{{.ID}} {{.Names}}'
```

An empty successful result confirms absence. For a match, inspect the full ID and confirm the exact name, label, image and run ownership before removing only that ID. Repeat the filtered check. Never prune. If the engine, image or probe is unavailable, restore the verified prerequisites under separate authorization and check isolation again. Keep the module off the host.

## Record consumption in 1.0.1

The [generator](../src/generation/generators/nodeCliCsvExporter.ts) reads the async method once. A callable method wins without looking up the sync method. Only a null or undefined async method permits sync fallback. Other non-callable values, including zero, cause a construction-time `TypeError`. The selected method opens after the header with its original receiver.

The sync loop uses `for...of`. Both loops pass each record directly to one synchronous validator and yield encoded buffers. A field named `then` stays ordinary data. When selected, strings, empty strings, null, undefined, finite numbers, booleans and bigints follow the usual cell rules. The tests also cover non-enumerable fields and null-prototype records.

A raw native Promise is an invalid record, even when fulfilled. The first synchronous Promise, a Promise after two valid rows and a raw Promise inside an async iterator result all caused stream `TypeError` with only the valid prefix emitted. A producer that awaits its own Promise can return a plain record. The exporter cannot prevent resolution performed inside a producer.

## Observed behavior

- **Output.** Small fixtures compare the complete byte stream with handwritten expectations and a separate strict CSV reader. Quoted headers and cells, doubled quotes, commas, spaces, embedded CR, LF and CRLF, final CRLF and no BOM matched. Mixed scripts, emoji, supplementary and combining characters retained their UTF-8 bytes without normalization.
- **Data.** Caller column order is copied. Empty inputs emit only the header. Strings, finite numbers, booleans and bigint values become text. Missing, null, undefined and empty strings all become the same empty cell. Round trips preserve the tested text, with type and missing-value information lost.
- **Properties.** Plain and null-prototype records support own data fields including non-enumerable fields, `constructor` and `__proto__`. Inherited built-ins were ignored. Ordinary selected getters failed without invocation and unrelated getters were untouched. The same checks now pass for throwing `then` getters.
- **Errors.** Bad columns and unusable input collections threw synchronously. Bad records, unsupported cells, nonfinite numbers and malformed Unicode failed on the stream. Iterator throws and rejections preserved the error. A header or prior complete rows could already be visible. Check completion before trusting the output. The tested failures closed once without a successful end.
- **Streaming.** Arrays, sync and async generators and delayed records kept their order. Both gated 4,096-record producers stopped advancing while paused, then drained with the expected digest. Explicit destruction and early loop exit stopped cooperative producers after the header or several rows. Opened iterators returned and finalized once. A plain Node control confirmed that explicit destruction can still emit `end` then `close`. A pending non-cooperative operation may never settle.
- **Scale.** Lazy runs of 1,000, 10,000 and 100,000 rows matched independent byte counts and incremental SHA-256 vectors. The report samples RSS and heap, tracks outstanding rows, records cumulative wall and process CPU time per checkpoint and includes the cgroup peak to date when available. The measurements include runtime overhead and do not prove a memory complexity bound.
- **Spreadsheets.** Headers and cells preserved literal `=`, `+`, `-` and `@` prefixes, including tested whitespace and control characters. No formulas ran. CSV quoting does not establish spreadsheet safety.

## Program IV failures and Program V regression results

**Program IV · 1.0.0 — FAIL.** Four of 88 checks failed. The original exporter used `for await` for both protocols. For a synchronous array the iteration machinery tried to resolve each record before `readCell` checked its descriptors. The minimal fixtures below describe input data only. Test each as a single array element with either `["then"]` or `["x"]`.

```js
let reads = 0, calls = 0
const getter = { x: "original", get then() { reads++; return undefined } }
const callable = {
  x: "original",
  then(resolve) { calls++; resolve({ x: "replacement", then: "replacement" }) }
}
```

| Preserved case in `thenables` | Historical observation in 1.0.0 |
| --- | --- |
| `sync-getter-selected` | One read before the expected stream TypeError. |
| `sync-getter-unselected` | One read even though only `x` was requested. Original data was emitted. |
| `sync-callable-selected` | One call. Replacement text passed instead of rejecting a function-valued cell. |
| `sync-callable-unselected` | One call. A successful export silently replaced `x`. |

The getter side effect is a contract gap of medium severity. Successful row substitution is a high-severity data integrity defect. Four controls with an async iterator wrapping the row in an iterator result avoided both invocations. This cannot guarantee how an arbitrary producer, including an async generator, handles its own yielded values.

In 1.0.1 each of the four cases recorded **zero getter reads and zero calls**. Selecting `then` produced only `"then"\r\n` and a stream `TypeError`. Selecting `x` completed with `"x"\r\n"original"\r\n`. No replacement row was emitted. All four asynchronous controls also passed.

The 35 additional cases cover data fields, throwing getters, settled Promises, protocol precedence, one-time method lookup, receiver identity, lazy opening, opening errors and iterator cleanup. Header-only destruction opened neither producer. Early destruction after six rows and invalid-record failures closed each opened cooperative iterator once.

The 1.0.1 runs agreed on bytes, digests and progress. Larger inputs took longer than the historical sample, with substantial run-to-run variation. There is no matched 1.0.0 CPU baseline. Timing is diagnostic and supplies no release threshold. For any future source revision, establish fresh expected identities independently and obtain new authorization before isolated execution.
