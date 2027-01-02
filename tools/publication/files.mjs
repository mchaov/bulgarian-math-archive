import { existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { check, safe, fileHash, sha256 } from "../discovery/session.mjs";

const metadata = [
  /^summary\.md$/,
  /^compiled\/[A-Z]+\/\d{4}\.json$/,
  /^sources\/(?:papers\/[A-Z]+|documents|websites|scouting)\.json$/,
  /^research\/(?:tracking|events)\.json$/,
  /^research\/(?:competitions\/[A-Z]+|COVERAGE|OVERVIEW|OUTSTANDING|LEDGER)\.md$/,
  /^research\/MISSING\.(?:md|html)$/,
  /^catalog\/(?:competitions|collections|classifications|response-types)\.json$/,
  /^assets\/manifest\.json$/,
];
export const mutable = path => metadata.some(rx => rx.test(path));
export const allowed = path => mutable(path) || /^assets\/[A-Z]+\/\d{4}\/[\w-]+\.png$/.test(path) ||
  /^raw\/(?:[A-Z]+|shared)\/.+\.(?:pdf|docx?|xlsx?|html?|zip|png|jpe?g|gif|mso|wmz|xml)$/i.test(path);

export function list(base, directory) {
  const dir = safe(base, directory);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(x => {
      check(x.isFile() || x.isDirectory(), "Unexpected link or device " + x.name);
      return x.isFile();
    })
    .map(x => (x.parentPath.slice(dir.length + 1).replaceAll("\\", "/") + "/" + x.name).replace(/^\//, ""))
    .sort();
}

// A batch is bound to the complete structured baseline, including the two inventories.
// The offline validator independently hashes the original bytes referenced by the inventories.
export function baseline(base) {
  const paths = ["catalog", "compiled", "research", "sources"]
    .flatMap(folder => list(base, folder).map(p => folder + "/" + p));
  paths.push("assets/manifest.json", "summary.md");
  return sha256(JSON.stringify(paths.map(path => [path, fileHash(base, path)])));
}

export function manifest(base, staged) {
  const seen = new Set();
  const files = [];
  for (const path of list(base, staged)) {
    check(allowed(path) && !seen.has(path.toLowerCase()), "Unexpected staged path " + path);
    seen.add(path.toLowerCase());
    const beforeSha256 = fileHash(base, path);
    const afterSha256 = fileHash(base, staged + "/" + path);
    if (beforeSha256 === afterSha256) continue;
    check(!beforeSha256 || mutable(path), "Originals and images are immutable " + path);
    files.push({ path, beforeSha256, afterSha256 });
  }
  check(files.length, "Empty batch");
  return { version: 1, baseline: baseline(base), files };
}

export function runTool(base, tool, ...args) {
  execFileSync(process.execPath, ["tools/" + tool + "/index.mjs", ...args], { cwd: base, stdio: "inherit" });
}
