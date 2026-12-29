"use strict";

const { check } = require("./check");
const { checks } = require("../verification/generated-worklog/self-test");

// Only synchronous authorization and harness checks belong in default regression.
module.exports = checks().map(({ name, test }) => check(name, test));
