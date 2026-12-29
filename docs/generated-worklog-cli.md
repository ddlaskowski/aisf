# Generated Worklog CLI

The isolated demonstration lets you add, edit and remove synthetic work entries, see totals by date and project, and inspect public CSV and JSON exports. One generated application handles the conversation in memory. Exit ends the session and discards all entries.

## Start in PowerShell

Use the factory checkout with its existing development dependencies, Node and the approved local Docker Desktop Linux image. The verifier checks the active `desktop-linux` context and pinned local socket. It never switches contexts, pulls images or installs packages. No API key, application project, manual source files or additional package is needed.

```powershell
Set-Location -LiteralPath 'C:\Users\ddlas\Code\AI Software Factory\software-factory'
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Factory build failed' }
node scripts/verify-generated-worklog-cli.js --interactive
```

Wait for `worklog> `. Enter the following **inside the demonstration**. You can paste several lines together. The example deliberately tries one invalid edit. Type `exit` for a normal close, press Ctrl+C to interrupt, or end input. A new invocation starts empty at ID 1. Supply only synthetic data. The terminal or its surrounding software may retain visible scrollback.

```text
help
summary
add --date 2026-12-01 --project "Oslo Apartment" --hours 8
add --date 2026-12-02 --project "Fornebu Office" --hours 7.5
summary
list
export --format csv
export --format json
edit 2 --minutes 510
summary
edit 1 --minutes -30
summary
remove 1
summary
add --date 2026-12-03 --project "Łódź – Przystań" --minutes 90 --description "Installation, inspection and cleanup"
summary
export --format csv
export --format json
exit
```

The first two entries total 930 minutes (15:30). Editing entry 2 brings the total to 990 minutes (16:30). The negative duration fails syntax validation, leaving the total at 16:30. Removing entry 1 leaves 510 minutes (8:30). The new entry receives ID 3 and brings the final total to 600 minutes (10:00).

## Commands and quoting

Use lowercase commands. Separate arguments with spaces or tabs. Leading and trailing whitespace is allowed.

| Input | Meaning |
| --- | --- |
| `help` | Show commands and quoting rules. |
| `add --date YYYY-MM-DD --project NAME --minutes N` | Add an entry, optionally with `--description TEXT`. |
| `add --project NAME --hours H --date YYYY-MM-DD` | Use decimal hours in place of minutes. |
| `edit ID --project NAME --date YYYY-MM-DD` | Supply one or more changed fields. The same duration and description flags work for edits. |
| `remove ID` | Remove one existing entry. Later additions receive new IDs. |
| `list` | Display public entries in insertion order. |
| `summary` | Display count, whole minutes, time, and groups by project and date. |
| `export --format csv` | Display a CSV snapshot with quoted fields. |
| `export --format json` | Display a JSON snapshot with indentation. |
| `exit` | Receive a closing reply and discard the session. |

Dates must be valid Gregorian calendar dates, years 0001–9999. The project is trimmed and cannot be empty. Descriptions default to the empty string. Text fields allow 1,024 UTF-16 code units each. A bare token may contain Unicode. Use a JSON string with double quotes for spaces, quotes, backslashes, an empty value or text beginning with `--`. Use the literal escapes in this example on one physical line.

```text
edit 2 --project "Ås Øst" --hours 7.25 --description "Check \"north\" wing, C:\\sample\nInspect again 😃"
edit 2 --description ""
```

IDs are positive safe integers without leading zeroes. An entry must be 1–1,440 whole minutes. Minutes use one to four decimal digits without leading zeroes. Hours use one or two integer digits without leading zeroes and up to two fractional digits, separated by a period. The parser scales the fractional part to hundredths and requires an integral number of minutes. It never rounds. The domain validates the final range. Totals can exceed 24 hours.

| Hours | Minutes |
| --- | --- |
| `8` | 480 |
| `7.5` | 450 |
| `7.25` | 435 |
| `1.75` | 105 |
| `0.5` | 30 |
| `0.1` | 6 |
| `0.01` | Rejected for a fractional minute |
| `7.333` | Rejected for excess precision |

