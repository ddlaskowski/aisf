"use strict";

const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { image, limits, owner, createArgs, owned, checkConfig } = require("./isolation");
const probe = require("./probe");

const env = Object.fromEntries(["PATH", "SystemRoot", "USERPROFILE", "HOME", "TEMP", "TMP", "WINDIR"]
  .filter(key => process.env[key]).map(key => [key, process.env[key]]));

const endpoint = process.platform === "win32" ? "npipe:////./pipe/dockerDesktopLinuxEngine" : "unix:///var/run/docker.sock";

// The client never invokes a shell. Never relay raw errors, Docker config, guest
// stderr, stdin or stack traces to a report. Kill the client AND clean up by ID.
function docker(args, { input, signal, preflight = false } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("interrupted"));
    // Pin the verified local socket for the entire lifecycle, even if a user
    // switches contexts in another shell. Never change the active context.
    const options = args[0] === "context" ? args : ["--host=" + endpoint, ...args];
    const child = spawn(process.platform === "win32" ? "docker.exe" : "docker", options,
      { env, windowsHide: true, shell: false, stdio: "pipe" });
    const output = [];
    let size = 0, errors = 0, stopped, probeTimer;
    const stop = reason => {
      if (!stopped) {
        stopped = reason;
        child.kill("SIGKILL");
      }
    };
    const timer = setTimeout(() => stop("timeout"), input ? limits.wallSeconds * 1000 : 15000);
    const interrupt = () => stop("interrupted");
    signal?.addEventListener("abort", interrupt, { once: true });
    child.on("error", () => stop("docker-unavailable"));
    child.stdin.on("error", () => stop("docker-stdin"));
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > limits.stdoutBytes) return stop("stdout-limit");
      output.push(chunk);
      // A deliberately stalled trusted probe exercises real timeout cleanup.
      if (preflight && !probeTimer && chunk.includes(10)) {
        probeTimer = setTimeout(() => stop("probe-timeout"), 150);
      }
    });
    child.stderr.on("data", chunk => {
      errors += chunk.length;
      if (errors > limits.stderrBytes) stop("stderr-limit");
    });
    child.on("close", code => {
      clearTimeout(timer);
      clearTimeout(probeTimer);
      signal?.removeEventListener("abort", interrupt);
      if (stopped && stopped !== "probe-timeout") return reject(new Error(stopped));
      if (!stopped && code !== 0) return reject(new Error("docker-" + args[0] + "-failed"));
      if (input && errors) return reject(new Error("unexpected-guest-stderr"));
      resolve({ text: Buffer.concat(output).toString("utf8").trim(), timedOut: stopped === "probe-timeout" });
    });
    child.stdin.end(input);
  });
}

function parse(text) {
  try { return JSON.parse(text); } catch { throw new Error("invalid-response"); }
}

async function environment() {
  if (["DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_CONFIG"].some(key => process.env[key])) {
    throw new Error("docker-override");
  }
  const active = (await docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"])).text;
  if (active !== endpoint) {
    throw new Error("nonlocal-engine");
  }
  const server = parse((await docker(["version", "--format", "{{json .Server}}"])).text);
  const local = parse((await docker(["image", "inspect", image.id, "--format", "{{json .}}"])).text);
  if (server.Os !== "linux" || server.Arch !== image.arch || local.Id !== image.id ||
      local.Os !== image.os || local.Architecture !== image.arch ||
      !local.RepoDigests?.some(ref => ref === "node@" + image.digest || ref === "docker.io/library/node@" + image.digest)) {
    throw new Error("wrong-image");
  }
  return { ...image, engine: server.Version, local: true };
}

const inspect = async id => parse((await docker(["container", "inspect", id, "--format", "{{json .}}"])).text);

async function matches(name) {
  const filter = "label=" + owner + "=" + name;
  return (await docker(["container", "ls", "--all", "--no-trunc", "--filter", filter, "--format", "{{.ID}}"])).text;
}

// Never remove by name, by an unfiltered query or by a partial ID. Also handle
// an interrupted create for which the client never returned a container ID.
async function cleanup(name, id) {
  let forced = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await delay(150 * attempt);
    let found;
    try { found = await matches(name); }
    catch (error) { if (attempt < 3) continue; throw error; }
    if (!found) {
      // A timed-out create may still be completing on the daemon.
      if (!id && attempt < 3) continue;
      return { name, absent: true, forced };
    }
    if (!/^[a-f0-9]{64}$/.test(found) || (id && found !== id)) throw new Error("cleanup-owner");
    try {
      const doc = await inspect(found);
      if (!owned(doc, name) || doc.Id !== found) throw new Error("cleanup-owner");
      if (doc.State?.Running || doc.State?.Status === "created" || attempt > 0) {
        await docker(["container", "rm", "--force", found]);
        forced = true;
      }
    } catch (error) {
      // Auto-remove can win the race with inspect or rm. Require proof of absence.
      if (error.message === "cleanup-owner") throw error;
    }
  }
  throw new Error("cleanup-unconfirmed");
}

function guestInput(driver) {
  const start = '"use strict";\nconst probe = ' + probe.toString() + ';\n';
  const verify = "probe(" + JSON.stringify(limits) + "," + JSON.stringify(image.node) + ")";
  const body = driver ||
    'async isolation => { setInterval(() => {}, 1000); return { isolation }; }';
  return start + verify + ".then(" + body + ").then(result => console.log(JSON.stringify(result)), error => {" +
    "const known = ['EACCES', 'ENOENT', 'EPERM', 'ERR_SOCKET_DGRAM_NOT_RUNNING', 'ERR_INVALID_ARG_TYPE'];" +
    "const code = /^probe-[a-z-]+$/.test(error?.message) ? error.message : " +
    "(known.includes(error?.code) ? 'probe-' + error.code.toLowerCase().replaceAll('_', '-') : 'guest-failed');" +
    "console.log(JSON.stringify({ blocked: code })); });\n";
}

