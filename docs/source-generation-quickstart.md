# Preview JavaScript export and Worklog modules

Use `governance project-source-preview` to inspect one complete module in memory. It prints the source and a pending human review to stdout. The preview does not inspect a target workspace, open an output file, execute or import the module, install dependencies, apply patches or approve changes.

## Inspect the source

Run from the factory root with its development dependencies available. The build compiles the factory itself into `dist`. The preview works offline without an API key.

```powershell
npm.cmd run build
node dist/cli.js governance project-source-preview --help
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js
```

Read the module between the `BEGIN JAVASCRIPT` and `END JAVASCRIPT` markers. For exact source bytes use the JSON string. The markers and metadata are outside that string.

```powershell
$preview = node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --file src/export/csv.js --json | ConvertFrom-Json
$preview.source
$preview | Select-Object target, language, generatorId, generatorVersion, sourceByteCount, sourceLineCount | Format-List
$preview.proposalId
$preview.contentId
$preview.reviewId
$preview.review
$preview.restrictions
$preview.validationExpectations | Select-Object checkId, expectedSignal
```

Choose a planned path in a JavaScript `node-cli` project.

| Path | Required feature | Public interface |
| --- | --- | --- |
| `src/export/records.js` | `csv-export` or `json-export` or both | `prepareRecords(columns, records)` |
| `src/export/json.js` | `json-export` | `createJsonStream(columns, records)` |
| `src/export/csv.js` | `csv-export` | `createCsvStream(columns, records)` |

For export-only projects the name may vary. You can also select `local-storage` and either `--testing standard` or `--testing extended`. Preview each module separately. To compare all three in the same context, use the same project and both export features every time.

```powershell
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/records.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/json.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --feature json-export --file src/export/csv.js --json
```

The [cooperating module guide](generated-export-modules.md) explains the import, exact identities and the separate isolated Worklog test.

## Preview the Worklog application core

Select `worklog`, `csv-export` and `json-export` explicitly. Choose JavaScript `node-cli` with standard or extended testing. The name alone has no effect. Omitting either export or adding `local-storage` makes this combination invalid. The same configuration also supports all three export paths above.

```powershell
node dist/cli.js governance project-plan --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --json
node dist/cli.js governance project-proposal --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/entry.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/entry.js
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog --feature csv-export --feature json-export --file src/worklog/session.js --json
```

`readFields(input, partial = false)` validates calendar dates, trimmed projects, 1–1,440 whole minutes per entry and optional text. `createWorklog()` owns an in-memory collection, assigns IDs and exposes edits, deletion, public lists, integer totals and grouped summaries. CSV and JSON capture the public fields when requested. A private note is available for editing only.

The [Worklog application guide](generated-worklog-application.md) lists the exact interfaces, identities, isolated test commands and observed results. Separate instances share no state. No application session survives process exit. Preview commands only display source and review information.

## Preview the Worklog command parser and entry point

Add the explicit `worklog-cli` feature to the three Worklog features above. This reuses the planned files and leaves the five-module contract intact. The four-feature plan has a stateless parser, an entry point that owns a session, and a recoverable error response for each invalid command. The earlier plan explicitly excludes delivery of those modules.

```powershell
node dist/cli.js governance project-plan --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --json
node dist/cli.js governance project-proposal --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/index.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/cli.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/index.js --json
```

Remove `--json` for text output. The seven previews include `parseCommand(line)` in `src/cli.js` and `main(lines, send)` in `src/index.js`. The latter consumes an asynchronous iterable and sends one JSON line per command. Both testing levels permit preview. Changing the project name or testing level changes contextual identities.

Only the standard configuration named `worklog` is pinned for the [isolated terminal](generated-worklog-cli.md). Run `node scripts/verify-generated-worklog-cli.js --interactive` separately from the factory root for a bounded, synthetic session. The standalone package, storage and project creation remain future work.

## What each step means

| Step | Result |
| --- | --- |
| [Plan](project-planning-quickstart.md) | Normalized intent, proposed paths, requirements and review plans. |
| [Proposal](project-proposals-quickstart.md) | One planned path and its relationships. A review-ready proposal still has pending approval. This command produces no code. |
| Source preview | One JavaScript string with a separate `pending-preview` review, assumptions, risks, checks and rejection criteria. |
| Human approval | A separate decision. The preview neither requests nor records approval. |
| Filesystem application | Unavailable. File existence is unknown. The [mutation assessment](architecture/mutation-boundary-assessment.md) explains why Safe Patch cannot create the proposed file. |

[Input verification](../src/generation/sourceGenerationInput.ts) reconstructs the plan and proposal, checks the existing proposal ID and compares all proposal data. It takes a fresh immutable projection of project, target, responsibilities, requirements, dependencies, related files, checks, risks, compatibility and restrictions. The generator validates the projection again at its input boundary. Project names and human instructions never become JavaScript expressions.

## Shared records and JSON

`prepareRecords` copies and freezes the public column names and returns those columns with a lazy async iterable named `records`. Each projected row has a null prototype. It contains only selected own data fields. Missing, undefined and null values become null. The shared module accepts Unicode text, finite numbers, booleans and bigints. Select public columns explicitly.

`createJsonStream` imports `prepareRecords` from `./records.js`. Its UTF-8 byte stream contains one array followed by LF. Each object follows the column list, even for integer-looking names. JSON rejects bigint. If the producer fails, discard any partial bytes. Check successful completion before parsing. The preview itself never resolves the import.

## CSV