An unknown command, malformed quote, duplicate flag, missing option value, unsupported option or simultaneous `--minutes` and `--hours` produces `invalid-command`. The parser leaves required entry fields, range checks, date validity and existing IDs to the session. Missing required data, zero hours, 1,441 minutes or a missing ID produces `invalid-entry`. Failed edits are atomic and failed creations do not advance the ID. Both error types allow the next command.

An export failure yields `export-failed`. The application returns `output-limit` for an oversized result. Shorten descriptions or remove entries before trying again. There is no pagination or export destination. Diagnostic replies contain a fixed code only. Individual replies are UTF-8 JSON followed by LF. The host escapes controls for human display. CSV and JSON text are fields inside the JSON reply. The terminal indents CSV lines and pretty-prints JSON separately from the verified bytes.

## Preview, demonstration and package

- **Factory preview**. Use the existing [preview pipeline](source-generation-quickstart.md) for a single planned path. The preview is read-only and writes only to stdout. Human approval stays `pending-preview`, `behaviorVerified` stays `false`, file creation is forbidden and Safe Patch creation remains unsupported.
- **Isolated demonstration**. The dedicated [development script](../scripts/verify-generated-worklog-cli.js) uses the exact standard configuration named `worklog` and the frozen test authorization below. User input reaches the generated parser as data. The host supplies transport, checks and formatting.
- **Standalone application**. No project, package manifest, executable, persistent storage, user authentication or installation was created. `main(lines, send)` needs a supplied asynchronous iterable and reply writer. A standalone package would need a separate design and authorization.

Select JavaScript `node-cli` with `worklog-cli`, `worklog`, `csv-export` and `json-export`, without `local-storage`. Standard and extended testing permit preview. Neither a name nor a partial feature selection enables the CLI. The three-feature [core](generated-worklog-application.md) explicitly excludes a delivered parser and entry point. Its planned parser consumes the session, its entry point depends only on the parser, and invalid options require a nonzero process exit with empty stdout. The four-feature plan reuses those paths with a pure parser and a session-owning main loop that reports errors and continues. This keeps all earlier identities intact.

```powershell
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/cli.js --json
node dist/cli.js governance project-source-preview --name worklog --template node-cli --feature worklog-cli --feature worklog --feature csv-export --feature json-export --file src/index.js --json
```

## Reviewed modules

Each module uses content schema 1 and UTF-8 with no BOM, LF endings and a single final LF. The manifest consists of `aisf/worklog-cli/v1` plus LF, then each path in this order, a space, its prefixed content ID and LF. There are 397 lines and 14,220 bytes.

| Path | Generator | Version | Lines | Bytes | Content ID |
| --- | --- | --- | ---: | ---: | --- |
| `src/cli.js` | `node-cli-worklog-command` | 1.0.0 | 59 | 2078 | `sha256:455bc476c7654afb94bad06d7f15511e2776676ff33888ef0f4918f9d207e782` |
| `src/index.js` | `node-cli-worklog-main` | 1.0.0 | 60 | 1946 | `sha256:4133f6119d1055f3c0be8ca34bea6923a59108eb2879aafc56211163403705a1` |
| `src/worklog/entry.js` | `node-cli-worklog-entry` | 1.0.0 | 41 | 1884 | `sha256:4fc0388cd210d62335a46c99c3215613922e3dc8c3cb04b4346de66c28361dd3` |
| `src/worklog/session.js` | `node-cli-worklog-session` | 1.0.0 | 71 | 2159 | `sha256:4414b70cd513d5b9bc852fe6927c448c4ceee6a89a1826fe4498e345c7577647` |
| `src/export/records.js` | `node-cli-export-records` | 1.0.0 | 60 | 2217 | `sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe` |
| `src/export/json.js` | `node-cli-json-exporter` | 1.0.0 | 25 | 851 | `sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811` |
| `src/export/csv.js` | `node-cli-csv-exporter` | 1.0.1 | 81 | 3085 | `sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9` |

