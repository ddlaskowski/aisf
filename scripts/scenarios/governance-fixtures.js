// Test setup only. Never cache the command under test, its output or its result.
const fs = require("node:fs");
const path = require("node:path");

function createGovernanceFixtureSetup(root, steps, run) {
  const factory = path.join(root, ".factory");
  const directory = path.join(factory, "governance");
  let previous;

  function isolatedDirectory() {
    // An existing config, other data, a symlink or a junction requires normal CLI setup.
    return fs.lstatSync(factory, { throwIfNoEntry: false })?.isDirectory()
      && fs.readdirSync(factory).every(name => name === "governance")
      && fs.lstatSync(directory, { throwIfNoEntry: false })?.isDirectory();
  }

  function capture() {
    if (!isolatedDirectory()) return;
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    if (entries.length !== steps.length * 2 || entries.some(entry =>
      !entry.isFile() || !/^[a-z0-9-]+\.(json|md)$/.test(entry.name))) return;
    const names = new Set(entries.map(entry => entry.name));
    for (const name of names) {
      const stem = name.split(".")[0];
      if (!names.has(stem + ".json") || !names.has(stem + ".md")) return;
    }
    return new Map([...names].map(name => [name, fs.readFileSync(path.join(directory, name))]));
  }

  return function prepare(content) {
    const empty = isolatedDirectory() && fs.readdirSync(directory).length === 0;
    const candidate = previous;
    previous = undefined;
    if (empty && candidate?.verified && candidate.content === content) {
      for (const [name, bytes] of candidate.files) {
        fs.writeFileSync(path.join(directory, name), bytes, { flag: "wx" });
      }
      previous = candidate;
      return;
    }

    for (const [group, command] of steps) {
      const result = run(content, ["governance", group, command, "--json"]);
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error(`Fixture setup failed for ${group} ${command} (status ${result.status}). ${result.stderr}`);
    }
    if (!empty) return;
    const files = capture();
    if (!files) return;
    // Two independent successful CLI preparations must agree on every byte.
    const verified = candidate !== undefined && candidate.content === content
      && [...files].every(([name, bytes]) => candidate.files.get(name)?.equals(bytes));
    previous = { content, files, verified };
  };
}

const verifyGovernanceFixtures = require("./check").check("governance-fixture-reuse", () => {
  const assert = require("node:assert/strict");
  const temp = fs.realpathSync(require("node:os").tmpdir());
  const root = fs.mkdtempSync(path.join(temp, "aisf-setup-"));
  const directory = path.join(root, ".factory", "governance");
  const json = path.join(directory, "fixture.json");
  const markdown = path.join(directory, "fixture.md");
  try {
    fs.mkdirSync(directory, { recursive: true });
    let calls = 0, version = 1;
    const prepare = createGovernanceFixtureSetup(root, [["config", "example"]], (content, args) => {
      assert.deepEqual(args, ["governance", "config", "example", "--json"]);
      calls++;
      if (content === "fail") return { status: 1, stderr: "test failure" };
      fs.writeFileSync(json, JSON.stringify({ content, version }));
      if (content !== "partial") fs.writeFileSync(markdown, content);
      return { status: 0 };
    });
    function repeat(content) {
      fs.rmSync(json, { force: true });
      fs.rmSync(markdown, { force: true });
      prepare(content);
    }
    repeat("a");
    version++;
    repeat("a");
    repeat("a");
    assert.equal(calls, 3, "different output must be prepared again");
    repeat("a");
    assert.equal(calls, 3, "two byte-identical setups may be reused");
    assert.deepEqual(JSON.parse(fs.readFileSync(json, "utf8")), { content: "a", version });
    assert.equal(fs.readFileSync(markdown, "utf8"), "a");
    const unrelated = path.join(directory, "other.txt");
    fs.writeFileSync(unrelated, "keep");
    repeat("a");
    assert.equal(calls, 4);
    assert.equal(fs.readFileSync(unrelated, "utf8"), "keep");
    fs.unlinkSync(unrelated);
    repeat("a");
    repeat("a");
    repeat("b");
    assert.equal(calls, 7, "the config is part of the fixture identity");
    repeat("partial");
    repeat("partial");
    repeat("partial");
    assert.equal(calls, 10, "partial output must never be reused");
    assert.throws(() => repeat("fail"), /test failure/);
  } finally {
    if (path.dirname(fs.realpathSync(root)) === temp && path.basename(root).startsWith("aisf-setup-")) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

module.exports = { createGovernanceFixtureSetup, verifyGovernanceFixtures };
