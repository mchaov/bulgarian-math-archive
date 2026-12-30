import { createHash, randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const main = url => process.argv[1] && url === pathToFileURL(process.argv[1]).href;
export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Sofia" }).format(new Date());
export const sha256 = value => createHash("sha256").update(value).digest("hex");
export const pretty = value => JSON.stringify(value, null, 2) + "\n";
export const text = value => typeof value === "string" && value.trim().length > 0;
export const day = value => /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value))
  && new Date(value).toISOString().startsWith(value);

export function check(value, message) {
  if (!value) throw Error(message);
}

export function workPath(run) {
  check(/^\d{4}-\d\d-\d\d-\d{2,}$/.test(run) && day(run.slice(0, 10)), "Expected --run YYYY-MM-DD-NN");
  return ".work/" + run;
}

// Only repository-relative paths can enter the working set, including in recovery manifests.
export function safe(base, relative) {
  check(text(relative), "Empty path");
  let file = base;
  for (const part of relative.split("/")) {
    check(part && part !== "." && !/[. ]$|[\\<>:"|?*\x00-\x1f]/.test(part)
      && !/^(?:con|nul|prn|aux|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part), "Invalid path " + relative);
    file = join(file, part);
    check(!lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink(), "Linked path " + relative);
  }
  return file;
}

export const json = (base, relative) => JSON.parse(readFileSync(safe(base, relative), "utf8"));
export function fileHash(base, relative) {
  const file = safe(base, relative);
  return existsSync(file) ? sha256(readFileSync(file)) : null;
}

export function save(base, relative, value) {
  const file = safe(base, relative);
  mkdirSync(dirname(file), { recursive: true });
  const temp = file + "." + randomUUID() + ".tmp";
  writeFileSync(temp, pretty(value), { flag: "wx" });
  renameSync(temp, file);
}

export function activeSeries(base) {
  const { series } = json(base, "sources/websites.json");
  check(Array.isArray(series) && series.every(s => /^[A-Z]+$/.test(s.id) && s.id !== "EKP")
    && new Set(series.map(s => s.id)).size === series.length, "Invalid website catalog");
  return series;
}

export function session(base, id) {
  const path = workPath(id);
  const input = path + "/findings.json";
  let before = fileHash(base, input);
  const findings = before ? json(base, input) : null;
  if (findings) check(findings.id === id, "Review session ID mismatch");
  function editable() {
    check(!existsSync(safe(base, ".work/.publication")), "Active publication or recovery needed");
    check(!existsSync(safe(base, path + "/publication.json")), "Closed session");
    check(!existsSync(safe(base, path + "/batch.json")), "Batch already prepared");
    check(fileHash(base, input) === before, "Concurrent modification of findings");
  }
  return { path, findings, editable, persist(value) {
    editable();
    save(base, input, value);
    before = sha256(pretty(value));
  } };
}
