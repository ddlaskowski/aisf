"use strict";

const { createHash } = require("node:crypto");

// Test-only constants. The five content IDs and manifest digest were supplied
// by the owner. Plan, proposal and review pins were derived independently
// before implementation, as recorded in aisf-v16-worklog-core-progress.md.
const project = Object.freeze({
  name: "worklog", template: "node-cli", language: "javascript", testing: "standard",
  features: Object.freeze(["csv-export", "json-export", "worklog"])
});
const application = Object.freeze({
  storage: "session-memory-only", privateNote: "editing-only",
  exportColumns: "date,project,minutes,description", authentication: false
});
const modules = Object.freeze([
  Object.freeze({
    target: "src/worklog/entry.js", generatorId: "node-cli-worklog-entry", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 1884, sourceLineCount: 41,
    contentId: "sha256:4fc0388cd210d62335a46c99c3215613922e3dc8c3cb04b4346de66c28361dd3",
    proposalId: "sha256:ae6e6491cb05e62c94e5b056e3440a3758a2159064c55a7dfabe99de842a36bd",
    reviewId: "sha256:96f95364b6f9c05c5e1088e766c3efb69ea73e79d95782eeb71f4e613d5486a1",
    imports: Object.freeze([]), preparedBy: null
  }),
  Object.freeze({
    target: "src/worklog/session.js", generatorId: "node-cli-worklog-session", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 2159, sourceLineCount: 71,
    contentId: "sha256:4414b70cd513d5b9bc852fe6927c448c4ceee6a89a1826fe4498e345c7577647",
    proposalId: "sha256:e6da55f554b80ab306d348befc0d9ab7d68708d1ac6fdcd1384cffd09c3cc241",
    reviewId: "sha256:4a3834cbdd70dc2ba6957fe48858e1505ea938218f8cc409bad11b08d3f9c6f7",
    imports: Object.freeze(["./entry.js", "../export/records.js", "../export/csv.js", "../export/json.js"]),
    preparedBy: null
  }),
  Object.freeze({
    target: "src/export/records.js", generatorId: "node-cli-export-records", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 2217, sourceLineCount: 60,
    contentId: "sha256:cc758bb966f52a500822ee92a701eedbbb0c69f39d8a4e1d4c471ae4ed551bfe",
    proposalId: "sha256:3f4b77783f2529bbd82b1fe952646c48dc776645ba69896200f5e6dde22a8990",
    reviewId: "sha256:f4065395bf3aa88c810177f69570014b6654c4b39c33e52913fb9600b03071b7",
    imports: Object.freeze([]), preparedBy: null
  }),
  Object.freeze({
    target: "src/export/json.js", generatorId: "node-cli-json-exporter", generatorVersion: "1.0.0",
    contentSchemaVersion: 1, sourceByteCount: 851, sourceLineCount: 25,
    contentId: "sha256:d22341e5983d83ff3cf04ef23ea15e4c5f90315629586cb49611c59371021811",
    proposalId: "sha256:9290e3a2db11022484c433bbc2fb5f471fee3cc3172ffee966f151b182aeae5f",
    reviewId: "sha256:8ef069c3faaa6c6f417d321d54d197c609378ab9547da3d115742ccfe1497650",
    imports: Object.freeze(["node:buffer", "node:stream", "./records.js"]), preparedBy: null
  }),
  Object.freeze({
    target: "src/export/csv.js", generatorId: "node-cli-csv-exporter", generatorVersion: "1.0.1",
    contentSchemaVersion: 1, sourceByteCount: 3085, sourceLineCount: 81,
    contentId: "sha256:7d3db252f4d09db88c208bdae797c11d0d9ce9047c071a7ef01f8f0d97a8cca9",
    proposalId: "sha256:16c402d45bb3f3c244906cec5b20d1176169cd02e92953512e9693ee228b2a62",
    reviewId: "sha256:1f520a28616a5ee7ecac5b7db808ca79937124f738395429aeb86fd5a0ef30f3",
    imports: Object.freeze(["node:buffer", "node:stream"]), preparedBy: "src/export/records.js"
  })
]);
const pin = Object.freeze({
  project, application, modules,
  planId: "sha256:c0524b844522cda802e2b3525e91c0583a94b85bd6c79c56a077467f4928bb86",
  sourceSetId: "sha256:3b5930c334c695434cb9128229367597b1ce41a6b0eb31401af0cb61c6391590",
  applicationSetReviewId: "sha256:386e8c4d617c17ae638c36cb3c90ec1cfd76a56e07b0d61b52a351d41b05d5c8"
});

const digest = value => "sha256:" + createHash("sha256").update(value).digest("hex");

// Independent encoder. Plan order is checked too. The existing v1 review
// domains use unordered arrays. Manifest and import order are checked separately.
function canonical(value, ordered) {
  if (Array.isArray(value)) {
    const rows = value.map(v => canonical(v, ordered));
    return "[" + (ordered ? rows : rows.sort()).join(",") + "]";
  }
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k], ordered)).join(",") + "}";
}

function identity(domain, value) {
  return digest("aisf/" + domain + "/v1\n" + canonical(value, domain === "worklog-test-plan"));
}

module.exports = { pin, digest, identity, canonical };