async function session(evidence, signal, driver) {
  const name = "aisf-csv-" + randomUUID().replaceAll("-", "");
  const preflight = !driver;
  const entry = { stage: preflight ? "probe" : "behavior", name, absent: false };
  if (signal.aborted) throw new Error("interrupted");
  evidence.cleanup.push(entry);
  let id;
  try {
    // Let a pending create finish on interruption so its ID can be removed safely.
    const created = await docker(createArgs(name));
    if (!/^[a-f0-9]{64}$/.test(created.text)) throw new Error("invalid-container-id");
    id = created.text;
    const settings = checkConfig(await inspect(id), name, id);
    if (signal.aborted) throw new Error("interrupted");
    if (!preflight) evidence.execution = "unconfirmed";
    const result = await docker(["start", "--attach", "--interactive", id],
      { input: guestInput(driver), signal, preflight });
    const data = parse(result.text);
    if (data.blocked) throw new Error(/^probe-[a-z-]+$/.test(data.blocked) ? data.blocked : "guest-failed");
    if (data.isolation?.node !== image.node || preflight !== result.timedOut) throw new Error("incomplete-probe");
    if (preflight) evidence.preflight = { settings, observed: data.isolation, timeoutExercised: true };
    else evidence.isolation = { settings, observed: data.isolation };
    return data;
  } finally {
    try { Object.assign(entry, await cleanup(name, id)); }
    catch { throw new Error("cleanup-unconfirmed"); }
  }
}

async function campaign(evidence, identity) {
  // A probe-only request has no ticket. A forged or replayed ticket fails here.
  const driver = identity === undefined ? undefined : require("./driver").program(identity);
  return run(evidence, driver);
}

// Only the separate Worklog policy can issue a ticket for this fixed driver.
// Never export a runner that accepts caller-supplied code.
async function worklogCampaign(evidence, identity) {
  return run(evidence, require("../generated-exports/driver").program(identity));
}

// The session driver consumes a different one-use ticket. Check the named
// Desktop context as well as the fixed local socket used by run().
async function sessionCampaign(evidence, identity) {
  const driver = identity === undefined ? undefined : require("../generated-worklog/driver").program(identity);
  const active = await docker(["context", "show"]);
  if (active.text !== "desktop-linux") throw new Error("wrong-context");
  evidence.context = active.text;
  return run(evidence, driver);
}

// The CLI policy consumes its own one-shot ticket before any Docker action.
// Only the two fixed conversations can use this transport. No caller-supplied
// command, image, bootstrap, source, paths or Docker arguments.
async function cliCampaign(evidence, ticket) {
  const modules = require("../generated-worklog-cli/authorization").consume(ticket);
  const active = await docker(["context", "show"]);
  if (active.text !== "desktop-linux") throw new Error("wrong-context");
  evidence.context = active.text;
  const interactive = ticket.mode === "interactive";
  return run(evidence, undefined, { modules, interactive });
}

async function cliSessions(report, signal, { modules, interactive }) {
  const { createCliArgs, checkCliConfig, cliLimits } = require("./isolation");
  const { attach } = require("../generated-worklog-cli/transport");
  const campaign = interactive ? null : require("../generated-worklog-cli/conversation").conversation();
  for (const stage of interactive ? ["interactive"] : campaign.stages) {
    if (signal.aborted) throw new Error("interrupted");
    const name = "aisf-csv-" + randomUUID().replaceAll("-", "");
    const entry = { stage, name, absent: false };
    report.cleanup.push(entry);
    let id;
    try {
      const created = await docker(createCliArgs(name, interactive));
      if (!/^[a-f0-9]{64}$/.test(created.text)) throw new Error("invalid-container-id");
      id = created.text;
      const settings = checkCliConfig(await inspect(id), name, id, interactive);
      if (signal.aborted) throw new Error("interrupted");
      report.settings = settings;
      report.execution = "unconfirmed";
      const child = spawn(process.platform === "win32" ? "docker.exe" : "docker",
        ["--host=" + endpoint, "start", "--attach", "--interactive", id],
        { env, windowsHide: true, shell: false, stdio: "pipe" });
      await attach(child, signal, cliLimits(interactive), modules, entry, report, campaign);
    } finally {
      try { Object.assign(entry, await cleanup(name, id)); }
      catch { throw new Error("cleanup-unconfirmed"); }
    }
  }
  if (signal.aborted) throw new Error("interrupted");
  return campaign?.result();
}

async function run(evidence, driver, cli) {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  const signals = ["SIGINT", "SIGTERM", "SIGHUP", ...(process.platform === "win32" ? ["SIGBREAK"] : [])];
  for (const signal of signals) process.on(signal, interrupt);
  try {
    evidence.environment = await environment();
    await session(evidence, controller.signal);
    if (!evidence.cleanup[0].absent || !evidence.cleanup[0].forced) throw new Error("probe-cleanup");
    if (controller.signal.aborted) throw new Error("interrupted");
    if (cli) return await cliSessions(evidence, controller.signal, cli);
    if (driver) return await session(evidence, controller.signal, driver);
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
  }
}

module.exports = { campaign, worklogCampaign, sessionCampaign, cliCampaign };
