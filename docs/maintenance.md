# Maintenance guide

The [contribution guide](../CONTRIBUTING.md) explains how to propose an addition or correction. The commands below run from the repository root with Node.js 22 or later. Run `npm ci` once. On PowerShell, use `npm.cmd` for commands with flags if necessary. Only `check` and `archive` contact sources. The other tools run offline.

## 1. Find material

A human can examine the [open questions](../research/OUTSTANDING.md), [watch list](../sources/websites.json) and [scouting decisions](../sources/scouting.json) directly. An agent can use [`$scan-contest-sources`](../.agents/skills/scan-contest-sources/SKILL.md) with a scope such as “Check IS for a changed 2018 grade 1 key.” The skill investigates public evidence and updates those two source lists. It stops before the commands below.

Keep one decision per competition and URL. The URL key ignores page fragments, preserves query parameters and compares escaped Cyrillic characters consistently. Record the referrer, first observation and latest inspection dates, evidence, and next step. For a direct document add `year`, `round` and `queuedOn`. Move the queue date forward only after seeing evidence of a possible revision. A new host needs explicit maintainer approval for this competition. Preserve `needs-approval` until the organizer and publication link are confirmed. Never include a private link, participant list, results table or registration file.

### Register a series or add approved indexed sources

Use `npm run check -- --series EMT --register` to open an offline metadata review. Stage a copy of `sources/websites.json` in the session. For a new, confirmed series, also stage its catalog entry, any new collections, an empty paper register and a competition brief. Preserve existing entries and closed identities.

For approved [Klasirane listings](../sources/klasirane-resources.json), call `stageIndexedSources(base, run, code, selections)` from [indexed.mjs](../tools/discovery/indexed.mjs) once. Pass the repository root, session ID, exact provider code and an array of reviewed `{url, round, evidence}` entries. Use the archive round and copy each document URL verbatim. Review and publish the metadata batch before downloading.

Use `npm run check -- --series EMT --indexed EMT --year 2025 --round MAIN` for a fresh, offline selection from the approved index. Only the matching document decisions enter the session. Keep the original video URL on corresponding appearances. Never fetch videos or lookup endpoints.

## 2. Check monitored pages

```sh
npm run check -- --series IS --year 2027 --round MAIN
npm run check -- --run 2027-12-05-01
```

Omit filters for all active competitions. The first command creates a new Sofia-date session under `.work/` and prints the actual ID. Replace the illustrative ID in every command with that ID. A session contains one `findings.json`. Resume a session to retry unsuccessful or unreviewed pages. Use a fresh session to recheck successful pages, change scope, pick up a changed watch list or refresh the queue of direct documents. A link on a monitored page cannot authorize another host. The host must belong to this competition in both the original session and the current watch list. Staged drafts and authorizations for other competitions have no effect on downloads.

The scanner visits configured pages sequentially, without executing embedded scripts or loading linked resources. Year and round filters keep undated or unclassified leads for inspection. A changed page digest may reflect a changed menu. Compare document bytes and inspect context before calling it a correction.

- `checked` means relevant links were found. A known link can still require a decision.
- For `manual`, inspect the page, then add a `manualReview` object with an ISO `date` and `note` to the original check. Preserve the recorded status.
- Retry `failed` pages. Record a deferred investigation if the page remains inaccessible. Respect access limits.

## 3. Preserve a verified original

For local PDF or PDF-only ZIP review, install Python 3.11+ and PyMuPDF in a virtual environment. For scans, enable Bulgarian Windows OCR or install Tesseract with Bulgarian data. Run `python -B tools/extraction/extract.py INPUT .work/NEW-DIRECTORY --sha256 HASH`. The output contains numbered PNGs and `review.json`. Use `--members FILE` to verify an existing ZIP member inventory or `--ocr always` for a broken text layer. Compare formulas, choices, tables and drawings with each page before transcription. Keep unsupported bundles in research.

Choose an exact public link from the session or a queued direct document. Confirm the issuing organization, year, competition, variant, audience, printed edition and document role. Check the URL and attribution manually. The following URL illustrates the argument format.

```sh
npm run archive -- --run 2027-12-05-01 --series IS --url "https://example.org/paper.pdf"
```

The download is saved under `.work/<run>/downloads/` by SHA-256. A changed revision receives another name. An unsupported format or an unsafe redirect stops the download. Treat HTML, ZIP and office originals as untrusted. Never execute embedded programs. Record HTML attachments with their parent page and inspect ZIP member paths and checksums before inclusion.

Compare the digest to [the inventory](../sources/documents.json). Reuse an existing file for identical bytes and add its new alias and source relationships. For a new file, preserve its bytes under `staged/raw/<competition>/<year>/` inside the session. Preserve bundle-relative names. Use `raw/shared/` for a new original shared across competitions. Stage the complete updated `sources/documents.json` under that same `staged/` root. Include the download URL, referrer, original names, role, attribution and rights evidence. Sources with no accessible original can have a public citation and locator with an explicit gap.

## 4. Review the mathematical evidence

Edit the session's `findings.json`. Keep the existing `id`, `started`, `filters`, `checks`, `archives` and `candidates`. Add current findings as follows.

