const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "../..");
const guard = path.join(__dirname, "preview-guard.js");
const nodeArgs = ["--disallow-code-generation-from-strings", "--require", guard];
if (process.allowedNodeEnvironmentFlags.has("--permission")) {
  nodeArgs.unshift("--permission", "--allow-fs-read=" + root);
  // A disposable full regression may share its parent's installed dependencies.
  if (!fs.existsSync(path.join(root, "node_modules"))) {
    nodeArgs.unshift("--allow-fs-read=" + path.resolve(root, "../node_modules"));
  }
}

function snapshot(dir) {
  return fs.readdirSync(dir).sort().map(name => {
    const file = path.join(dir, name);
    const stat = fs.lstatSync(file);
    return stat.isDirectory() ? [name, snapshot(file)] : [name, stat.mtimeMs, fs.readFileSync(file, "hex")];
  });
}

function isolated(verify) {
  const temp = fs.realpathSync(os.tmpdir());
  const cwd = fs.mkdtempSync(path.join(temp, "aisf-preview-safety-"));
  try {
    fs.mkdirSync(path.join(cwd, "src/export"), { recursive: true });
    fs.writeFileSync(path.join(cwd, "src/export/csv.js"), "sentinel-must-never-be-read");
    fs.writeFileSync(path.join(cwd, "package.json"), "{}");
    fs.writeFileSync(path.join(cwd, "package-lock.json"), "{}");
    const before = snapshot(cwd);
    verify(cwd);
    assert.deepEqual(snapshot(cwd), before);
  } finally {
    if (path.dirname(fs.realpathSync(cwd)) === temp && path.basename(cwd).startsWith("aisf-preview-safety-")) {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  }
}

function verifyApiChild(file, cwd) {
  const env = { ...process.env, SOFTWARE_FACTORY_YES: "1" };
  delete env.OPENAI_API_KEY;
  const result = spawnSync(process.execPath, [...nodeArgs, file], { cwd, env, encoding: "utf8", shell: false });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, "");
}

// Load the API before locking down even read-only filesystem probes.
function denyEffects() {
  if (process.permission) {
    for (const scope of ["fs.write", "child", "worker"]) assert.equal(process.permission.has(scope), false);
    if (process.allowedNodeEnvironmentFlags.has("--allow-net")) assert.equal(process.permission.has("net"), false);
  }
  require("./preview-guard").denyPreviewReads();
}

module.exports = { snapshot, isolated, nodeArgs, verifyApiChild, denyEffects };
