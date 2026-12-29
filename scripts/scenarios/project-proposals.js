const assert = require("node:assert/strict");
const { check } = require("./check");
const { directSafety } = require("./project-proposal-safety");
const { cli, rendering } = require("./project-proposal-cli");
// Keep unrelated runner selections independent of the compiled proposal API.
const createProjectPlan = input => require("../../dist/planning/projectPlan.js").createProjectPlan(input);
const change = () => require("../../dist/planning/projectChangeProposal.js");
const createProjectChangeProposal = (plan, file) => change().createProjectChangeProposal(plan, file);
const projectChangeProposalId = proposal => change().projectChangeProposalId(proposal);

const csv = { name: "worklog", template: "node-cli", features: ["csv-export"] };
const shared = { ...csv, features: ["csv-export", "json-export"] };
const site = { name: "portfolio", template: "static-site", features: ["gallery"] };
const csvFile = "src/export/csv.js";
const records = "src/export/records.js";

function proposal(plan, file) {
  const result = createProjectChangeProposal(plan, file);
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.target.plannedPath, file);
  assert.equal(result.target.mutationPolicy, "no-write");
  assert.equal(result.reviewStatus, "review-ready");
  assert.ok(result.readonly && result.previewOnly && result.stdoutOnly && result.review.humanReviewRequired);
  assert.equal(result.review.approvalStatus, "pending-preview");
  assert.equal(result.review.gates.length, plan.approvalPlan.gates.length);
  for (const gate of result.review.gates) {
    const source = plan.approvalPlan.gates.find(row => row.gateId === gate.gateId);
    assert.ok(gate.requiredFor.length && gate.requiredFor.every(id => source.requiredFor.includes(id)));
    assert.equal(gate.decisionStatus, "pending-preview");
    assert.equal(gate.approvalPolicy, "manual-approval-required");
  }
  for (const key of ["executionAllowed", "fileWriteAllowed", "automaticApprovalAllowed", "approvalPersistenceAllowed"]) {
    assert.equal(result.restrictions[key], false);
  }
  for (const [key, value] of Object.entries(result.restrictions)) {
    if (/(Allowed|Enabled|Approved)$/.test(key)) assert.equal(value, false, key);
  }
  assert.equal(result.restrictions.singleFileMutationOnly, true);
  assert.equal(result.restrictions.safePatchEngineOnly, true);
  assert.equal(result.compatibility.proposedOperation, "create-file");
  assert.equal(result.compatibility.filesystemStateVerified, false);
  assert.equal(result.compatibility.filesystemState, "unknown");
  assert.equal(result.compatibility.creationPolicy, "forbidden");
  assert.equal(result.compatibility.safePatchRequired, true);
  assert.equal(result.compatibility.safePatchCompatibility, "unsupported");
  assert.ok(result.requirements.length && result.validationExpectations.length && result.risks.length && result.recovery.steps.length);
  assert.ok(result.validationExpectations.every(row => row.executionPolicy === "no-execute"));
  assert.ok(result.dependencies.every(row => row.installationPolicy === "no-install"));
  assert.ok(result.recovery.steps.every(row => row.executionStatus === "not-executed"));
  assert.match(result.proposalId, /^sha256:[a-f0-9]{64}$/);
  assert.equal(projectChangeProposalId(result), result.proposalId);
  assert.doesNotMatch(JSON.stringify(result), /"(content|sourceCode|generatedContent|patch|operations|command|commandPreview|generatedAt|score|approvalToken)":/);
  return result;
}

function rejected(plan, path, expected, code) {
  const result = createProjectChangeProposal(plan, path);
  assert.equal(result.ok, false);
  assert.equal(result.reviewStatus, "blocked");
  assert.equal(result.error.code, expected);
  assert.ok(result.error.issues.some(row => row.code === code && row.field && row.message), JSON.stringify(result.error));
  assert.equal(result.target, undefined);
  assert.equal(result.proposalId, undefined);
  assert.equal(result.restrictions.executionAllowed, false);
  assert.deepEqual(createProjectChangeProposal(plan, path), result);
}

