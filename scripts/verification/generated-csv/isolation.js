"use strict";

const { isDeepStrictEqual: same } = require("node:util");

// Resolved once from the official Node 24 Bookworm slim image, Linux amd64.
// Preparation is external. No image name, override, daemon switch or pull at run time.
const image = Object.freeze({
  id: "sha256:98f9bb5782a822b7a796239bc6f7d3d649566e92eaa07bdd0ba0abbd7539b634",
  digest: "sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202",
  os: "linux", arch: "amd64", node: "v24.24.0"
});
const limits = Object.freeze({
  memoryBytes: 268435456, cpus: 1, pids: 64, wallSeconds: 90, stdoutBytes: 131072, stderrBytes: 8192
});
const owner = "io.aisf.csv-verification";
const proxyNames = ["HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "FTP_PROXY"]
  .flatMap(key => [key, key.toLowerCase()]);
const command = ["--signal=KILL", limits.wallSeconds + "s", "/usr/local/bin/node",
  "--max-old-space-size=128", "--disallow-code-generation-from-strings", "--unhandled-rejections=strict",
  "--input-type=commonjs", "-"];

// The original three policies retain their exact command and budgets.
// Only the CLI has a two-stage bootstrap and an optional owner lifetime.
const interactiveLimits = Object.freeze({ ...limits, wallSeconds: 600, idleSeconds: 180,
  maxCommands: 64, commandCodeUnits: 4096, replyBytes: 16384, stdoutBytes: 16384 + 64 * 16385 });

function cliLimits(interactive) {
  if (typeof interactive !== "boolean") throw new Error("invalid-mode");
  return interactive ? interactiveLimits : limits;
}

function cliCommand(interactive) {
  const bound = cliLimits(interactive);
  return [command[0], bound.wallSeconds + "s", ...command.slice(2, -1),
    "-e", require("../generated-worklog-cli/guest").program(interactive)];
}

function createArgs(name) {
  return buildArgs(name, command);
}

function createCliArgs(name, interactive) {
  return buildArgs(name, cliCommand(interactive));
}

function buildArgs(name, expected) {
  if (!/^aisf-csv-[a-f0-9]{32}$/.test(name)) throw new Error("invalid-owner");
  return ["create", "--pull=never", "--rm", "--interactive", "--init", "--name", name,
    "--label", owner + "=" + name, "--hostname=aisf-csv", "--network=none", "--ipc=none", "--cgroupns=private",
    "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges=true", "--user=1000:1000",
    "--memory=" + limits.memoryBytes, "--memory-swap=" + limits.memoryBytes, "--cpus=" + limits.cpus,
    "--pids-limit=" + limits.pids, "--ulimit=core=0:0", "--ulimit=nofile=128:128",
    "--log-driver=none", "--stop-timeout=1", "--no-healthcheck",
    // Explicit blanks suppress automatic proxy forwarding from the Docker client.
    ...proxyNames.map(key => "--env=" + key + "="), "--entrypoint=/usr/bin/timeout", image.id, ...expected];
}

function owned(doc, name) {
  return /^aisf-csv-[a-f0-9]{32}$/.test(name) && /^[a-f0-9]{64}$/.test(doc?.Id) &&
    doc.Name === "/" + name && doc.Config?.Labels?.[owner] === name;
}

function checkConfig(doc, name, id) {
  return inspectConfig(doc, name, id, command, limits);
}

function checkCliConfig(doc, name, id, interactive) {
  return inspectConfig(doc, name, id, cliCommand(interactive), cliLimits(interactive));
}

function inspectConfig(doc, name, id, expected, bounds) {
  const { HostConfig: h, Config: c } = doc;
  function check(condition, reason) {
    if (!condition) throw new Error("inspect-" + reason);
  }
  check(owned(doc, name) && doc.Id === id && doc.State?.Status === "created", "owner");
  check(doc.Image === image.id && c.Image === image.id && same(c.Entrypoint, ["/usr/bin/timeout"]) &&
    same(c.Cmd, expected) && c.OpenStdin && !c.Tty && h.Init && h.AutoRemove, "command");
  check(c.Env.every(entry => ["NODE_VERSION=24.24.0", "YARN_VERSION=1.22.22",
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", ...proxyNames.map(key => key + "=")]
    .includes(entry)), "environment");
  check(c.User === "1000:1000" && h.Privileged === false && !h.CapAdd?.length &&
    same(h.CapDrop, ["ALL"]) && h.SecurityOpt?.some(s => /^no-new-privileges(=true)?$/.test(s)), "privileges");
  check(h.NetworkMode === "none" && h.IpcMode === "none" && h.CgroupnsMode === "private" && !h.PidMode && !h.UTSMode &&
    !h.Devices?.length && !h.DeviceRequests?.length && !Object.keys(h.PortBindings || {}).length, "namespaces");
  check(h.ReadonlyRootfs && !doc.Mounts?.length && !h.Binds?.length && !h.Mounts?.length &&
    !h.VolumesFrom?.length && !Object.keys(h.Tmpfs || {}).length && !Object.keys(c.Volumes || {}).length, "mounts");
  check(h.LogConfig?.Type === "none" && !doc.LogPath, "logging");
  check(h.Memory === limits.memoryBytes && h.MemorySwap === limits.memoryBytes &&
    h.NanoCpus === 1e9 * limits.cpus && h.PidsLimit === limits.pids &&
    h.Ulimits?.some(u => u.Name === "core" && u.Soft === 0 && u.Hard === 0), "resources");
  return { readOnly: true, network: "none", user: c.User, capabilities: "none", noNewPrivileges: true,
    mounts: 0, privileged: false, logging: "none", autoRemove: true, ipc: "none", cgroupNamespace: "private", limits: bounds };
}

module.exports = { image, limits, owner, createArgs, owned, checkConfig, cliLimits, createCliArgs, checkCliConfig };
