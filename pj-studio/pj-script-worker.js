const MAX_COMMANDS = 500;
const MAX_FILES = 20;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_FILE_BYTES = 8 * 1024 * 1024;
let runId = null;
let commandQueue = [];
let virtualFiles = Object.create(null);
let totalFileBytes = 0;

function emit(type, extra = {}) {
  self.postMessage({ type, runId, ...extra });
}
function safeText(value) {
  if (typeof value === "string") return value;
  try {
    const seen = new WeakSet();
    const json = JSON.stringify(value, (key, item) => {
      if (typeof item === "bigint") return String(item) + "n";
      if (item && typeof item === "object") {
        if (seen.has(item)) return "[Circular]";
        seen.add(item);
      }
      return item;
    });
    return json === undefined ? String(value) : json;
  } catch (_) {
    try { return String(value); } catch (_) { return "[Unprintable]"; }
  }
}
function log(level, args) {
  emit("LOG", { level, message: args.map(safeText).join(" ") });
}
function enqueue(type, payload) {
  if (commandQueue.length >= MAX_COMMANDS) throw new RangeError("Script command limit reached (" + MAX_COMMANDS + ").");
  commandQueue.push({ type, payload });
}
function id(name) {
  const base = String(name || "Object").replace(/[^\w.-]+/g, "_").slice(0, 48) || "Object";
  const suffix = typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return base + "_" + suffix;
}
function vector(value, fallback, label) {
  const result = value == null ? fallback : value;
  if (!Array.isArray(result) || result.length !== 3 || result.some(n => !Number.isFinite(Number(n)))) {
    throw new TypeError(label + " must be an array of three finite numbers.");
  }
  return result.map(Number);
}
/* Facet counts for low-poly work: a number, or a list of whole numbers within lo..hi. */
function segments(value, lo, hi, label) {
  const list = Array.isArray(value) ? value : [value];
  if (!list.length || list.length > lo.length) throw new TypeError(label + " must be a number or a list of up to " + lo.length + " numbers.");
  return list.map((v, i) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < lo[i] || n > hi[i]) throw new RangeError(label + " value " + (i + 1) + " must be a whole number from " + lo[i] + " to " + hi[i] + ".");
    return n;
  });
}
function facets(payload, opts, lo, hi) {
  if (opts.segments != null) payload.segments = segments(opts.segments, lo, hi, "segments");
  if (opts.flat != null) payload.flat = opts.flat === true;
  return payload;
}
function scalar(value, fallback, label) {
  const n = value == null ? fallback : Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 100000) throw new RangeError(label + " must be greater than 0 and at most 100000.");
  return n;
}
const pj = Object.freeze({
  clearSelection() { enqueue("CLEAR_SELECTION", {}); },
  createSphere(name, opts = {}) {
    const objectId = id(name);
    enqueue("CREATE_SPHERE", facets({ id: objectId, name: String(name || "Sphere"),
      radius: vector(opts.radius, [0.1, 0.1, 0.1], "radius"),
      pos: vector(opts.pos, [0, 0, 0], "pos"), rot: vector(opts.rot, [0, 0, 0], "rot") }, opts, [3, 2], [64, 48]));
    return objectId;
  },
  createCylinder(name, opts = {}) {
    const objectId = id(name);
    enqueue("CREATE_CYLINDER", facets({ id: objectId, name: String(name || "Cylinder"),
      rBottom: scalar(opts.rBottom, 0.05, "rBottom"), rTop: scalar(opts.rTop, 0.05, "rTop"),
      height: scalar(opts.height, 0.2, "height"),
      pos: vector(opts.pos, [0, 0, 0], "pos"), rot: vector(opts.rot, [0, 0, 0], "rot") }, opts, [3], [64]));
    return objectId;
  },
  /* A lofted, tapered form: elliptical (or squarer, with power > 2) rings
     along local Y, rounded caps at the ends. rings: [[y, rx, rz, xOff?, zOff?], ...]
     with y increasing. The profile is smoothed between rings. */
  createForm(name, opts = {}) {
    const objectId = id(name);
    const rings = opts.rings;
    if (!Array.isArray(rings) || rings.length < 2 || rings.length > 64) throw new TypeError("createForm rings must be an array of 2 to 64 rings.");
    const clean = rings.map((r, i) => {
      if (!Array.isArray(r) || r.length < 3 || r.length > 5 || r.some(n => !Number.isFinite(Number(n)))) throw new TypeError("Ring " + i + " must be [y, rx, rz, xOff?, zOff?] numbers.");
      const v = r.map(Number);
      if (v[1] <= 0 || v[2] <= 0) throw new RangeError("Ring " + i + " radii must be greater than 0.");
      if (i && v[0] <= Number(rings[i - 1][0])) throw new RangeError("Ring y values must increase.");
      return [v[0], v[1], v[2], v[3] || 0, v[4] || 0];
    });
    const caps = opts.caps == null ? [1, 1] : Array.isArray(opts.caps) ? opts.caps.map(Number) : [Number(opts.caps), Number(opts.caps)];
    if (caps.length !== 2 || caps.some(c => !Number.isFinite(c) || c < 0 || c > 2)) throw new RangeError("caps must be a number or [start, end], each 0 to 2.");
    const power = opts.power == null ? 2 : Number(opts.power);
    if (!Number.isFinite(power) || power < 1.2 || power > 8) throw new RangeError("power must be between 1.2 and 8.");
    enqueue("CREATE_FORM", facets({ id: objectId, name: String(name || "Form"), rings: clean, caps, power,
      pos: vector(opts.pos, [0, 0, 0], "pos"), rot: vector(opts.rot, [0, 0, 0], "rot") }, opts, [3, 1, 1], [64, 16, 8]));
    return objectId;
  },
  /* A mesh from your own vertices and faces: verts is a flat list
     [x, y, z, ...]; faces is a flat list where each face is its corner
     count (3 or 4) followed by that many vertex indices. Quads are kept as
     quads for edit mode and retopology. */
  createMesh(name, opts = {}) {
    const objectId = id(name), v = opts.verts, f = opts.faces;
    if (!Array.isArray(v) || v.length < 9 || v.length % 3 || v.length > 3 * 60000 || v.some(n => !Number.isFinite(Number(n)))) throw new TypeError("createMesh verts must be a flat list of up to 60000 [x, y, z] points.");
    if (!Array.isArray(f) || !f.length || f.length > 600000) throw new TypeError("createMesh faces must be a flat list of faces.");
    const nv = v.length / 3;
    for (let i = 0; i < f.length;) {
      const n = f[i];
      if (n !== 3 && n !== 4) throw new RangeError("createMesh: each face must start with 3 or 4.");
      for (let k = 1; k <= n; k++) { const q = f[i + k]; if (!Number.isInteger(q) || q < 0 || q >= nv) throw new RangeError("createMesh: face index out of range at " + (i + k) + "."); }
      i += n + 1;
    }
    enqueue("CREATE_MESH", { id: objectId, name: String(name || "Mesh"), verts: v.map(Number), faces: f.slice(), flat: opts.flat === true,
      pos: vector(opts.pos, [0, 0, 0], "pos"), rot: vector(opts.rot, [0, 0, 0], "rot") });
    return objectId;
  },
  createBox(name, opts = {}) {
    const objectId = id(name);
    enqueue("CREATE_BOX", { id: objectId, name: String(name || "Box"),
      size: vector(opts.size, [0.1, 0.1, 0.1], "size"),
      pos: vector(opts.pos, [0, 0, 0], "pos"), rot: vector(opts.rot, [0, 0, 0], "rot") });
    return objectId;
  },
  group(name, childIds = []) {
    if (!Array.isArray(childIds) || childIds.some(x => typeof x !== "string")) throw new TypeError("group childIds must be an array of object IDs.");
    const objectId = id(name);
    enqueue("GROUP", { id: objectId, name: String(name || "Group"), childIds: childIds.slice() });
    return objectId;
  },
  setMaterial(targetId, materialConfig = {}) {
    if (typeof targetId !== "string" || !targetId) throw new TypeError("setMaterial requires an object or group ID.");
    enqueue("SET_MATERIAL", { targetId, materialConfig: { ...materialConfig } });
  },
  writeVirtualFile(filename, content) {
    const name = String(filename || "");
    if (!name || name.length > 128 || /[\/\\]/.test(name) || name === "." || name === "..") {
      throw new TypeError("Virtual filenames must be simple names without folder paths.");
    }
    if (!Object.prototype.hasOwnProperty.call(virtualFiles, name) && Object.keys(virtualFiles).length >= MAX_FILES) {
      throw new RangeError("Virtual file limit reached (" + MAX_FILES + ").");
    }
    const text = String(content);
    const size = new TextEncoder().encode(text).byteLength;
    const prior = Object.prototype.hasOwnProperty.call(virtualFiles, name)
      ? new TextEncoder().encode(virtualFiles[name]).byteLength : 0;
    if (size > MAX_FILE_BYTES || totalFileBytes - prior + size > MAX_TOTAL_FILE_BYTES) {
      throw new RangeError("Virtual file size limit exceeded.");
    }
    totalFileBytes = totalFileBytes - prior + size;
    virtualFiles[name] = text;
  }
});
const consoleBridge = Object.freeze({
  log(...args) { log("info", args); },
  info(...args) { log("info", args); },
  warn(...args) { log("warn", args); },
  error(...args) { log("error", args); }
});
function errorLocation(error) {
  const stack = String(error && error.stack || "");
  const match = stack.match(/pj-script-run\.js:(\d+):(\d+)/);
  return match ? { line: Math.max(1, Number(match[1]) - 3), column: Number(match[2]) } : { line: null, column: null };
}
self.onmessage = async event => {
  const data = event.data || {};
  if (data.type !== "RUN") return;
  runId = data.runId;
  commandQueue = [];
  virtualFiles = Object.create(null);
  totalFileBytes = 0;
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const blocked = ["window", "document", "fetch", "XMLHttpRequest", "WebSocket", "indexedDB", "caches", "navigator", "location", "self", "postMessage", "close", "globalThis", "importScripts"];
    const args = ["pj", "console", ...blocked];
    const shadow = blocked.map(() => "undefined");
    const runner = new AsyncFunction(...args, '"use strict";\n' + String(data.code || "") + '\n//# sourceURL=pj-script-run.js');
    await runner(pj, consoleBridge, ...shadow);
    emit("DONE", { commands: commandQueue.slice(), files: { ...virtualFiles } });
  } catch (error) {
    const loc = errorLocation(error);
    emit("ERROR", { name: error && error.name || "Error", message: error && error.message || String(error),
      line: loc.line, column: loc.column });
  }
};
