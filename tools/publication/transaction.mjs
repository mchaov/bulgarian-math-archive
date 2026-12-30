import { copyFileSync, constants, existsSync, linkSync, mkdirSync, renameSync, rmSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import { check, safe, json, save, workPath, fileHash, today } from "../discovery/session.mjs";
import { allowed, mutable } from "./files.mjs";

const lock = ".work/.publication";
const journal = lock + "/journal.json";
const backup = i => lock + "/" + i + ".old";
const next = i => lock + "/" + i + ".new";
const receipt = id => workPath(id) + "/publication.json";

export function recover(base, runId) {
  const { id, files, digest } = json(base, journal);
  check(runId === id && Array.isArray(files) && files.length, "Wrong recovery session");
  const closed = existsSync(safe(base, receipt(id)));
  if (closed) check(json(base, receipt(id)).digest === digest, "Conflicting publication receipt");
  // Check all touched files before reverting any. Stop on concurrent edits.
  const reverse = [];
  for (const [i, { path, beforeSha256, afterSha256 }] of files.entries()) {
    check(allowed(path) && (mutable(path) || beforeSha256 === null), "Unexpected recovery target " + path);
    const current = fileHash(base, path);
    if (!closed && current === beforeSha256) continue;
    check(current === afterSha256, "External edit at " + path + ". Inspect " + journal);
    if (closed) continue;
    if (beforeSha256) check(fileHash(base, backup(i)) === beforeSha256, "Missing backup for " + path);
    reverse.push([i, path, beforeSha256]);
  }
  for (const [i, path, before] of reverse.reverse()) {
    const target = safe(base, path);
    if (before) renameSync(safe(base, backup(i)), target);
    else unlinkSync(target);
  }
  rmSync(safe(base, lock), { recursive: true });
  return closed ? "Verified completed publication" : "Restored previous state";
}

// The journal becomes visible before the first live edit. A receipt is the last change.
export function install(base, runId, files, digest, assertCurrent, verify) {
  const folder = safe(base, lock);
  mkdirSync(folder);
  try {
    assertCurrent();
    check(!existsSync(safe(base, receipt(runId))), "Already published");
    for (const [i, { path, beforeSha256, afterSha256 }] of files.entries()) {
      check(allowed(path) && (!beforeSha256 || mutable(path)), "Unexpected publication target " + path);
      if (beforeSha256) {
        copyFileSync(safe(base, path), safe(base, backup(i)), constants.COPYFILE_EXCL);
        check(fileHash(base, backup(i)) === beforeSha256, "Stale file " + path);
      }
      copyFileSync(safe(base, workPath(runId) + "/staged/" + path), safe(base, next(i)), constants.COPYFILE_EXCL);
      check(fileHash(base, next(i)) === afterSha256, "Staged file changed " + path);
    }
    save(base, journal, { id: runId, digest, files });
    for (const [i, { path, beforeSha256 }] of files.entries()) {
      const file = safe(base, path);
      check(fileHash(base, path) === beforeSha256, "Stale file " + path);
      if (beforeSha256) renameSync(safe(base, next(i)), file);
      else {
        mkdirSync(dirname(file), { recursive: true });
        linkSync(safe(base, next(i)), file);
      }
    }
    check(verify() !== false, "Post-publication check failed");
    for (const file of files) {
      check(fileHash(base, file.path) === file.afterSha256, "Concurrent edit " + file.path);
    }
    save(base, receipt(runId), { digest, date: today(), files: files.length });
  } catch (error) {
    if (existsSync(safe(base, journal))) recover(base, runId);
    else rmSync(folder, { recursive: true, force: true });
    throw error;
  }
  rmSync(folder, { recursive: true });
}