Generator `node-cli-csv-exporter` version `1.0.1` describes a Node.js 18+ ES module. Its `.js` interpretation must be configured by a future project. CSV takes an iterable directly. The caller can supply the shared module’s projected rows. The factory supplies no package manifest.

The only export is `createCsvStream(columns, records)`. The [fixed template](../src/generation/generators/nodeCliCsvExporter.ts) defines the following behavior for review. The [isolated worklog test](generated-csv-behavioral-verification.md) passed 123 of 123 checks on Node v24.24.0. This result leaves the preview pending and `behaviorVerified` false.

- `columns` is a nonempty array of unique, nonblank string keys. Their exact order determines the header and every row. The caller chooses which fields are public.
- `records` is a synchronous or asynchronous iterable of plain objects with ordinary or null prototypes. The caller supplies both arguments. No import from `records.js` is assumed.
- A callable async iterator takes precedence. Only a null or undefined async method allows synchronous fallback. The exporter looks up the chosen method once and calls it with the original receiver after the header.
- Synchronous iteration uses `for...of`. Both loops validate and encode directly. A `then` data field follows normal cell rules. A selected getter or function fails the stream without being called. Unselected getters and functions stay untouched. Version 1.0.0 could read a getter or let a callable `then` substitute an entire row.
- A raw Promise is an invalid record, even if already fulfilled. An async producer may resolve a Promise itself and supply a plain object. The exporter sees only the value the producer supplies.
- The result is a Node `Readable` of UTF-8 bytes. `Readable.from` pulls an async generator with stream backpressure. The header comes first, even with no records. Each row is encoded separately. Consumers must not rely on chunk boundaries.
- Every cell is quoted. Embedded double quotes are doubled. Commas and embedded line breaks are preserved. Records end with CRLF. Missing own properties, `null`, `undefined` and empty strings all yield empty fields. Other accepted values are strings, finite numbers, booleans and bigints.
- Invalid columns or a missing iterable cause a synchronous error. Invalid records, selected accessors, unsupported cells, unpaired surrogates in data or iteration errors can fail the stream after partial output. The consumer must handle errors.
- **Spreadsheet risk** remains high. Quoting preserves formula-like text in headers and cells. It does not neutralize formulas. Agree on a policy for untrusted data and test it before spreadsheet use.

## Compare identities

```powershell
$proposal = node dist/cli.js governance project-proposal --name worklog --template node-cli --feature csv-export --file src/export/csv.js --json | ConvertFrom-Json
$other = node dist/cli.js governance project-source-preview --name timesheets --template node-cli --feature csv-export --file src/export/csv.js --json | ConvertFrom-Json
$preview.proposalId -eq $proposal.proposalId
$preview.contentId -eq $other.contentId
$preview.reviewId -eq $other.reviewId
```

The expected answers are `True`, `True` and `False`.

| Identifier | What it covers |
| --- | --- |
| `proposalId` | The verified single-file proposal, using the existing canonical identity. |
| `contentId` | SHA-256 of exactly `source` encoded in UTF-8, no BOM, LF line endings and one final LF. The line count counts those LFs. The CSV delimiter escapes in the module are literal source characters. |
| `reviewId` | SHA-256 of `aisf/generated-source-review/v1`, one LF and canonical JSON of the [review context](../src/generation/sourceGenerationReview.ts). This binds the proposal, content, target, generator and version, schema, restrictions and review details. |

All three use the `sha256:` prefix for change detection. They grant no authority. For schema 1, the review context excludes `ok`, `source`, `sourceByteCount`, `sourceLineCount` and `reviewId`. It includes `contentId`. The [shared encoding](../src/planning/reviewIdentity.ts) orders keys and unordered array encodings by code unit, omits undefined object properties and retains nulls. Source characters are never reordered.

## Rejections and verification

```powershell
node dist/cli.js governance project-source-preview --name worklog --template node-cli --file src/export/csv.js --json
$LASTEXITCODE
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature json-export --file src/cli.js --json
$LASTEXITCODE
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --language typescript --file src/export/csv.ts --json
$LASTEXITCODE
```

These commands return 2 with `unknown-planned-file`, `unsupported-generator-target` and `unsupported-implementation-language` respectively. JSON mode emits a single document. On rejection inspect `error.issues`. There is no source or fallback. Only the four-feature Worklog CLI configuration supports its application entry point. Website assets, tests and manifests remain unsupported. Write, execution, installation, approval and output-file flags are rejected.

| Exit | Meaning |
| --- | --- |
| 0 | Preview or help |
| 1 | Inconsistent plan, proposal, generation input or module structure |
| 2 | Invalid arguments, invalid selection or unsupported generation request |

```powershell
node scripts/run-scenarios.js --suite source-generation
node scripts/run-scenarios.js --suite export-generation
node scripts/run-scenarios.js --suite worklog-generation
node scripts/run-scenarios.js --suite generated-worklog-verification
node scripts/run-scenarios.js --suite generated-exports-verification
node scripts/run-scenarios.js --suite cli --cli-scope source-generation
```

The test harness checks each reviewed source digest and independently inspects module structure. It feeds the source to `node --input-type=module --check -` through stdin for syntax only. Guarded API and CLI tests check side effects separately. The [verification guide](generated-csv-behavioral-verification.md) lists the exact source and review identities, historical failures and isolated results for CSV bytes, stream errors, cancellation and backpressure. Program VI verified the exact CSV-only and combined Worklog configurations under separate authorizations. Program VII verified the five-module session separately in the standard Worklog configuration. Program VIII verified the seven-module terminal under a fourth policy. Other configurations sharing the bytes have their own reviews. Further behavioral execution needs explicit authorization. Run the full legacy regression only in a disposable copy.
