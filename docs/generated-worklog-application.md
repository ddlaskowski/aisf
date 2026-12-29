# Generated Worklog application core

A Worklog session validates entries, owns its collection and calculates working time. The five generated JavaScript modules ran together in a restricted Linux test guest. In the factory, [source preview](source-generation-quickstart.md) displays one module at a time on stdout. It leaves human review at `pending-preview` and `behaviorVerified` at `false`. No file creation, Safe Patch creation, execution, installation, approval or application startup is available through the preview.

## Use the same core from the terminal

The [interactive Worklog guide](generated-worklog-cli.md) covers the separately reviewed seven-module configuration. Add `worklog-cli` alongside `worklog`, `csv-export` and `json-export` to preview its parser and entry point. The five core sources below have identical bytes in both configurations. Each configuration has its own proposals, reviews and explicit test policy.

After building the factory, start `node scripts/verify-generated-worklog-cli.js --interactive` in the factory root with the pinned local image. Type `help` for commands or `exit` to close the synthetic session. The generated main loop owns one instance of `createWorklog()` and never exposes `getForEdit` or `privateNote` as commands.

## Plan and preview

Choose `node-cli`, JavaScript, and exactly the three features below. Standard testing is the default. Extended testing adds one proposed test file. No features are inferred from the name or added automatically. A missing export, `local-storage`, TypeScript or a static site is incompatible with `worklog`.

```powershell
npm.cmd run build
node dist/cli.js governance project-plan --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --json
node dist/cli.js governance project-proposal --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/session.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/entry.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/session.js
```

Use the same options for the three paths under `src/export/`. Each preview reconstructs its single-file proposal and validates an immutable input. Text includes the source between markers. JSON exposes its exact `source` string and identities. Of 12 standard and 13 extended proposals, five per plan support source generation. Only the standard configuration named `worklog` matches the five-module verification policy. The 48 earlier configurations retain their 432 proposal IDs, 28 eligible reviews and 404 unsupported selections.

## Public interfaces

| Virtual path | Exports and responsibilities | Exact ESM specifiers |
| --- | --- | --- |
| `src/worklog/entry.js` | `readFields(input, partial = false)` returns a fresh null-prototype object of validated supplied fields. | None |
| `src/worklog/session.js` | `createWorklog()` returns a frozen object with the eight methods below. | `./entry.js`, `../export/records.js`, `../export/csv.js`, `../export/json.js` |
| `src/export/records.js` | `prepareRecords(columns, records)` returns a frozen column selection and lazy projected records. | None |
| `src/export/json.js` | `createJsonStream(columns, records)` prepares rows internally and returns a Node Readable of UTF-8 bytes. | `node:buffer`, `node:stream`, `./records.js` |
| `src/export/csv.js` | `createCsvStream(columns, records)` receives the prepared selection and rows from the session and returns a Node Readable of UTF-8 bytes. | `node:buffer`, `node:stream` |

| Session method | Result |
| --- | --- |
| `add(input)` | Validate, store a frozen row, allocate a positive integer ID and return a public copy. |
| `update(id, patch)` | Validate a nonempty partial change before replacing the row. Preserve ID, position and omitted fields. Return a public copy. |
| `remove(id)` | Delete an existing row and return `undefined`. |
| `getForEdit(id)` | Return the frozen stored row including `privateNote`. Any holder of the session can use this method. |
| `list()` | Return detached public copies in insertion order. |
| `summary()` | Return `{ count, totalMinutes, totalTime, byDate, byProject }` for the current rows. |
| `exportCsv()` | Capture a public snapshot and stream quoted CSV with a header and CRLF terminators. |
| `exportJson()` | Capture a public snapshot and stream a JSON array with a final LF. |

Each call to `createWorklog()` starts an independent empty Map with ID 1. IDs advance only on successful creation and are never reused. Creation fails if the next ID is no longer a safe integer. Looking up, editing or removing an unknown ID throws `RangeError`. Failed operations preserve stored rows. A caller may retain a frozen edit record or a detached snapshot after a change. Data lives only in memory, at most for the process lifetime. Separate CLI invocations cannot continue an earlier session.

### Entry fields and time

| Field | Contract |
| --- | --- |
| `id` | Allocated by the session. Rejected in input and patches. Present on public copies, absent from exports. |
| `date` | Required exact `YYYY-MM-DD`, Gregorian years 0001–9999 with month lengths and the 4/100/400 leap rule. No parsing through a clock, timezone or locale. |
| `project` | Required nonblank string. Trim outer whitespace, preserve case, Unicode and inner spacing. |
| `minutes` | Required integer number from 1 to 1,440 inclusive. No coercion, fractions or daily cap. |
| `description` | Optional public string, default `""`. |
| `privateNote` | Optional string, default `""`. Only the editing record exposes it through the session API. |