| Path | Proposal ID | Source review ID |
| --- | --- | --- |
| `src/cli.js` | `sha256:f06db938e65ccec24a2ad78c3281c07fc372efce37d2302e9602f11708d19d80` | `sha256:23e9c1bc47dce9ee6a9c4cb3eb1a08a11f2e7fce8ec46aec8d6f4cd211c70edd` |
| `src/index.js` | `sha256:9b7db74c2b5855af303cc66ab2427a99963b9f609d3d0e28dd462eb11a62eb77` | `sha256:3f2df41687f370e04ad755af61016ba4f67bf0a40aa928c9f1043bc9d8b3eabc` |
| `src/worklog/entry.js` | `sha256:24e8686b8cdb90e69ace5adcd13f38cd8c726d3a1c1960d090aa4a3c4fc277a0` | `sha256:bb5fb14a4d480a60976e8512366bf1c62438b3b56f8538e48d07313f1b102b1a` |
| `src/worklog/session.js` | `sha256:7f40ddf1ed07fc9a3839a9b430df814fe1af71baf1a55ce334f4640dce8c5a7e` | `sha256:31871155d0ee7450c611ce0c0c6290583911dd69fc02f5aa7e0dead24a1fb3d6` |
| `src/export/records.js` | `sha256:af1778cbc1737ae0e70b3306ab8213cda70c887a45aa7d793fa97e3e4b4f16de` | `sha256:f95b5dd87fb17b728ded9d25a17682ea426b4c2fa58f207bd04b19a59c555f83` |
| `src/export/json.js` | `sha256:abd6f516211e18e14e8ef2ca885a148ed70278413385718d6fe0c5e90893d173` | `sha256:d5c75c59e56dc5109a5f419285d35c41fc3355cb41f766d29205583403dcb241` |
| `src/export/csv.js` | `sha256:3b5af9d468c1ba505db8ff0f60e3dd975b1dec2daf56030c969732e8f4b62c64` | `sha256:2a6fbf4dc45f284966d2edcffb3e5d03ae15cd89ac03eb2eb2a06086780695c6` |

- Ordered plan in `aisf/worklog-cli-test-plan/v1` is `sha256:290c4aa0bae647d0cafeb1c38ea68e70777e34b467d798bbf8b2700b9aed066d`.
- Source manifest fingerprint is `sha256:65210d2e0eba3cc73b5870fb84fea53c540323759d58b1466f651d0e439bacbe`.
- Contextual review in `aisf/worklog-cli-application-set-review/v1` is `sha256:c6ce72e08765b3e926306c923ce0dc625a9297624523f81e2f60ad60c5a6f0a5`.

The [test contract](../scripts/verification/generated-worklog-cli/contract.js) binds the configuration, metadata, proposals, source reviews, exact bytes, graph and restrictions. References were independently derived before implementation. The five historical content IDs are unchanged. Reusing these bytes in another project or testing context grants no execution authority.

## Startup and resolution

The host verifies the plan, origins, restrictions, source digests, static imports and application review before a single-use ticket can reach Docker. Each policy issues and consumes only its own tickets. There are no user-supplied image, file, executable, code, argument or transport overrides. The existing CSV, combined export and session policies keep their original commands and limits.

The guest runs only a fixed trusted bootstrap on its Node command line. After checking isolation it acknowledges startup. A separate bounded stdin line carries the seven base64 byte buffers. The guest recomputes all content IDs and the manifest before loading `src/index.js` from memory. Node's synchronous ESM hooks match exact virtual importer and specifier pairs without filesystem fallback. The host validates actual loaded targets and byte identities and all twelve observed edges before displaying the prompt.

| Importer | Allowed specifiers |
| --- | --- |
| `src/cli.js` | None |
| `src/index.js` | `node:buffer`, `./cli.js`, `./worklog/session.js` |
| `src/worklog/entry.js` | None |
| `src/worklog/session.js` | `./entry.js`, `../export/records.js`, `../export/csv.js`, `../export/json.js` |
| `src/export/records.js` | None |
| `src/export/json.js` | `node:buffer`, `node:stream`, `./records.js` |
| `src/export/csv.js` | `node:buffer`, `node:stream` |

