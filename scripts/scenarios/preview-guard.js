// Preload only in an isolated test child. Catch attempts even when
// application code swallows the exception or exits successfully.
const fs = require("node:fs");
const path = require("node:path");
const attempted = new Set();

function deny(target, name, label) {
  if (typeof target[name] !== "function") return;
  target[name] = function () {
    attempted.add(label);
    throw new Error(`Unexpected preview operation: ${label}`);
  };
}

for (const name of ["appendFile", "chmod", "chown", "copyFile", "cp", "createWriteStream", "link", "mkdir",
  "mkdtemp", "rename", "rm", "rmdir", "symlink", "truncate", "unlink", "utimes", "writeFile"]) {
  deny(fs, name, "fs." + name);
  deny(fs, name + "Sync", "fs." + name + "Sync");
  deny(fs.promises, name, "fs.promises." + name);
}
for (const target of [fs, fs.promises]) {
  for (const name of ["open", "openSync", "readFile", "readFileSync", "readdir", "readdirSync",
    "existsSync", "stat", "statSync", "lstat", "lstatSync", "access", "accessSync", "createReadStream"]) {
    const original = target[name];
    if (!original) continue;
    target[name] = function (file, ...args) {
      const flags = args[0] ?? "r";
      const writing = name.startsWith("open") && (typeof flags === "string" ? /[aw+]/.test(flags) : flags !== fs.constants.O_RDONLY);
      const relative = typeof file === "string" ? path.relative(process.cwd(), path.resolve(file)) : undefined;
      const local = relative !== undefined && !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep);
      if (writing || local) {
        attempted.add("fs." + name);
        throw new Error(`Unexpected preview operation: fs.${name}`);
      }
      return original.call(this, file, ...args);
    };
  }
}
for (const name of ["exec", "execSync", "execFile", "execFileSync", "fork", "spawn", "spawnSync"]) {
  deny(require("node:child_process"), name, "child_process." + name);
}
for (const protocol of ["http", "https"]) {
  for (const name of ["get", "request"]) deny(require("node:" + protocol), name, protocol + "." + name);
}
deny(globalThis, "fetch", "fetch");
deny(require("node:net").Socket.prototype, "connect", "socket.connect");
deny(require("node:dgram").Socket.prototype, "send", "datagram.send");
deny(require("node:dns"), "lookup", "dns.lookup");
require("node:module").syncBuiltinESMExports();

// Once modules have loaded, direct planner calls need no filesystem at all.
module.exports.denyPreviewReads = function () {
  for (const target of [fs, fs.promises]) {
    for (const name of ["read", "readv", "access", "exists", "lstat", "stat", "readdir", "readFile", "readlink",
      "open", "opendir", "realpath", "createReadStream", "watch", "watchFile"]) {
      deny(target, name, "fs." + name);
      deny(target, name + "Sync", "fs." + name + "Sync");
    }
  }
  require("node:module").syncBuiltinESMExports();
};

process.on("exit", () => {
  for (const file of Object.keys(require.cache)) {
    if (/[\\/]node_modules[\\/](openai|dotenv)[\\/]|[\\/]dist[\\/](orchestrator|agents|ai|patchEngine|tools[\\/](fileEditor|commandRunner|gitTool)\.js$)(?:[\\/]|$)/.test(file)) {
      attempted.add("loaded " + path.basename(file));
    }
  }
  if (attempted.size) {
    console.error("Forbidden during preview: " + [...attempted].sort().join(", "));
    process.exitCode = 1;
  }
});
