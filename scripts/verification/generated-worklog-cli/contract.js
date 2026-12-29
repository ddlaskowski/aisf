"use strict";

const { pin: core, digest, canonical } = require("../generated-worklog/contract");

// Test-only references derived before implementation from the owner's byte
// pins and the reviewed plan. Reuse only the five frozen module definitions.
// Each origin and review belongs exclusively to this seven-module context.
const project = Object.freeze({
  ...core.project, features: Object.freeze(["csv-export", "json-export", "worklog", "worklog-cli"])
});
const application = Object.freeze({
  ...core.application, protocol: "one-json-reply-per-line", maxCommandCodeUnits: 4096,
  maxFieldCodeUnits: 1024, maxReplyBytesBeforeLf: 16384, privateCommands: false, session: "one-per-main"
});
const modules = Object.freeze([
  Object.freeze({
    target: "src/cli.js", generatorId: "node-cli-worklog-command", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 2078, sourceLineCount: 59,
    contentId: "sha256:455bc476c7654afb94bad06d7f15511e2776676ff33888ef0f4918f9d207e782",
    imports: Object.freeze([]), preparedBy: null,
    proposalId: "sha256:f06db938e65ccec24a2ad78c3281c07fc372efce37d2302e9602f11708d19d80",
    reviewId: "sha256:23e9c1bc47dce9ee6a9c4cb3eb1a08a11f2e7fce8ec46aec8d6f4cd211c70edd"
  }),
  Object.freeze({
    target: "src/index.js", generatorId: "node-cli-worklog-main", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 1946, sourceLineCount: 60,
    contentId: "sha256:4133f6119d1055f3c0be8ca34bea6923a59108eb2879aafc56211163403705a1",
    imports: Object.freeze(["node:buffer", "./cli.js", "./worklog/session.js"]), preparedBy: null,
    proposalId: "sha256:9b7db74c2b5855af303cc66ab2427a99963b9f609d3d0e28dd462eb11a62eb77",
    reviewId: "sha256:3f2df41687f370e04ad755af61016ba4f67bf0a40aa928c9f1043bc9d8b3eabc"
  }),
  Object.freeze({
    ...core.modules[0], // src/worklog/entry.js
    proposalId: "sha256:24e8686b8cdb90e69ace5adcd13f38cd8c726d3a1c1960d090aa4a3c4fc277a0",
    reviewId: "sha256:bb5fb14a4d480a60976e8512366bf1c62438b3b56f8538e48d07313f1b102b1a"
  }),
  Object.freeze({
    ...core.modules[1], // src/worklog/session.js
    proposalId: "sha256:7f40ddf1ed07fc9a3839a9b430df814fe1af71baf1a55ce334f4640dce8c5a7e",
    reviewId: "sha256:31871155d0ee7450c611ce0c0c6290583911dd69fc02f5aa7e0dead24a1fb3d6"
  }),
  Object.freeze({
    ...core.modules[2], // src/export/records.js
    proposalId: "sha256:af1778cbc1737ae0e70b3306ab8213cda70c887a45aa7d793fa97e3e4b4f16de",
    reviewId: "sha256:f95b5dd87fb17b728ded9d25a17682ea426b4c2fa58f207bd04b19a59c555f83"
  }),
  Object.freeze({
    ...core.modules[3], // src/export/json.js
    proposalId: "sha256:abd6f516211e18e14e8ef2ca885a148ed70278413385718d6fe0c5e90893d173",
    reviewId: "sha256:d5c75c59e56dc5109a5f419285d35c41fc3355cb41f766d29205583403dcb241"
  }),
  Object.freeze({
    ...core.modules[4], // src/export/csv.js
    proposalId: "sha256:3b5af9d468c1ba505db8ff0f60e3dd975b1dec2daf56030c969732e8f4b62c64",
    reviewId: "sha256:2a6fbf4dc45f284966d2edcffb3e5d03ae15cd89ac03eb2eb2a06086780695c6"
  })
]);
const pin = Object.freeze({
  project, application, modules,
  planId: "sha256:290c4aa0bae647d0cafeb1c38ea68e70777e34b467d798bbf8b2700b9aed066d",
  sourceSetId: "sha256:65210d2e0eba3cc73b5870fb84fea53c540323759d58b1466f651d0e439bacbe",
  applicationSetReviewId: "sha256:c6ce72e08765b3e926306c923ce0dc625a9297624523f81e2f60ad60c5a6f0a5"
});

function planId(plan) {
  return digest("aisf/worklog-cli-test-plan/v1\n" + canonical(plan, true));
}

module.exports = { pin, planId };