Inputs must be nonempty plain objects with ordinary or null prototypes. Only own data properties with known string keys are accepted, including non-enumerable data. Text rejects unpaired surrogates. Invalid object shape, accessors, unknown keys, missing fields and invalid text raise `TypeError`. Invalid date values and durations raise `RangeError`. Reflection on a hostile Proxy can invoke traps. Use ordinary data from a trusted caller. Validation and field selection provide no authentication or access control.

The session sums minutes as integers. `totalTime` uses unbounded hours, a colon and two minute digits, starting at `0:00`. Groups contain `{ date, minutes }` or `{ project, minutes }`. Date groups sort chronologically by the fixed date string. Project groups sort by JavaScript UTF-16 code units, independent of locale. Names are case-sensitive and retain their original normalization. Multiple entries may share a date. There are no rules for breaks, pay, overtime or billing.

### Export contract

Both formats select `date`, `project`, `minutes`, `description` in this order. A later add, edit or removal leaves an earlier stream's snapshot unchanged. Empty CSV contains the header alone. Empty JSON contains `[]` and LF. CSV doubles embedded quotes and retains multiline cells. JSON keeps minutes numeric. Always check successful completion before using output and discard partial streams after errors. Consumers can cancel a stream without removing entries.

**Privacy depends on field selection.** IDs and private notes are omitted from both exports. Public text may contain sensitive details entered by the caller. Quoting preserves spreadsheet formulas. Review formula-like content before spreadsheet use. See the [original export contract](generated-export-modules.md) and [CSV verification](generated-csv-behavioral-verification.md).

## Reviewed bytes

The fixed manifest begins with `aisf/worklog-session/v1` and LF. Each row below contributes its path, one space, the prefixed content ID and LF, in order. All five modules use content schema 1, UTF-8 without a BOM and one final LF. Lines count LF characters. Total size is 278 lines and 10,196 bytes.

| Path | Generator and version | Lines | Bytes | Content ID |
| --- | --- | ---: | ---: | --- |
| `src/worklog/entry.js` | `node-cli-worklog-entry` 1.0.0 | 41 | 1884 | `sha256:4fc0388cd210d62335a46c99c3215613922e3dc8c3cb04b4346de66c28361dd3` |
| `src/worklog/session.js` | `node-cli-worklog-session` 1.0.0 | 71 | 2159 | `sha256:4414b70cd513d5b9bc852fe6927c448c4ceee6a89a1826fe4498e345c7577647` |
| `src/export/records.js` | `node-cli-export-records` 1.0.0 | 60 | 2217 | `sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe` |
| `src/export/json.js` | `node-cli-json-exporter` 1.0.0 | 25 | 851 | `sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811` |
| `src/export/csv.js` | `node-cli-csv-exporter` 1.0.1 | 81 | 3085 | `sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9` |

| Standard Worklog module | Proposal ID | Source review ID |
| --- | --- | --- |
| `entry.js` | `sha256:ae6e6491cb05e62c94e5b056e3440a3758a2159064c55a7dfabe99de842a36bd` | `sha256:96f95364b6f9c05c5e1088e766c3efb69ea73e79d95782eeb71f4e613d5486a1` |
| `session.js` | `sha256:e6da55f554b80ab306d348befc0d9ab7d68708d1ac6fdcd1384cffd09c3cc241` | `sha256:4a3834cbdd70dc2ba6957fe48858e1505ea938218f8cc409bad11b08d3f9c6f7` |
| `records.js` | `sha256:3f4b77783f2529bbd82b1fe952646c48dc776645ba69896200f5e6dde22a8990` | `sha256:f4065395bf3aa88c810177f69570014b6654c4b39c33e52913fb9600b03071b7` |
| `json.js` | `sha256:9290e3a2db11022484c433bbc2fb5f471fee3cc3172ffee966f151b182aeae5f` | `sha256:8ef069c3faaa6c6f417d321d54d197c609378ab9547da3d115742ccfe1497650` |
| `csv.js` | `sha256:16c402d45bb3f3c244906cec5b20d1176169cd02e92953512e9693ee228b2a62` | `sha256:1f520a28616a5ee7ecac5b7db808ca79937124f738395429aeb86fd5a0ef30f3` |