- `notes` contains one follow-up per affected competition with `series`, `url`, `note` and `nextCheck` in YYYY-MM-DD format.
- `events` follows the [research schema](../schemas/research.schema.json). Preserve the distinction between an expected paper and a verified one. A `published` or `cancelled` event closes a matching expectation.
- `papers` contains records like the synthetic one below. Use collection IDs from the catalog. Copy the printed date or period into `period`, matching the paper's `dateLabel`. Use the same string identifiers in `numbers` and `positions` as in the register, including subparts. Include the entire paper in order. Never infer numbering from an unrelated edition.

```json
{
  "series": "IS",
  "paperId": "IS-2027-MAIN-1",
  "collectionIds": [1],
  "round": "MAIN",
  "period": "04.12.2027",
  "url": "https://example.org/paper.pdf",
  "status": "reviewed",
  "numbers": ["1"],
  "positions": [
    {
      "position": "1",
      "status": "verified",
      "action": "add",
      "id": "IS-2027-1-01",
      "question": "с. 1",
      "questionUrl": "https://example.org/paper.pdf#page=1",
      "key": "с. 2",
      "keyUrl": "https://example.org/key.pdf#page=2",
      "duplicateCheck": "Compared the numbers, choices and diagram with related editions.",
      "visuallyChecked": true,
      "answerBasis": "official-key",
      "solutionBasis": "best-effort",
      "reason": "The organizer supplies a key only."
    }
  ]
}
```

Set `visuallyChecked` only after examining the exact original. Verify the question, labels and all illustrations, then match the latest official grading evidence. Each verified appearance needs its own evidence.

- `add` supplies a new canonical record and primary appearance. `repeat` adds an appearance pointing to a stable ID. Keep altered options and diagrams in the alternate presentation.
- `correct` preserves the ID and paper position. Record `previous` and `reason`. Review every appearance that inherits changed wording, classifications or answers. Preserve the earlier version with an explicit presentation when required.
- An official solution needs `solutionUrl`. If the answer comes from that solution, use its URL as `keyUrl` too. For a documented missing official answer, omit `key` and `keyUrl`, include `missingEvidence` and `checkedUrls`, and label both components `best-effort`. An unavailable explanation requires the official key and a reason.
- Keep existing unchanged positions as `published` or `duplicate`. Mark unresolved positions `missing-paper`, `missing-key`, `ambiguous`, `missing-date` or `excluded` with `reason` and `next`. Unfinished `pending` reviews block a batch. For unknown numbering use `numbers: null`, `positions: []`, an overall status such as `incomplete`, a reason and the next check.

```sh
npm run review -- --run 2027-12-05-01
```

Review alone reads findings and prints evidence for affected positions. It leaves the archive unchanged.

## 5. Prepare a local batch

For each changed file put the **complete proposed replacement** under `.work/<run>/staged/` using exactly its final relative path, including any existing unchanged entries. Stage the affected `compiled/<code>/<year>.json`, `sources/papers/<code>.json`, inventories, new documents, images, research summaries or catalog changes as applicable. A research-only batch can have no changed questions. Work in a single session at a time.

```sh
npm run review -- --run 2027-12-05-01 --prepare
npm run publish -- --run 2027-12-05-01 --dry-run
```

Preparation derives current tracking and event records from the findings and rebuilds the staged reports, including the [contribution ledger](../research/LEDGER.md). These generated paths replace any manually staged versions. It compares all changed appearances to the review and writes `batch.json`. A simplified example uses placeholder digests here only.

```json
{
  "version": 1,
  "baseline": "<structured archive SHA-256>",
  "files": [
    {
      "path": "compiled/IS/2027.json",
      "beforeSha256": null,
      "afterSha256": "<staged file SHA-256>"
    }
  ],
  "findingsSha256": "<review SHA-256>"
}
```

The dry run verifies the combined staged and unchanged archive. Present the exact file list, changed positions, evidence, remaining gaps, comparisons with earlier records and SHA-256 approval digest to the maintainer. An edit invalidates approval. To revise an unpublished session, move its `batch.json` aside outside `staged/`, correct the inputs, prepare again and request approval of the fresh digest.

## 6. Publish and verify

After explicit approval of that exact batch, run the following with the actual digest.

```sh
npm run publish -- --run 2027-12-05-01 --approval <digest>
npm run verify
```

Publication installs only changed files. It writes a local receipt upon successful verification. Keep the current research state in the archive and temporary session files under ignored `.work/`. A local publication performs no Git operations.

If verification fails, the tool restores the previous bytes. If execution is interrupted, first ensure no publication is running. Inspect `.work/.publication/journal.json` and the session receipt. Use `npm run publish -- --run 2027-12-05-01 --recover` to reverse an interrupted installation or finish cleanup for a verified one. Conflicting external edits require manual comparison before recovery. If no journal exists, publication has not started installing live files. Confirm the session is inactive and inspect the lock before moving it aside. Rerun verification after recovery.

Use `npm run report` to rebuild current reports, `npm run validate` to run offline archive checks and `npm run export` for the combined archive file. Keep the generated export out of the source tree submitted for review.
