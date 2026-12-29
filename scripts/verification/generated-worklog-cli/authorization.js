"use strict";

const { isDeepStrictEqual: same } = require("node:util");
const { digest, identity } = require("../generated-worklog/contract");
const { check, checkData, checkPreview, checkOrigin, checkSource } = require("../generated-worklog/checks");
const { pin, planId } = require("./contract");
const { checkImports } = require("./graph");
const tickets = new WeakMap();

// Only fixed CLI selections enter the harness. No caller path or source input.
function readBundle() {
  const { runPreviewCommand } = require("../../../dist/cli/previewCommands");
  const { createWorklogCliSet } = require("../../../dist/generation/exportModuleSet");
  const read = (command, file) => {
    const result = runPreviewCommand(["governance", command, "--name", "worklog", "--template", "node-cli",
      "--feature", "worklog-cli", "--feature", "worklog", "--feature", "csv-export", "--feature", "json-export",
      ...(file ? ["--file", file] : []), "--json"]);
    check(result?.exitCode === 0, "preview-unavailable");
    return JSON.parse(result.output);
  };
  const plan = read("project-plan");
  const proposals = pin.modules.map(m => read("project-proposal", m.target));
  const previews = pin.modules.map(m => read("project-source-preview", m.target));
  return { plan, proposals, set: createWorklogCliSet(previews) };
}

function authorize(bundle, mode) {
  checkData(bundle);
  check(same(Object.keys(bundle || {}).sort(), ["plan", "proposals", "set"]), "invalid-bundle");
  const { plan, proposals, set } = bundle;
  check(plan?.ok === true && same(plan.intent, pin.project) && planId(plan) === pin.planId,
    "plan-integrity");
  checkPreview(set, pin);
  const { ok, previews, applicationSetReviewId, ...context } = set;
  const { restrictions } = context;
  check(Array.isArray(proposals) && proposals.length === 7 && Array.isArray(previews) && previews.length === 7 &&
    same(context.modules, pin.modules), "wrong-module-list");
  check(restrictions.generatedSourceExecutionAllowed === false && same(context.application, pin.application) &&
    context.reviewStatus === "pending-preview" && context.humanReviewRequired === true && context.behaviorVerified === false &&
    context.sourceSetId === pin.sourceSetId && applicationSetReviewId === pin.applicationSetReviewId &&
    identity("worklog-cli-application-set-review", context) === pin.applicationSetReviewId, "application-review-integrity");

  const payload = [];
  let manifest = "aisf/worklog-cli/v1\n";
  for (const [i, expected] of pin.modules.entries()) {
    checkOrigin(proposals[i], expected, plan, pin);
    const bytes = checkSource(previews[i], expected, proposals[i], restrictions, pin, checkImports);
    manifest += expected.target + " " + digest(bytes) + "\n";
    payload.push(bytes.toString("base64"));
  }
  check(digest(manifest) === pin.sourceSetId, "manifest-integrity");
  const ticket = Object.freeze({ ...pin, mode, reviewStatus: "pending-preview", productionExecutionAllowed: false,
    productionBehaviorVerified: false });
  tickets.set(ticket, Object.freeze(payload));
  return ticket;
}

function consume(ticket) {
  check(tickets.has(ticket), "unverified-cli-set");
  const payload = tickets.get(ticket);
  tickets.delete(ticket);
  return payload;
}

function parse(args) {
  if (!args.length) return "help";
  if (args.length === 1 && args[0] === "--interactive") return "interactive";
  const flags = args.filter(a => a !== "--json");
  if (flags.length !== 1 || args.length > 2) return "invalid";
  return new Map([["--help", "help"], ["--self-test", "self-test"], ["--probe-isolation", "probe"],
    ["--run-pinned-cli", "run"]]).get(flags[0]) || "invalid";
}

function request(args, launch, obtain = readBundle) {
  const mode = parse(args);
  check(mode === "run" || mode === "interactive", "explicit-opt-in-required");
  return launch(authorize(obtain(), mode));
}

module.exports = { readBundle, consume, parse, request };