The source-set fingerprint is `sha256:3b5930c334c695434cb9128229367597b1ce41a6b0eb31401af0cb61c6391590`. The contextual application-set review is `sha256:386e8c4d617c17ae638c36cb3c90ec1cfd76a56e07b0d61b52a351d41b05d5c8`. The [application set](../src/generation/exportModuleSet.ts) uses the `aisf/worklog-application-set-review/v1` domain and binds the configuration, proposals, source reviews, generators, versions, dependencies and restrictions. The original three-module review remains separate. These digests detect changes and grant no permission.

## Verification

The following commands need no Docker access and execute no generated application code.

```powershell
node scripts/run-scenarios.js --suite worklog-generation
node scripts/run-scenarios.js --suite generated-worklog-verification
node scripts/verify-generated-worklog.js --help
node scripts/verify-generated-worklog.js --self-test --json
```

Only run the following dedicated commands with explicit authorization for the corresponding pinned campaign. They require the existing approved local image and restricted Docker Desktop Linux environment. No arguments for source, command, path or image are accepted.

```powershell
node scripts/verify-generated-worklog.js --probe-isolation --json
node scripts/verify-generated-worklog.js --run-pinned-session --json
node scripts/verify-generated-exports.js --run-pinned-worklog --json
node scripts/verify-generated-csv.js --run-pinned-csv --json
```

The [test-only policy](../scripts/verification/generated-worklog/contract.js) pins a separately derived plan, proposal and review contracts, exact bytes and nine edges. The verifier checks the bundle before transport. The guest recomputes the digests and resolves only fixed virtual importer/specifier pairs. Loading the session exercised all nine edges. Fourteen invalid resolutions were rejected. No application project, host module files or persisted sessions were created.

On `desktop-linux`, image `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634` ran Node v24.24.0 with `--pull=never`, no network, a read-only root, no mounts, UID/GID 1000, no capabilities, seccomp and no new privileges. Limits were one CPU, 64 processes, 256 MiB with no extra swap, 128 MiB V8 old space and bounded time and output. The isolation probe and cleanup passed.

| Observed campaign | Passed | Exit |
| --- | ---: | ---: |
| Worklog verifier self-tests | 17/17 | 0 |
| Five generated modules | 183/183 | 0 |
| Three original export modules | 166/166 | 0 |
| Direct CSV | 123/123 | 0 |

### Observed session

The generated application calculated these summaries. The driver checked them against independent expectations and parsed both exports. The same operations in a fresh session produced identical results and bytes.

| Operation | Count | Minutes | Time |
| --- | ---: | ---: | ---: |
| Empty | 0 | 0 | 0:00 |
| Add Oslo Apartment (ID 1, 480) and Fornebu Office (ID 2, 450) | 2 | 930 | 15:30 |
| Change ID 2 to 510 minutes | 2 | 990 | 16:30 |
| Reject invalid duration with `RangeError` and preserve all stored fields | 2 | 990 | 16:30 |
| Remove ID 1 | 1 | 510 | 8:30 |
| Add Łódź – Przystań (ID 3, 90) | 2 | 600 | 10:00 |

Initial CSV and JSON measured 122 and 162 bytes, respectively. Final sizes were 164 and 204 bytes. The earlier three-module demonstration calculated 15.5 hours in its trusted driver. Here the session itself calculated 930 minutes before export.

### Resource observations and limits

Times are single guest observations in milliseconds. Both initial and final streams were checked incrementally against independently computed byte counts and hashes.

| Entries | Insert | Summary | CSV | JSON | Edits / removals | Final entries | Initial / final minutes |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 0.602 | 0.048 | 2.100 | 1.436 | 10 / 5 | 95 | 63,730 / 71,160 |
| 1,000 | 4.585 | 0.216 | 10.430 | 10.233 | 100 / 50 | 950 | 714,340 / 754,980 |
| 10,000 | 72.526 | 3.205 | 206.922 | 79.761 | 1,000 / 500 | 9,500 | 7,202,440 / 7,564,920 |

The largest run sampled 15,342,400 heap bytes and 81,993,728 resident bytes. The container peak to that point was 49,274,880 bytes. These measures have different accounting and include the driver. They do not establish worst-case memory or performance guarantees. The Map grows with stored entries. Listing, summarizing and starting each export allocate a snapshot proportional to entry count. Grouping also holds and sorts distinct keys. Multiple live streams can retain several snapshots. Stream backpressure limits byte production only.

The five-module core ends at the session API. The separate seven-module policy adds a parser and main loop. Neither configuration supplies a standalone package, persistence, authentication or workspace creation.
