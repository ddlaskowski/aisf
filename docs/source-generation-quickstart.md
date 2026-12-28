# Preview the JavaScript CSV exporter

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

Only the JavaScript `node-cli` plan with `csv-export` and the exact path `src/export/csv.js` is eligible. A valid project name may vary. `--feature json-export` and `--feature local-storage` can accompany CSV. Both `--testing standard` and `--testing extended` are accepted. Additional features do not generate additional modules.

## What each step means

| Step | Result |
| --- | --- |
| [Plan](project-planning-quickstart.md) | Normalized intent, proposed paths, requirements and review plans. |
| [Proposal](project-proposals-quickstart.md) | One planned path and its relationships. A review-ready proposal still has pending approval. This command produces no code. |
| Source preview | One JavaScript string with a separate `pending-preview` review, assumptions, risks, checks and rejection criteria. |
| Human approval | A separate decision. The preview neither requests nor records approval. |
| Filesystem application | Unavailable. File existence is unknown. The [mutation assessment](architecture/mutation-boundary-assessment.md) explains why Safe Patch cannot create the proposed file. |

[Input verification](../src/generation/sourceGenerationInput.ts) reconstructs the plan and proposal, checks the existing proposal ID and compares all proposal data. It takes a fresh immutable projection of project, target, responsibilities, requirements, dependencies, related files, checks, risks, compatibility and restrictions. The generator validates the projection again at its input boundary. Project names and human instructions never become JavaScript expressions.

## Reviewed module interface

Generator `node-cli-csv-exporter` version `1.0.1` describes a Node.js 18+ ES module. Its `.js` interpretation must be configured by a future project. The factory supplies no package manifest or sibling record module.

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
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature json-export --file src/export/json.js --json
$LASTEXITCODE
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature csv-export --language typescript --file src/export/csv.ts --json
$LASTEXITCODE
```

These commands return 2 with `unknown-planned-file`, `unsupported-generator-target` and `unsupported-implementation-language` respectively. JSON mode emits a single document. On rejection inspect `error.issues`. There is no source or fallback. Shared records, website assets, tests and manifests are also unsupported. Write, execution, installation, approval and output-file flags are rejected.

| Exit | Meaning |
| --- | --- |
| 0 | Preview or help |
| 1 | Inconsistent plan, proposal, generation input or module structure |
| 2 | Invalid arguments, invalid selection or unsupported generation request |

```powershell
node scripts/run-scenarios.js --suite source-generation
node scripts/run-scenarios.js --suite cli --cli-scope source-generation
```

The test harness compares a reviewed source digest and independent structural checks. It feeds the source to `node --input-type=module --check -` through stdin for syntax only. Guarded API and CLI tests check side effects separately. The [verification guide](generated-csv-behavioral-verification.md) lists the exact source and review identities, historical failures and isolated results for CSV bytes, stream errors, cancellation and backpressure. Only the exact worklog preview had Program V execution authorization. Other configurations sharing the bytes have their own reviews. Future execution requires separate authorization. Run the full legacy regression only in a disposable copy.
