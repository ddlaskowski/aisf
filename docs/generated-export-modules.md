# Cooperating JavaScript export modules

A JavaScript `node-cli` plan can now preview the shared record projection, a streaming JSON writer and the existing CSV writer. The factory prints one file at a time for review. In a separate Linux test, both formats exported the same two public Worklog entries. Independent reads returned **15.5 hours** from each format.

## Inspect a module

From the repository root, build the factory and select one planned path. Omit `--json` for a text review. No API key or target workspace is required.

```powershell
npm.cmd run build
node dist/cli.js governance project-source-preview --help
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/records.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/json.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/csv.js --json
```

| File under `src/export/` | Required feature | Export | Imports |
| --- | --- | --- | --- |
| `records.js` | Either export or both | `prepareRecords(columns, records)` | None |
| `json.js` | `json-export` | `createJsonStream(columns, records)` | `node:buffer`, `node:stream`, `./records.js` |
| `csv.js` | `csv-export` | `createCsvStream(columns, records)` | `node:buffer`, `node:stream` |

The [preview command](source-generation-quickstart.md) supports either testing level and additional `local-storage` where planned. Other paths, TypeScript, output files, arbitrary source and execution options are rejected. Only the exact combined configuration below qualifies for the combined test policy.

## Choose public fields

`prepareRecords` copies and freezes the ordered column list. Pass a nonempty array of unique, nonblank string keys with valid Unicode. The returned object has `columns` and `records`. The latter is a lazy async iterable. Each projected row has a null prototype and contains only selected own data properties. Include only fields intended for public export, as there is no automatic classification of sensitive data.

- Supply an object with a synchronous or asynchronous iterator of plain records. An ordinary or null prototype is accepted. A present async method must be callable and takes precedence. Selection happens once. Opening the producer is deferred.
- Missing, undefined and null fields become null. Finite numbers, booleans, valid strings and bigint are supported at projection. Nested objects, arrays, dates, functions, symbols, unpaired surrogates and nonfinite numbers fail. Selected accessors fail without invoking the getter. Non-enumerable own data fields are readable.
- Synchronous iteration reads records directly, so a callable `then` cannot replace a row. A raw Promise record fails. A producer may itself resolve a value before returning it. Proxies and arbitrary producer code can execute during reflection or iteration. These contracts assume cooperative input.
- JSON uses the named relative import to project its own input. It serializes values individually in column order. The exact byte order for keys `["10", "2", "1"]` was `[{"10":"j","2":"b","1":"a"}]\n`. A parsed object's numeric key enumeration alone cannot verify this order. Nested objects and selected `toJSON` methods fail without calling the method. Unselected methods stay untouched.
- CSV takes prepared rows through its unchanged interface. All fields are quoted, embedded quotes doubled and records terminated with CRLF. Embedded line breaks are retained. Quoting preserves formula-like text. Spreadsheet safety needs a separate policy.
- Both streams emit UTF-8 bytes with no BOM. Do not equate chunks with records. Invalid column lists and unusable collections throw during construction. Later validation and producer failures may occur after a prefix was delivered. Handle errors and discard partial output. Require normal completion before accepting a file.

| Value | CSV field after parsing | JSON value after parsing |
| --- | --- | --- |
| Missing, undefined or null | Empty string | `null` |
| Empty string | Empty string | Empty string |
| Finite number or boolean | Text | Number or boolean |
| Negative zero | `"0"` | `0` |
| Bigint | Exact digits as text | Stream `TypeError` |

## Synthetic Worklog check

The [fixed driver](../scripts/verification/generated-exports/worklog.js) passes fresh inputs to each path. The equivalent calls below describe guest behavior. The factory never runs these sources.

```javascript
const columns = ["date", "project", "hours"];
const worklog = [
  { date: "2026-12-01", project: "Oslo Apartment", hours: 8, privateNote: "Internal information", costCode: "NOT-PUBLIC-1" },
  { date: "2026-12-02", project: "Fornebu Office", hours: 7.5, privateNote: "Internal information", costCode: "NOT-PUBLIC-2" }
];
const prepared = prepareRecords(columns, structuredClone(worklog));
const csvStream = createCsvStream(prepared.columns, prepared.records);
const jsonStream = createJsonStream(columns, structuredClone(worklog));
```

Actual output as JavaScript string literals with visible record terminators, CSV first.