The session prepares records for CSV. There is no CSV-to-records import. The bootstrap invokes generated `main` once. It creates one Worklog instance and dispatches each command after `parseCommand(line)`. The trusted driver never computes business results or reconstructs state from previous input. The automated parser tests use the already loaded parser inside the guest.

## Limits and privacy

| Boundary | Enforced limit |
| --- | --- |
| Image | Local Linux amd64 Node v24.24.0, `--pull=never` |
| Image ID | `sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634` |
| Registry digest | `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202` |
| Container | UID and GID 1000, read-only root, no mounts, socket, networking or IPC, no capabilities, no new privileges, seccomp filtering, no persistent container logs |
| Resources | 256 MiB memory, no additional swap, 128 MiB V8 old space, one CPU, 64 processes |
| Automated guest | 90 seconds, 131,072 stdout bytes and 8,192 stderr bytes |
| Owner guest | 600 seconds maximum, 180 seconds idle, 64 commands, 1,065,024 stdout bytes and 8,192 stderr bytes |
| Input | 4,096 UTF-16 code units per command, up to 24,578 UTF-8 bytes after JSON string encoding before LF |
| Output | 16,384 UTF-8 bytes before LF per application response, plus a separate 16,384-code-unit collection cap on export text |

The reader handles LF, CRLF, split UTF-8, several commands in one chunk and an unterminated final command at EOF. It pulls bounded frames and awaits writes. Invalid transport encoding, an overlong command, a broken connection or an exceeded budget closes the session without restarting. Cleanup checks the unique label, exact name and full container ID before removal, then verifies absence.

Only public date, project, minutes and description fields appear in exports. A public entry also has an ID. The core editing API retains its private-note capability, which the grammar never exposes. Text resembling shell commands is inert. There are no file arguments or arbitrary dispatch. The demonstration keeps no command history or entry files. **CSV quoting preserves formula-like text.** A spreadsheet can interpret that text as a formula. Do not treat CSV as sanitized for spreadsheet use.

## Verification

Run the following separately in PowerShell. No option and `--help` display help. Ordinary factory checks and `--self-test` do not need Docker or execute generated source. The probe runs trusted checks only. The last command requires the exact pinned local image. Report mode prints one JSON document. `--interactive` must be used alone.

```powershell
node scripts/verify-generated-worklog-cli.js --help
node scripts/verify-generated-worklog-cli.js --self-test --json
node scripts/verify-generated-worklog-cli.js --probe-isolation --json
node scripts/verify-generated-worklog-cli.js --run-pinned-cli --json
```

| Observed on 29 December 2026 | Result | Exit |
| --- | --- | ---: |
| Verifier self-tests | 23/23 | 0 |
| Isolation and forced timeout cleanup | Passed | 0 |
| Seven-module checks | 246/246, including 111 parser checks | 0 |
| Owner interface | 19 replies received without closing input | 0 |
| Five-module session | 183/183 | 0 |
| Combined exports | 166/166 | 0 |
| Historical CSV | 123/123 | 0 |

All 10,000 hundredth-hour values from 0.00 to 99.99 were checked against an integer reference. Two fresh applications handled the required 17 commands in lockstep. Each started empty, assigned ID 1 and returned all 17 responses before input EOF. The two response streams matched byte for byte, including the initial 122-byte CSV and 162-byte JSON. The resolver also rejected 24 forbidden edges. Separate sessions tested invalid syntax and domain rejection, grouping above 24 hours, privacy, slow consumption, split input, output limits, recovery, EOF and corrupt frames.

Clean EOF, explicit exit and reaching 64 commands returned 0. The interrupt handler returned 130. The Windows console also confirmed closure on Ctrl+C. Overlong input, malformed UTF-8, a disconnected output pipe and real idle and lifetime expirations returned 2 and released the owned containers. A deliberate corrupt data frame returned guest code 2 as required. A failed behavioral assertion would make the verifier return 1. The checks are development evidence only. They leave production execution and approval permissions unchanged.
