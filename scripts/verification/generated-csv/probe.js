"use strict";

// Fixed guest code. The same probe runs during preflight and just before import.
// It receives only the pinned limits and the expected Node version.
module.exports = async function probe(limits, expectedNode) {
  const fs = require("node:fs");
  function read(file) {
    try { return fs.readFileSync(file, "utf8").trim(); }
    catch { throw new Error("probe-read-" + file.split("/").pop().replaceAll(".", "-")); }
  }
  const cgroup = file => read("/sys/fs/cgroup/" + file);
  const observed = { node: process.version, os: process.platform, arch: process.arch };
  function check(condition, name) {
    if (!condition) throw new Error("probe-" + name);
  }
  check(process.platform === "linux" && process.arch === "x64" && process.version === expectedNode, "node");
  check(process.getuid() === 1000 && process.getgid() === 1000, "identity");
  const status = new Map(read("/proc/self/status").split("\n").map(line => line.split(/:\s+/, 2)));
  check(["CapInh", "CapPrm", "CapEff", "CapBnd", "CapAmb"].every(k => /^0+$/.test(status.get(k))), "capabilities");
  check(status.get("NoNewPrivs") === "1" && status.get("Seccomp") === "2", "privileges");
  check(Object.entries(process.env).every(([key, value]) => ["PATH", "NODE_VERSION", "YARN_VERSION", "HOME", "HOSTNAME"].includes(key)
    || (/^(http|https|no|all|ftp)_proxy$/i.test(key) && value === "")), "environment");
  check(!fs.existsSync("/var/run/docker.sock") && !fs.existsSync("/run/docker.sock"), "socket");
  const root = read("/proc/self/mountinfo").split("\n").map(line => line.split(" ")).find(fields => fields[4] === "/");
  check(root?.[5].split(",").includes("ro"), "root");
  const writes = {};
  for (const dir of ["/tmp", "/home/node"]) {
    const file = dir + "/.aisf-isolation-probe";
    try {
      const fd = fs.openSync(file, "wx");
      fs.closeSync(fd);
      fs.unlinkSync(file);
    } catch (error) { writes[dir] = error.code; }
    check(writes[dir] === "EROFS", "write");
  }
  // Docker Desktop can expose either layout. Only read this container's
  // private cgroup. On v1 the second limit includes memory plus swap.
  const v2 = fs.existsSync("/sys/fs/cgroup/cgroup.controllers");
  const memoryBytes = Number(cgroup(v2 ? "memory.max" : "memory/memory.limit_in_bytes"));
  const swapBytes = v2 ? Number(cgroup("memory.swap.max")) :
    Number(cgroup("memory/memory.memsw.limit_in_bytes")) - memoryBytes;
  const pids = Number(cgroup(v2 ? "pids.max" : "pids/pids.max"));
  const [quota, period] = v2 ? cgroup("cpu.max").split(/\s+/).map(Number) :
    [Number(cgroup("cpu/cpu.cfs_quota_us")), Number(cgroup("cpu/cpu.cfs_period_us"))];
  check(memoryBytes === limits.memoryBytes && swapBytes === 0 && pids === limits.pids &&
    period > 0 && quota / period === limits.cpus, "cgroup");

  // UDP connect performs a local route lookup only. No datagram or DNS query is sent.
  const interfaces = read("/proc/net/dev").split("\n").slice(2).map(row => row.split(":")[0].trim());
  check(interfaces.length === 1 && interfaces[0] === "lo" && read("/proc/net/route").split("\n").length === 1, "interfaces");
  const route = await new Promise(resolve => {
    const socket = require("node:dgram").createSocket("udp4");
    const timer = setTimeout(() => finish("timeout"), 1500);
    function finish(value) {
      clearTimeout(timer);
      socket.close(() => resolve(value));
    }
    socket.once("error", err => finish(err.code));
    socket.connect(9, "192.0.2.1", error => finish(error ? error.code : "connected"));
  });
  check(route === "ENETUNREACH" || route === "EHOSTUNREACH",
    "route-" + (/^[a-zA-Z]+$/.test(route) ? String(route).toLowerCase() : "unknown"));
  // A plain Node stream in the same runtime distinguishes the end flag on
  // explicit destroy from actual exhaustion of a producer. No CSV code here.
  const { Readable } = require("node:stream");
  const controls = [];
  for (const stopAt of [1, 7]) {
    let produced = 0, consumed = 0, finished = false, finalized = false;
    const events = [];
    async function* counter() {
      try {
        for (let i = 0; i < 50; i++) {
          produced++;
          yield Buffer.from([i]);
        }
        finished = true;
      } finally { finalized = true; }
    }
    const control = Readable.from(counter(), { objectMode: false });
    control.on("end", () => events.push("end"));
    control.on("error", () => events.push("error"));
    const closed = new Promise(resolve => control.once("close", resolve));
    control.on("data", chunk => {
      consumed += chunk.length;
      if (consumed >= stopAt) control.destroy();
    });
    await closed;
    events.push("close");
    await require("node:timers/promises").setImmediate();
    check(control.closed && control.destroyed && !finished && finalized && produced < 50 &&
      consumed === stopAt && !events.includes("error"), "stream-control");
    controls.push({ stopAt, produced, consumed, finished, finalized, readableEnded: control.readableEnded, events });
  }
  return { ...observed, controls, uid: process.getuid(), gid: process.getgid(), capabilities: 0, noNewPrivileges: true,
    seccomp: "filter", cgroupVersion: v2 ? 2 : 1, memoryBytes, swapBytes, pids, cpus: quota / period, writes, interfaces, route,
    dockerSocket: false, environmentChecked: true };
};
