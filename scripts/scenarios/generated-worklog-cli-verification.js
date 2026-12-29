"use strict";

const { check } = require("./check");
const { checks } = require("../verification/generated-worklog-cli/self-test");

// Only offline policy checks and trusted stream doubles enter regression.
module.exports = checks().map(({ name, test }) => check(name, test));