```javascript
'"date","project","hours"\r\n"2026-12-01","Oslo Apartment","8"\r\n"2026-12-02","Fornebu Office","7.5"\r\n'
'[{"date":"2026-12-01","project":"Oslo Apartment","hours":8},{"date":"2026-12-02","project":"Fornebu Office","hours":7.5}]\n'
```

The strict [CSV reader](../scripts/verification/generated-csv/fixtures.js) recovered the header and two rows from 98 bytes. `JSON.parse` recovered two objects from 122 bytes. Converting CSV hours from text to numbers yielded the same ordered dates, project names and hours as JSON. Both sums were `8 + 7.5 = 15.5`. Neither private key nor its marker was present in either output.

A second example exported `Łódź, "Przystań"` and `Tromsø – Sørøya`, a multiline description with emoji, a missing description, zero and 2.25 hours. For this fixture only, an empty CSV description denotes the absent value. A separate null-versus-empty case verifies the general loss of distinction.

## Identity and review

The combined project is `worklog`, `node-cli`, JavaScript, exactly `csv-export` and `json-export`, standard testing. The [in-memory set](../src/generation/exportModuleSet.ts) reconstructs the three complete proposals. Every supplied preview must equal its freshly derived counterpart. The returned graph and previews are frozen. The graph records CSV composition separately from the five literal ESM imports.

| Module | Generator | Version | UTF-8 bytes | LF count |
| --- | --- | --- | ---: | ---: |
| `records.js` | `node-cli-export-records` | 1.0.0 | 2,217 | 60 |
| `json.js` | `node-cli-json-exporter` | 1.0.0 | 851 | 25 |
| `csv.js` | `node-cli-csv-exporter` | 1.0.1 | 3,085 | 81 |

All identifiers below use SHA-256. Source schema 1 uses LF with one final LF and no BOM. The source-set hash covers the UTF-8 text below including the final LF.

```text
aisf/worklog-exports/v1
src/export/records.js sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe
src/export/json.js sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811
src/export/csv.js sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9
```

| Context | Proposal ID | Source review ID |
| --- | --- | --- |
| `records.js` | `sha256:18ce93cf7f12f3675f87f317f926a9980924cb372ebc5052a7a7128486bb4ad2` | `sha256:a9c543300c67c373547041852811b91f7dc0e86cf28e23c5060c62c53b192d8e` |
| `json.js` | `sha256:6b1add2b69faf5c3aaff350f6672aeb8253d5201638adc64c036dc16b12f98bf` | `sha256:cbe53217e195ed5e0c662cd5c064d1ad3067e30854d6825ce766adf23e00efb6` |
| `csv.js` | `sha256:3fbba47b811853bcf9b57e2ee0e18081ae45344db53cb2fb4e0c9ab49e9c8c72` | `sha256:e830a3def2a058027ca6140a543d9b95d0924d88451fdfb26b4af1cd7e6d06a7` |

- Source-set ID `sha256:ff174a2be6614e5934675f7174d3d4964bfa2b55d6666e6e6e4bb4780545e7fa`
- Module-set review ID `sha256:cb12d370e80d28ed437730d509f8e741357c9035e07346b3873b99d29859a709`

The second digest covers `aisf/export-module-set-review/v1`, LF and the canonical schema-1 context. It binds the project and testing configuration, source-set ID, preview flags, human review state, restrictions and module metadata, including versions, origins, reviews, content IDs, sizes, declared imports and the explicit CSV input relationship. Canonical encoding sorts set-like arrays. The manifest separately fixes file order. The verifier checks the exact ordered module list and syntax tree as well.

The [authorization constants](../scripts/verification/generated-exports/authorization.js) come from independent owner-supplied byte identities and expectations derived from preserved proposals and reviewed contracts before implementation. Never replace them with a failed preview's output. A CSV-only Worklog proposal has the same CSV bytes and [different identities](generated-csv-behavioral-verification.md). Tickets cannot cross between the two verifiers.

## Check the verifier

These commands are safe for routine checks after the factory build. The scenario suites overlap the CLI and verifier self-tests. Count labels once.

```powershell
node scripts/verify-generated-exports.js --help
node scripts/verify-generated-exports.js --self-test --json
node scripts/run-scenarios.js --suite export-generation
node scripts/run-scenarios.js --suite generated-exports-verification
node scripts/verify-generated-csv.js --self-test --json
```

The following operations require the approved local Docker setup. The first runs trusted probes only. The other two require explicit authorization for the exact configurations and runs. Ordinary regression never launches these operations.

```powershell
node scripts/verify-generated-exports.js --probe-isolation --json
node scripts/verify-generated-exports.js --run-pinned-worklog --json
node scripts/verify-generated-csv.js --run-pinned-csv --json
```

