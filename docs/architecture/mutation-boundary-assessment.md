# Mutation boundaries in AI Software Factory

Reviewed the v14.5 implementation at `63081fb` for v14.6. A project proposal describes one planned path. The file's existence, contents, permissions and suitability for a patch are **unknown**. A human can assess the specification while every execution path stays closed.

## Safe Patch compatibility

[PatchOperation](../../src/patchEngine/patchTypes.ts), [validatePatch](../../src/patchEngine/validatePatch.ts) and [applySafePatch](../../src/patchEngine/applySafePatch.ts) operate on one supplied string. The engine has no path, approval, I/O or transaction parameter. [applyOperation](../../src/tools/fileEditor.ts) owns the actual disk write.

| Capability | Safe Patch | Evidence and legacy behavior |
| --- | --- | --- |
| Transform an existing buffer | supported | `replace` (string or exact target), `insertAfter` and `appendSafe`. The validator checks duplicate declarations and operation-specific constraints. No native `insertBefore`. |
| Modify an existing file on disk | conditional | The editor requires an existing readable target for `modify` with a patch. It writes the resulting text only for a changed, accepted operation. Replace needs one nonempty match. Insertion needs a unique anchor, nonempty content and acceptable import placement. Append rejects empty content and imports or requires. |
| Create a file | unsupported | No creation operation. Editor `create`, `replace` and content-only `modify` can write a missing file independently of the engine. A patch attempt can ensure a parent directory before checking existence. |
| Replace an entire file | unsupported as an operation | An exact replace can conditionally span the entire nonempty buffer if validation succeeds. There is no distinct whole-file primitive or protection against matching the full text. The editor can directly overwrite with a string. |
| Delete a file | unsupported | Replacing matched text with empty text leaves a file. The editor's separate `delete` requires `allowDelete`, false by default. The current orchestration skips deletes and passes false. |
| Empty file | conditional | Empty text has no nonempty match or anchor. Valid `appendSafe` accepts an empty source and prepends a newline. This cannot create a missing file. The changeset schema rejects blank whole-file payloads. |
| Multiple files | unsupported | One buffer per call. A selected repair target restricts non-delete operations to at most one path. A legacy changeset without a selected target can contain multiple paths. |
| Failure and recovery | conditional | A skipped patch returns the original text, reason and confidence. Success retains before/after strings. No automatic backup, restore, atomic group commit or rollback on later validation failure. |
| Actual target state and future patch acceptance | unknown | No target workspace is inspected. A creation proposal remains unsupported even after human review. An existing target would need a separate modification review. |

## Where changes occur

1. [CLI run](../../src/cli.ts) loads the orchestrator only for the existing repair workflow. [runTask](../../src/orchestrator/runTask.ts) prevalidates bugfixes, classifies failures and may stop for strategy, evidence, regression, policy or retry decisions. [Context selection](../../src/repair/contextAwareRepairTarget.ts) uses a parsed stack frame, error context and direct dependencies. [Repair intent](../../src/repair/repairIntentBuilder.ts) records single-file scope. `restrictOperationsToContextAwareTarget` filters only when there is a target.
2. With evidence, [patch policy](../../src/repair/repairPatchPolicy.ts) distinguishes normal, conservative and manual review. A blocked initial policy clears the changeset. A blocked retry stops. [Patch intent](../../src/repair/patchIntentGuard.ts) checks target alignment, distinct files and broad import rewrites. `validateAndSavePatchIntent` records the result when intent and operations exist. The caller does **not** condition approval on its `ok` value. Missing context can skip these checks. See the [isolated repair results](repair-regression-investigation.md).
3. [requestApplyApproval](../../src/orchestrator/approvals.ts) prompts for a nonempty changeset unless `--yes` or `SOFTWARE_FACTORY_YES=1` is in force. `applyNonDeleteOperations` calls the editor sequentially. `normalizeInsideRepo` checks resolved relative paths and rejects `.env` and names ending in `.env`. This lexical check does not establish physical containment through links. The editor itself has no approval callback.
4. The editor dispatches recognized typed patches to Safe Patch. Legacy `applyPatchToContent` can directly replace the first match or insert before/after an anchor. Its fallback append goes through `guardedLegacyAppend` and Safe Patch. Whole-file writes ensure parents and use `writeFile` without exclusive creation. Successful validation after editing does not imply a reversible change.
5. [Allowed commands](../../src/tools/commandRunner.ts) include repository scripts and Node validation, which can have their own effects. For a classified external missing package, `runTask` checks the name, package manifest, prior attempts and two-install limit, then invokes npm and revalidates. This separate branch can affect the package manifest, lock and dependencies before changeset approval. It has no role in planning.
6. [Git helpers](../../src/tools/gitTool.ts) inspect status, optionally create a branch (`--branch`) and stage eligible existing paths for `--commit` after successful validation. Dirty repositories require continuation or legacy auto-approval. Candidates can come from Git status. A normal commit can include already staged work. There is no push or automatic Git recovery in this path.

## Other writes and documentation scope

| Class | Boundaries and examples |
| --- | --- |
| Configuration | Legacy editor operations may target configuration. [writeGovernanceConfigExample](../../src/repair/governanceConfigExample.ts) writes only the example. [Config load](../../src/governance/configLoadPreview.ts) and [snapshot lock](../../src/governance/configSnapshotLock.ts) have explicit artifact writers. They do not activate policy. |
| Repair evidence | [initRun and saveStateFile](../../src/orchestrator/state.ts), `runTask`, [failure memory](../../src/repair/failureMemory.ts), analytics and the run index write repair records and reports under `.factory`. These are separate from target source edits. |
| Governance reports | [Evidence packs](../../src/repair/governanceEvidencePack.ts), [archives](../../src/repair/governanceArchive.ts), exports and older preview artifact writers can persist review data. New project planning and proposal previews use stdout only. |
| Tests and development | [Scenario runner](../../scripts/run-scenarios.js) scaffolds and restores fixtures, removes scenario dependency and run directories and writes diagnostics. Run the default suite in a disposable copy. TypeScript builds update the factory's own `dist`. Neither grants product permissions. |

The historical README's “sole mutation layer” wording describes the intended [controlled generation boundary](../../src/governance/controlledProjectGenerationMutationBoundaryContract.ts). It does not describe every legacy write. Creation is forbidden there. Its `safePatchRequired: false` is not permission to bypass Safe Patch. Modification is Safe-Patch-only and multi-file mutation is forbidden. [Approval contracts](../../src/governance/controlledProjectGenerationApprovalBoundaryContract.ts) and [runtime diagnostics](../../src/governance/controlledRuntimeSafety.ts) are descriptive.

## Separate engineering work

- Preserve typed patches through [changesSchema](../../src/schemas/changes.schema.ts). An isolated `changesSchema.parse` probe on one `modify` operation each showed that nonempty `content` on string-target `replace`, `insertAfter` and `appendSafe` matched the legacy union branch first. Only `content` survived. Exact-target `replace` with `replacement` survived intact. [parseWithSchema](../../src/tools/jsonGuard.ts) returns that parsed data. Dispatch can therefore differ from the supplied operation on schema-parsed paths. Add round-trip tests and discriminate patch shapes before changing dispatch. Initial deterministic fixes can bypass this schema.
- Review whether missing target evidence and failed patch intent should stop changes. Separate legacy direct writes from any controlled path, check real containment and expected preimages, and specify manual recovery and conflict handling. Each would change production behavior and needs separate authorization.
- Keep future text generation independent of all editors and shell commands. Any new file creation design would require a distinct capability review. This investigation changes no engine, approval, policy or repair behavior.
