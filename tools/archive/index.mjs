import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { activeSeries, check, fileHash, json, main, root, safe, session, today } from "../discovery/session.mjs";
import { canArchive, reviewScouting, scoutKey } from "../review/scouting.mjs";
import { detectFormat, download, sourceURL } from "./http.mjs";
import { klasiraneEntry } from "./klasirane.mjs";

// A download is an untrusted review candidate. Only a separate, approved batch adds originals.
export async function archive(base, { run, url, series }, fetchImpl = fetch) {
  const current = session(base, run);
  current.editable();
  const sources = activeSeries(base);
  const { findings } = current;
  const id = series?.toUpperCase() ?? findings?.filters.series;
  const item = sources.find(s => s.id === id);
  check(findings && item && (!findings.filters.series || findings.filters.series === id),
    "Choose a series in the session");
  const target = sourceURL(url);
  check(!findings.registration && (!klasiraneEntry(target) || target === url) &&
    (findings.filters.indexed === undefined || klasiraneEntry(target)?.code === findings.filters.indexed),
  "Choose an exact document in this indexed session");
  const host = value => new URL(value).hostname.replace(/^www\./, "");
  check(item.pages.some(p => host(p.url) === host(target)), "Host needs approval for this competition");
  const reviewed = reviewScouting(json(base, "sources/scouting.json"), sources);
  check(canArchive(findings, reviewed, id, target), "Choose a reviewed URL in this session");
  const doc = await download(target, fetchImpl, 64 * 1024 * 1024);
  const extension = detectFormat({ ...doc, url: target });
  const directory = current.path + "/downloads";
  const path = directory + "/" + doc.sha256 + "." + extension;
  const entry = { date: today(), series: id, url: target, path, sha256: doc.sha256, size: doc.bytes.length };
  if (doc.url !== target) entry.resolvedUrl = doc.url;
  mkdirSync(safe(base, directory), { recursive: true });
  if (fileHash(base, path) === null) writeFileSync(safe(base, path), doc.bytes, { flag: "wx" });
  check(fileHash(base, path) === doc.sha256, "Existing download has different bytes");
  if (!findings.archives.some(a => a.sha256 === entry.sha256 && scoutKey(id, target) === scoutKey(a.series, a.url))) {
    findings.archives.push(entry);
    current.persist(findings);
  }
  return entry;
}

if (main(import.meta.url)) {
  const { values } = parseArgs({ options: Object.fromEntries(["run","series","url"].map(k => [k, { type: "string" }])) });
  const result = await archive(root, values);
  console.log(result.path, result.size, "bytes", result.url);
}
