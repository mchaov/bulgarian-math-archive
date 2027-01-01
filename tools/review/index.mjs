import { parseArgs } from "node:util";
import { review } from "./findings.mjs";
import { match } from "./match.mjs";
import { stageResearch } from "./state.mjs";
import { check, fileHash, main, root, save, session } from "../discovery/session.mjs";
import { reviewScope } from "./scope.mjs";
import { manifest, runTool } from "../publication/files.mjs";

export function inspectReview(base, id, { prepare = false, execute = runTool } = {}) {
  const current = session(base, id);
  check(current.findings, "Missing findings");
  const staged = current.path + "/staged";
  const sources = reviewScope(base, staged, current.findings);
  const reviewResult = review(current.findings, sources);
  if (!prepare) return reviewResult;
  current.editable();
  match(base, staged, reviewResult);
  stageResearch(base, staged, current.findings, sources);
  execute(base, "reporting", "--overlay", staged);
  const batch = {
    ...manifest(base, staged),
    findingsSha256: fileHash(base, current.path + "/findings.json"),
  };
  current.editable();
  save(base, current.path + "/batch.json", batch);
  return { ...reviewResult, batch };
}

if (main(import.meta.url)) {
  const { values } = parseArgs({ options: { run: { type: "string" }, prepare: { type: "boolean" } } });
  const { counts, ready, batch } = inspectReview(root, values.run, values);
  console.log(values.run, counts);
  for (const [ref, { row }] of ready) console.log(row.action, row.id, ref, row.questionUrl, row.keyUrl ?? row.missingEvidence);
  if (batch) console.log("Prepared", batch.files.length, "files. Inspect batch.json and the staged files before publication.");
}
