"use strict";

const { check } = require("./check");
const { checks } = require("../verification/generated-exports/self-test");

// Only synchronous, Docker-free verifier checks belong in normal regression.
module.exports = checks().map(({ name, test }) => check(name, test));
