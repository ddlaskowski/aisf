"use strict";

// Pull one complete line at a time. At each yield the unprocessed tail is
// bounded by a single stream chunk. Never enqueue a whole conversation.
// This same decoder is included verbatim in the trusted guest bootstrap.
async function* lines(stream, maxBytes, totalBytes, terminal = false) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let partial = "", total = 0;
  function bounded(text) {
    if (Buffer.byteLength(text) > maxBytes || (terminal && text.length > 4096)) throw new Error("frame-limit");
    return text;
  }
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > totalBytes) throw new Error("transport-limit");
    const text = decoder.decode(chunk, { stream: true });
    if (terminal && text.includes("\u0003")) throw new Error("interrupted");
    let start = 0, end;
    while ((end = text.indexOf("\n", start)) !== -1) {
      const row = partial + text.slice(start, end);
      partial = "";
      start = end + 1;
      yield bounded(terminal && row.endsWith("\r") ? row.slice(0, -1) : row);
    }
    partial += text.slice(start);
    // A CR can be the first half of a split CRLF terminator.
    bounded(terminal && partial.endsWith("\r") ? partial.slice(0, -1) : partial);
  }
  partial += decoder.decode();
  if (partial) {
    if (!terminal) throw new Error("truncated-frame");
    yield bounded(partial);
  }
}

function write(stream, bytes) {
  // Await the actual write callback, even when write() returned true.
  return new Promise((resolve, reject) => {
    if (!stream.writable) return reject(new Error("closed-output"));
    stream.write(bytes, error => error ? reject(new Error("write-failed")) : resolve());
  });
}

function frame(raw) {
  try {
    const data = JSON.parse(raw);
    if (JSON.stringify(data) === raw) return data;
  } catch { /* Never send input or parser diagnostics to the terminal. */ }
  throw new Error("invalid-frame");
}

function command(line) {
  if (typeof line !== "string" || line.includes("\n") || line.length > 4096) throw new Error("frame-limit");
  return Buffer.from(JSON.stringify(line) + "\n");
}

function reply(raw) {
  const data = frame(raw);
  if (data && Object.keys(data).length === 2) {
    if (data.ok === true && data.data && typeof data.data === "object") return data;
    if (data.ok === false && ["invalid-command", "invalid-entry", "export-failed", "output-limit"].includes(data.error)) {
      return data;
    }
  }
  throw new Error("invalid-reply");
}

module.exports = { lines, write, frame, command, reply };