const units = [
  check("proposal-csv-traceability", () => {
    const plan = createProjectPlan(csv);
    const result = proposal(plan, csvFile);
    assert.deepEqual(result.project, plan.intent);
    assert.equal(result.target.fileRole, "source");
    assert.equal(result.target.fileType, "javascript");
    assert.match(result.target.purpose, /CSV/);
    assert.deepEqual(result.requirements, plan.blueprint.requirements.filter(row => row.id === "csv-export"));
    assert.match(result.requirements[0].technical, /quotes/);
    assert.deepEqual(result.dependencies.map(row => row.packageName), ["node:stream"]);
    assert.deepEqual(result.relatedFiles.map(row => [row.plannedPath, row.relationship]), [
      ["src/cli.js", "used-by"], [records, "depends-on"], ["test/csv-export.test.js", "used-by"]
    ]);
    assert.equal(result.validationExpectations[0].checkId, "check-csv-export");
    assert.match(result.validationExpectations[0].expectedSignal, /multiline/);
    assert.deepEqual(result.risks.map(row => [row.riskId, row.severity]), [["risk-csv-export", "high"]]);
    assert.match(result.risks[0].description, /formulas/);
    assert.match(result.risks[0].mitigations.join(" "), /spreadsheet/);
    assert.equal(result.recovery.steps[0].stepId, "recover-csv-export");
    assert.ok(result.review.rejectionCriteria.length && result.nonGoals.length);
    assert.deepEqual(result.review.gates.map(row => row.requiredFor), [
      ["csv-export"], [csvFile], ["node:stream"], ["check-csv-export"], ["risk-csv-export"], ["recover-csv-export"]
    ]);
  }),
  check("proposal-shared-contributors-and-reverse-links", () => {
    const plan = createProjectPlan(shared);
    const result = proposal(plan, records);
    assert.equal(result.target.requirementId, "node-cli");
    assert.deepEqual(result.target.relatedFeatures, shared.features);
    assert.deepEqual(result.requirements.map(row => row.id), ["csv-export", "json-export", "node-cli"]);
    assert.deepEqual(result.relatedFiles.map(row => row.plannedPath), [csvFile, "src/export/json.js"]);
    assert.deepEqual(result.dependencies.filter(row => row.packageName === "node:stream").map(row => row.requiredBy), [shared.features]);
    assert.deepEqual(result.risks.map(row => row.riskId), ["risk-csv-export", "risk-json-export", "risk-node-cli"]);
    assert.deepEqual(result.validationExpectations.map(row => row.checkId), ["check-csv-export", "check-json-export", "check-node-cli"]);
    assert.deepEqual(result.recovery.steps.map(row => row.stepId), ["recover-csv-export", "recover-json-export", "recover-node-cli"]);
    assert.deepEqual(result.review.gates[1].requiredFor, [records]);
    const single = proposal(plan, csvFile);
    assert.deepEqual(single.requirements.map(row => row.id), ["csv-export"]);
    assert.deepEqual(single.dependencies.map(row => row.packageName), ["node:stream"]);
    assert.ok(!single.risks.some(row => row.riskId === "risk-json-export"));
  }),
  check("proposal-gallery-and-contact-form", () => {
    const gallery = proposal(createProjectPlan(site), "gallery.html");
    assert.match(gallery.target.purpose, /captions/);
    assert.deepEqual(gallery.relatedFiles.map(row => row.plannedPath), ["assets/styles.css", "checks/accessibility.md", "checks/gallery.md", "index.html"]);
    assert.match(gallery.validationExpectations.find(row => row.checkId === "check-gallery").expectedSignal, /captions/);
    const multilingual = proposal(createProjectPlan({ ...site, features: ["gallery", "multilingual"] }), "gallery.html");
    const languageCheck = multilingual.validationExpectations.find(row => row.checkId === "check-multilingual");
    assert.deepEqual(languageCheck.relatedCheckFiles, ["checks/languages.md"]);
    assert.match(languageCheck.expectedSignal, /translated captions/);
    assert.deepEqual(multilingual.requirements.map(row => row.id), ["gallery"]);
    assert.deepEqual(gallery.dependencies.map(row => row.packageName), ["CSS Grid"]);
    assert.doesNotMatch(JSON.stringify(gallery), /node:|node-cli|src\/cli|csv-export/);
    const plan = createProjectPlan({ ...site, features: ["contact-form", "multilingual"] });
    const target = plan.filePlan.entries.find(row => row.fileType === "html" && row.requirementId === "contact-form");
    const contact = proposal(plan, target.plannedPath);
    assert.match(contact.target.purpose, /inert form/);
    assert.match(contact.requirements[0].technical, /Do not configure an endpoint, transmit data or embed credentials/);
    assert.match(contact.limitations.join(" "), /backend design and human approval/);
    assert.match(contact.validationExpectations[0].expectedSignal, /nor a pointer action may submit/);
    assert.doesNotMatch(JSON.stringify(contact), /https?:\/\/|"(endpoint|credentials|token|password)":/);
  }),
  check("proposal-typescript-and-testing", () => {
    const plan = createProjectPlan({ ...csv, language: "typescript", testing: "extended" });
    const result = proposal(plan, "src/export/csv.ts");
    assert.equal(result.project.language, "typescript");
    assert.equal(result.target.fileType, "typescript");
    assert.deepEqual(result.validationExpectations.map(row => row.checkId), ["check-csv-export", "check-extended", "check-types"]);
    assert.deepEqual(result.validationExpectations.find(row => row.checkId === "check-types").requiredBy, ["tsconfig.json"]);
    assert.deepEqual(result.dependencies.map(row => row.packageName), ["@types/node", "node:stream", "typescript"]);
    assert.ok(result.risks.some(row => row.riskId === "risk-toolchain"));
    assert.ok(result.recovery.steps.some(row => row.stepId === "recover-toolchain"));
    rejected(plan, csvFile, "INVALID_FILE_SELECTION", "unknown-planned-file");
  }),
  check("proposal-exact-path-and-feature-selection", () => {
    const plan = createProjectPlan(csv);
    for (const value of [undefined, null, ""]) rejected(plan, value, "INVALID_FILE_SELECTION", "missing-file");
    for (const value of [[], [csvFile], [csvFile, records]]) rejected(plan, value, "INVALID_FILE_SELECTION", "multiple-files");
    for (const value of [42, {}, true, " ", "src", "src/", "src/export/", "/src/index.js", "C:\\src\\index.js", "C:src/index.js",
      "\\\\server\\share\\src\\index.js", "\\\\?\\C:\\src\\index.js", "src\\index.js", "../x.js", "./src/index.js",
      "src//index.js", "src/./index.js", "src/../index.js", "src/*.js", "src/?.js", "src/[i]ndex.js", "src/index.js.",
      "src/index.js ", " src/index.js", "src/index.js:stream", "NUL.js", "src/com1.txt", "aux/test.js", "src/CON.js", "LPT9.js",
      ".env", "src/index.js\n", "a\0b.js", "src%2findex.js", "src/index.js,README.md", "$(id)", "a.js;run", "--exec=abc.js"]) {
      rejected(plan, value, "INVALID_FILE_SELECTION", "invalid-path");
    }
    for (const path of ["SRC/index.js", "src/index.JS", "src/cli.ts", "src/export/json.js", "gallery.html", "package-lock.json"]) {
      rejected(plan, path, "INVALID_FILE_SELECTION", "unknown-planned-file");
    }
    rejected(createProjectPlan({ ...csv, features: [] }), csvFile, "INVALID_FILE_SELECTION", "unknown-planned-file");
  }),
  check("proposal-broken-references-and-corrections", () => {
    const plan = createProjectPlan(shared);
    const original = proposal(plan, records);
    const target = row => row.filePlan.entries.find(file => file.plannedPath === records);
    const cases = [
      ["missing-requirement", p => { p.blueprint.requirements = p.blueprint.requirements.filter(row => row.id !== "csv-export"); }],
      ["missing-reference", p => target(p).relatedFeatures.pop()],
      ["unknown-reference", p => target(p).relatedFeatures.push("gallery")],
      ["duplicate-reference", p => target(p).relatedFeatures.push("csv-export")],
      ["unknown-reference", p => target(p).dependsOn.push("not-planned.js")],
      ["inconsistent-target", p => { target(p).requirementId = "gallery"; }],
      ["inconsistent-target", p => { target(p).fileRole = "test"; }],
      ["ambiguous-target", p => p.filePlan.entries.push({ ...target(p) })],
      ["ambiguous-target", p => p.filePlan.entries.push({ ...target(p), plannedPath: records.toUpperCase() })],
      ["unknown-reference", p => p.filePlan.entries.push({ ...target(p), plannedPath: "src/other.js" })],
      ["inconsistent-project", p => { p.ok = false; }],
      ["inconsistent-project", p => { p.intent.name = "elsewhere"; }],
      ["inconsistent-project", p => { p.blueprint.title = "elsewhere"; }],
      ["missing-reference", p => p.dependencyPlan.entries.pop()],
      ["duplicate-reference", p => p.dependencyPlan.entries[0].requiredBy.push(p.dependencyPlan.entries[0].requiredBy[0])],
      ["unknown-reference", p => p.validationPlan.checks[0].requiredBy.push("unknown")],
      ["missing-reference", p => p.validationPlan.checks.shift()],
      ["duplicate-reference", p => p.validationPlan.checks.push(p.validationPlan.checks[0])],
      ["duplicate-reference", p => p.approvalPlan.gates[1].requiredFor.push(records)],
      ["missing-reference", p => p.approvalPlan.gates.pop()],
      ["unknown-reference", p => p.approvalPlan.gates[0].requiredFor.push("gallery")],
      ["missing-reference", p => p.riskPlan.risks.shift()],
      ["missing-reference", p => p.rollbackPlan.steps.pop()],
      ["incomplete-description", p => { target(p).purpose = "  "; }],
      ["incomplete-description", p => { p.blueprint.requirements[0].functional = ""; }],
      ["incomplete-description", p => { p.validationPlan.checks[0].expectedSignal = ""; }],
      ["incomplete-description", p => { p.riskPlan.risks[0].recommendations = []; }],
      ["incomplete-description", p => { p.rollbackPlan.steps[0].description = ""; }]
    ];
    for (const [code, corrupt] of cases) {
      const fixture = structuredClone(plan);
      corrupt(fixture);
      rejected(fixture, records, "INCONSISTENT_PROJECT_PLAN", code);
      Object.assign(fixture, structuredClone(plan));
      assert.deepEqual(proposal(fixture, records), original);
    }
    const unsupported = createProjectPlan({ ...csv, features: [] });
    unsupported.filePlan.entries.push(target(plan));
    rejected(unsupported, records, "INCONSISTENT_PROJECT_PLAN", "unknown-reference");
  }),
  check("proposal-safe-patch-capabilities", () => {
    const { safePatchCompatibility } = change();
    for (const operation of ["replace", "insertAfter", "appendSafe"]) assert.equal(safePatchCompatibility(operation), "supported");
    for (const operation of ["create-file", "replace-file", "delete-file", "insertBefore", "multi-file"]) {
      assert.equal(safePatchCompatibility(operation), "unsupported");
    }
    assert.equal(safePatchCompatibility("modify-existing-file"), "conditional");
    assert.equal(safePatchCompatibility("unverified"), "unknown");
    const preview = proposal(createProjectPlan(csv), csvFile);
    preview.review.approvalStatus = "approved";
    assert.equal(safePatchCompatibility(preview.compatibility.proposedOperation), "unsupported");
    assert.equal(preview.restrictions.executionAllowed, false);
    assert.equal(preview.restrictions.fileWriteAllowed, false);
  }),
  check("proposal-risk-approval-and-mutation-conflicts", () => {
    const plan = createProjectPlan(csv);
    for (const [code, corrupt] of [
      ["risk-conflict", p => { p.riskPlan.risks[0].severity = "low"; }],
      ["risk-conflict", p => { p.validationPlan.checks[0].riskLevel = "low"; }],
      ["risk-conflict", p => { p.filePlan.entries[0].riskLevel = "critical"; }],
      ["approval-conflict", p => { p.approvalPlan.gates[0].decisionStatus = "approved-preview-only"; }],
      ["approval-conflict", p => { p.approvalPlan.gates[0].requiresHumanApproval = false; }],
      ["approval-conflict", p => { p.approvalPlan.projectGenerationApproved = true; }],
      ["approval-conflict", p => { p.summary.pendingApprovals = 0; }],
      ["approval-conflict", p => { p.blueprint.sections[0].status = "blocked"; }],
      ["inconsistent-project", p => { p.summary.counts.riskPlan = 0; }],
      ["mutation-conflict", p => { p.restrictions.automaticApprovalAllowed = true; }],
      ["mutation-conflict", p => { p.filePlan.entries[0].mutationPolicy = "write"; }],
      ["mutation-conflict", p => { p.filePlan.fileWriteAllowed = true; }],
      ["mutation-conflict", p => { p.approvalPlan.gates[0].previewOnly = false; }],
      ["mutation-conflict", p => { p.readonlyContract.runtimeAutonomyEnabled = true; }],
      ["mutation-conflict", p => { p.validationPlan.checks[0].executionPolicy = "execute"; }],
      ["mutation-conflict", p => { p.rollbackPlan.steps[0].executionStatus = "done"; }],
      ["mutation-conflict", p => { p.contracts.mutation.find(row => row.group === "fileCreation").mutationPolicy = "safe-patch-only"; }],
      ["mutation-conflict", p => { p.contracts.mutation.find(row => row.group === "safePatchBoundary").safePatchRequired = false; }]
    ]) {
      const fixture = structuredClone(plan);
      corrupt(fixture);
      rejected(fixture, csvFile, "INCONSISTENT_PROJECT_PLAN", code);
    }
    for (const [key, value] of Object.entries(plan.restrictions)) {
      if (typeof value !== "boolean") continue;
      const fixture = structuredClone(plan);
      fixture.restrictions[key] = !value;
      rejected(fixture, csvFile, "INCONSISTENT_PROJECT_PLAN", "mutation-conflict");
    }
    const corrected = proposal(plan, csvFile);
    assert.equal(corrected.reviewStatus, "review-ready");
    assert.equal(corrected.compatibility.safePatchCompatibility, "unsupported");
  }),
  check("proposal-id-normalization-and-order", () => {
    const plan = createProjectPlan(shared);
    const original = proposal(plan, records);
    for (const features of [["json-export", "csv-export"], ["json-export", "csv-export", "CSV-EXPORT"]]) {
      const equivalent = createProjectPlan({ ...shared, name: " worklog ", template: "NODE-CLI", features });
      assert.deepEqual(proposal(equivalent, records), original);
    }
    const reordered = structuredClone(plan);
    for (const rows of [reordered.intent.features, reordered.blueprint.requirements, reordered.filePlan.entries,
      reordered.dependencyPlan.entries, reordered.validationPlan.checks, reordered.riskPlan.risks, reordered.rollbackPlan.steps,
      reordered.approvalPlan.gates, reordered.contracts.mutation]) rows.reverse();
    for (const row of reordered.filePlan.entries) row.relatedFeatures.reverse();
    for (const gate of reordered.approvalPlan.gates) gate.requiredFor.reverse();
    assert.deepEqual(proposal(reordered, records), original);
    const reverse = Object.fromEntries(Object.entries(original).reverse());
    reverse.proposalId = "ignored";
    reverse.rendered = "presentation only";
    reverse.requirements = [...reverse.requirements].reverse();
    assert.equal(projectChangeProposalId(reverse), original.proposalId);
  }),
  check("proposal-id-sensitive-to-review-content", () => {
    const plan = createProjectPlan(csv);
    const result = proposal(plan, csvFile);
    const alternatives = [
      proposal(plan, records), proposal(createProjectPlan({ ...csv, name: "Worklog" }), csvFile),
      proposal(createProjectPlan({ ...csv, language: "typescript" }), "src/export/csv.ts"),
      proposal(createProjectPlan({ ...csv, testing: "extended" }), csvFile),
      proposal(createProjectPlan(shared), csvFile)
    ];
    for (const change of [
      p => { p.filePlan.entries.find(row => row.plannedPath === csvFile).purpose += " Review encoding."; },
      p => { p.blueprint.requirements.find(row => row.id === "csv-export").technical += " Review line endings."; },
      p => { p.validationPlan.checks[0].expectedSignal += " Inspect quoting."; },
      p => { p.riskPlan.risks[0].description += " Consider new readers."; },
      p => { p.rollbackPlan.steps[0].description += " Confirm backups."; },
      p => { p.approvalPlan.gates[0].purpose += " Confirm ownership."; }
    ]) {
      const alternate = structuredClone(plan);
      change(alternate);
      alternatives.push(proposal(alternate, csvFile));
    }
    assert.equal(new Set([result, ...alternatives].map(row => row.proposalId)).size, alternatives.length + 1);
    // Hash-only mutations test identity coverage. These are never valid approvals.
    for (const change of [
      p => { p.target.plannedPath = records; }, p => { p.project.language = "typescript"; },
      p => { p.review.humanReviewRequired = false; }, p => { p.review.gates[0].decisionStatus = "approved"; },
      p => { p.restrictions.fileWriteAllowed = true; }, p => { p.compatibility.safePatchRequired = false; },
      p => { p.risks[0].severity = "low"; }, p => { p.review.rejectionCriteria.pop(); }
    ]) {
      const altered = structuredClone(result);
      change(altered);
      assert.notEqual(projectChangeProposalId(altered), result.proposalId);
    }
  }),
  check("proposal-all-planned-targets", () => {
    const { historicalTemplates: projectTemplates } = require("./historical-projects");
    const ids = new Set();
    let plans = 0, targets = 0;
    for (const [template, { features, languages }] of Object.entries(projectTemplates)) {
      for (let mask = 0; mask < 2 ** features.length; mask++) {
        const selected = features.filter((_, i) => mask & (1 << i));
        for (const language of languages) for (const testing of ["standard", "extended"]) {
          const plan = createProjectPlan({ name: "example", template, language, testing, features: selected });
          assert.equal(plan.ok, true);
          const before = structuredClone(plan);
          const parsed = JSON.parse(JSON.stringify(plan));
          plans++;
          for (const file of plan.filePlan.entries) {
            const result = proposal(plan, file.plannedPath);
            assert.deepEqual(createProjectChangeProposal(parsed, file.plannedPath), result);
            assert.deepEqual(result.project.features, [...selected].sort());
            const origins = [...new Set([file.requirementId, ...file.relatedFeatures])].sort();
            assert.deepEqual(result.requirements.map(row => row.id), origins);
            for (const id of origins) {
              assert.ok(result.validationExpectations.some(row => row.requiredBy.includes(id)));
              assert.ok(result.risks.some(row => row.riskId === "risk-" + id && row.requirementId === id));
              assert.ok(result.recovery.steps.some(row => row.stepId === "recover-" + id && row.requirementId === id));
            }
            assert.deepEqual(result.relatedFiles.filter(row => row.relationship === "depends-on").map(row => row.plannedPath), file.dependsOn);
            assert.equal(new Set(result.relatedFiles.map(row => row.plannedPath)).size, result.relatedFiles.length);
            assert.equal(new Set(result.dependencies.map(row => row.packageName)).size, result.dependencies.length);
            ids.add(result.proposalId);
            targets++;
          }
          assert.deepEqual(plan, before);
        }
      }
    }
    assert.ok(plans && targets > plans);
    assert.equal(ids.size, targets);
    console.log(`  Verified ${targets} single-file proposals across ${plans} plans.`);
  }),
  directSafety
];

module.exports = { cli, rendering, all: [...units, rendering, ...cli] };
