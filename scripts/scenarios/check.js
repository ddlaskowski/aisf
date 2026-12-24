const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

// Preserve the runner's synchronous boolean contract and distinct scope names.
function check(name, verify) {
  function run() {
    try {
      verify();
      console.log(`PASS ${name}`);
      return true;
    } catch (error) {
      console.log(`FAIL ${name}`);
      console.log(error instanceof Error ? error.stack : String(error));
      return false;
    }
  }
  return Object.defineProperty(run, "name", { value: name });
}

function previewCli(args, expected = 0, options = {}) {
  const cli = path.resolve(__dirname, "../../dist/cli.js");
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  const result = spawnSync(process.execPath, [...(options.nodeArgs ?? []), cli, "governance", ...args], {
    cwd: options.cwd, encoding: "utf8", env, shell: false
  });
  assert.ifError(result.error);
  assert.equal(result.status, expected, result.stderr || result.stdout.slice(0, 400));
  assert.equal(result.stderr, "");
  return result.stdout;
}

module.exports = { check, previewCli };