Help and successful checks exit 0. Failed checks exit 1. Invalid or blocked requests exit 2. A blocked run supplies no passing behavioral evidence. Confirm cleanup even when a check fails.

The shared [Docker transport](../scripts/verification/generated-csv/container.js) uses the [existing fixed restrictions](generated-csv-behavioral-verification.md). Docker 29.9.3 ran Linux amd64 Node v24.24.0 with `--pull=never`. The image ID was `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634` and the registry digest was `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202`.

The inspector and in-guest probes checked a read-only root, UID/GID 1000, no capabilities, no new privileges, seccomp filtering, no network route, no mounts, socket or persistent logs, 256 MiB memory, no extra swap, a 128 MiB V8 old-space cap, one CPU, 64 PIDs and 90 seconds per guest. Stdout and stderr are capped at 128 and 8 KiB. A timed-out probe must be removed and its absence confirmed before the behavioral guest starts.

A one-use ticket holds a verified copy in memory. The guest recomputes all three hashes and the manifest from stdin. The [in-memory loader](../scripts/verification/generated-exports/graph.js) uses synchronous Node module hooks. Loading JSON first caused its literal `./records.js` import to load the pinned records bytes. Only the exact five edges listed above resolved. Six prohibited resolution controls failed as expected. The loader has no general filesystem fallback. No generated project or source files were created.

## Program VI observations

Two separate combined runs each passed 166/166 and two CSV-only runs each passed 123/123. Both commands exited 0 on both attempts. The combined verifier passed 14/14 self-tests and the CSV verifier passed 13/13. The first standalone isolation probe timed out before behavioral execution. A fresh probe and all campaign preflights passed unchanged. The ownership check found no remaining verifier containers.

- All selected invalid getter and function cases failed without invocation. Unselected `then` and `toJSON` never replaced the original record. The raw Promise and producer-resolved Promise cases behaved differently as specified.
- Invalid first JSON records emitted `[` only. Failure after two valid rows left `[{"x":1},{"x":2}`. No tested failure fabricated a closing bracket or ended successfully. The process recorded zero unhandled rejections and no extra active resources.
- Both protocols and both formats paused at eight records, held at nine requested and finished all 4,096 on resume. Early destruction before the first record left producers unopened. Each opened cooperative iterator closed once. On explicit destruction this Node runtime emitted `end` then `close`, matching the trusted control even though the input had not finished. Early consumer breaks emitted `close` with cancellation. An indefinitely pending producer remains outside the test.

Each row below is a lazy stream of consecutive IDs and the literal tag `é`. Input and output were never accumulated. The consumer counted complete records independently of chunks and checked byte counts and incremental SHA-256 against independent reference vectors. Times are milliseconds. Memory is in MiB.

| Stream | Rows | Bytes | Wall | Process CPU | Repeat wall | Sampled heap | Sampled RSS | Cgroup peak to date |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSON | 1,000 | 21,895 | 18.886 | 30.701 | 16.051 | 7.80 | 63.23 | 20.33 |
| JSON | 10,000 | 228,896 | 162.026 | 145.514 | 182.970 | 8.04 | 64.54 | 21.78 |
| JSON | 100,000 | 2,388,897 | 619.265 | 612.814 | 736.737 | 8.18 | 68.31 | 25.02 |
| Prepared CSV | 1,000 | 11,905 | 5.381 | 5.538 | 5.175 | 8.02 | 66.87 | 25.02 |
| Prepared CSV | 10,000 | 128,906 | 86.929 | 87.946 | 63.022 | 8.72 | 67.38 | 25.02 |
| Prepared CSV | 100,000 | 1,388,907 | 903.296 | 895.512 | 578.546 | 10.05 | 70.66 | 27.87 |

All six final counts agreed. The first run observed at most two outstanding records in these scale samples and none at completion. Direct CSV on the same vectors took 1,566.386 ms and 748.618 ms at 100,000 rows. Ordering, process warm-up, scheduling, GC and measurement overhead vary. Cgroup charging and process RSS measure different things. Container peaks include earlier tests. These observations provide neither a throughput guarantee nor a memory complexity proof.

The tests cover an export subsystem. The test driver calculates totals. There is no generated Worklog application, storage, command parser or entry point. Production remains `pending-preview` with `behaviorVerified: false`. Safe Patch cannot create the proposed files. Hashes and tests grant no approval, mutation, dependency installation or execution rights.
