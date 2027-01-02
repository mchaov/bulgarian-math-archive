import { execFileSync } from "node:child_process";
import { check, safe, sha256 } from "../discovery/session.mjs";

function bytes(base, args, input) {
  // Hooks can export the invoking checkout's index and object paths. A task or
  // a temporary test repository must always read its own Git metadata.
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY",
    "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_PREFIX"]) delete env[key];
  return execFileSync("git", ["--no-optional-locks", "--no-replace-objects", ...args], {
    cwd: base, env, input, maxBuffer: 128 * 1024 * 1024, stdio: "pipe",
  });
}

export const git = (base, ...args) => bytes(base, args).toString().trim();
export const head = base => git(base, "rev-parse", "HEAD");
export function clean(base) {
  check(!git(base, "status", "--porcelain", "-z", "--untracked-files=all", "--ignore-submodules=none"),
    "Commit or resolve pending files before continuing");
}

export function inScope(base, task, path) {
  safe(base, path);
  check(task.scope.some(s => s.endsWith("/") ? path.startsWith(s) : path === s), "Out of task scope " + path);
}

// Inspect the whole linear history. A later revert cannot hide a scope violation.
export function history(base, task, start, end) {
  const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
  check(oid.test(start) && oid.test(end) && git(base, "merge-base", start, end) === start, "Divergent task history");
  const commits = [], changes = [], net = new Map();
  if (start === end) git(base, "diff", "--check", start, end);
  let prior = start;
  for (const line of git(base, "rev-list", "--reverse", "--parents", start + ".." + end).split("\n").filter(Boolean)) {
    const [commit, ...parents] = line.split(" ");
    check(parents.length === 1 && parents[0] === prior, "Unexpected task commit parent " + commit);
    try { git(base, "diff", "--check", prior, commit); }
    catch (error) { throw Error("git diff --check failed on " + commit + "\n" + error.stdout, { cause: error }); }
    const fields = git(base, "diff", "--raw", "--abbrev=64", "--no-renames", "-z", prior, commit).split("\0");
    const files = [];
    for (let i = 0; i < fields.length - 1; i += 2) {
      const [oldMode, newMode, before, after] = fields[i].slice(1).split(" ");
      const path = fields[i + 1];
      inScope(base, task, path);
      files.push({ path, oldMode, newMode, before, after });
      const first = net.get(path) ?? { oldMode, before };
      if (first.oldMode === newMode && first.before === after) net.delete(path);
      else net.set(path, first);
    }
    commits.push(commit);
    changes.push(files);
    prior = commit;
  }
  check(prior === end, "Incomplete task history");
  return { commits, paths: [...net.keys()].sort(), changes };
}

// Read the actual committed bytes, once per distinct blob, in bounded batches.
export function blobHashes(base, files) {
  const hashes = new Map();
  const ids = new Set(files.flatMap(f => [f.before, f.after]));
  for (const id of ids) if (/^0+$/.test(id)) {
    hashes.set(id, null);
    ids.delete(id);
  }
  if (!ids.size) return hashes;
  const headers = bytes(base, ["cat-file", "--batch-check"], [...ids].join("\n") + "\n").toString().trimEnd();
  let batch = [], size = 0;
  function flush() {
    if (!batch.length) return;
    const data = bytes(base, ["cat-file", "--batch"], batch.map(x => x.id + "\n").join(""));
    let offset = 0;
    for (const { id, header, length } of batch) {
      const newline = data.indexOf(10, offset);
      const end = newline + 1 + length;
      check(data.toString("ascii", offset, newline) === header && data[end] === 10, "Invalid blob " + id);
      hashes.set(id, sha256(data.subarray(newline + 1, end)));
      offset = end + 1;
    }
    check(offset === data.length, "Unexpected Git batch length");
    batch = [];
    size = 0;
  }
  for (const header of headers.split("\n")) {
    const [id, type, count] = header.split(" ");
    const length = Number(count);
    check(ids.has(id) && type === "blob" && Number.isSafeInteger(length), "Expected committed blob " + header);
    if (size + length > 64 * 1024 * 1024 || batch.length >= 400) flush();
    batch.push({ id, header, length });
    size += length;
  }
  flush();
  return hashes;
}
