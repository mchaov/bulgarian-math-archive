import { existsSync } from "node:fs";
import { parseArgs, isDeepStrictEqual } from "node:util";
import { check, fileHash, json, main, root, safe, sha256, workPath } from "../discovery/session.mjs";
import { reviewScope } from "../review/scope.mjs";
import { review } from "../review/findings.mjs";
import { match } from "../review/match.mjs";
import { manifest, runTool } from "./files.mjs";
import { install, recover } from "./transaction.mjs";

export function publish(base, run, { approval, execute = runTool } = {}) {
  const directory = workPath(run);
  const batchPath = directory + "/batch.json";
  const findingsPath = directory + "/findings.json";
  const staged = directory + "/staged";
  check(!existsSync(safe(base, ".work/.publication")), "Active publication or recovery needed");
  check(!existsSync(safe(base, directory + "/publication.json")), "Already published");
  const batchHash = fileHash(base, batchPath);
  const { findingsSha256, ...batch } = json(base, batchPath);
  const digest = sha256(JSON.stringify([run, batchHash, findingsSha256]));
  if (approval !== undefined) check(approval === digest, "Approval must match the dry-run digest");
  function assertCurrent() {
    check(batchHash === fileHash(base, batchPath) && findingsSha256 === fileHash(base, findingsPath)
      && isDeepStrictEqual(batch, manifest(base, staged)), "Stale batch. Prepare and review again.");
  }
  assertCurrent();
  const findings = json(base, findingsPath);
  check(findings.id === run, "Wrong review session");
  const reviewed = review(findings, reviewScope(base, staged, findings));
  match(base, staged, reviewed);
  execute(base, "validation", "--overlay", staged);
  if (approval !== undefined) {
    install(base, run, batch.files, digest, assertCurrent, () => {
      execute(base, "validation");
      execute(base, "reporting", "--check");
    });
  }
  return { dryRun: approval === undefined, digest, changes: reviewed.ready.size, files: batch.files.map(f => f.path) };
}

if (main(import.meta.url)) {
  const { values } = parseArgs({ options: {
    run: { type: "string" }, "dry-run": { type: "boolean" }, approval: { type: "string" }, recover: { type: "boolean" },
  } });
  check([values["dry-run"], values.approval !== undefined, values.recover].filter(Boolean).length <= 1,
    "Choose dry run, approval or recovery");
  console.log(values.recover ? recover(root, values.run) : JSON.stringify(publish(root, values.run, values), null, 2));
}
