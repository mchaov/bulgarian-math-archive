# Developer guide

Use this guide to install the tools, inspect the Bulgarian Mathematical Archive, preserve a source, or review a change. You can read the [compiled JSON](compiled/) and [original documents](raw/) directly without installing anything.

[Install](#install-and-verify) · [Commands](#command-reference) · [Maintain the archive](#maintain-the-archive) · [Examples](#use-the-functions) · [Function index](#function-index) · [Troubleshooting](#troubleshooting)

## Install and verify

Use Git, Node.js 22 or later, and npm. Clone the repository once. If you already have a checkout, start at `node --version` in its root.

```sh
git clone https://github.com/mchaov/bulgarian-math-archive.git
cd bulgarian-math-archive
node --version
npm --version
npm ci
npm run verify
```

A successful run passes the tests, prints `Archive verified` with counts, and ends with `Reports verified`. Verification reads the original documents and images, so use a checkout that includes `raw/` and `assets/`. No server, database, API key, or build step is required.

For an existing clean checkout, use `git pull --ff-only` before starting a new review. Rerun `npm ci` when the lockfile changes. Keep development dependencies installed. On Windows PowerShell, use `npm.cmd` in place of `npm`, especially when passing flags. For example, `npm.cmd run report -- --check` checks the reports without rewriting them.

### What the tools use

[package.json](package.json) declares the scripts and four direct dependencies. [package-lock.json](package-lock.json) pins the installation. Use `npm ls --depth=0` to see the versions installed locally.

| Dependency | Use in this repository |
| --- | --- |
| Node.js | ES modules, command-line arguments, file access, SHA-256, HTTP requests through `fetch`, and the built-in test runner |
| `jsdom` | Parse monitored HTML and extract links without executing page scripts or loading linked resources |
| `ajv` and `ajv-formats` | Validate records against the [JSON Schemas](schemas/) and check calendar dates |
| `katex` | Parse supported math expressions and reject malformed notation. Mathematical correctness still needs human review. |

## Command reference

Run commands from the repository root. The first `--` passes subsequent flags to the script. Only **check** and **archive** contact source websites. The other scripts run offline after installation.

| Command | Entry point | What it reads or changes |
| --- | --- | --- |
| `npm run check` | [discovery/check.mjs](tools/discovery/check.mjs) | Checks all active series unless filtered. Writes page checks and candidate links to `.work/<run>/findings.json`. |
| `npm run archive` | [archive/index.mjs](tools/archive/index.mjs) | Uses `--run`, `--series` and `--url` to download one document and record its checksum. A single-series run can supply the series automatically. |
| `npm run review` | [review/index.mjs](tools/review/index.mjs) | Checks findings for `--run`. With `--prepare`, matches staged files to evidence, generates research updates and writes `batch.json`. |
| `npm run publish` | [publication/index.mjs](tools/publication/index.mjs) | Previews the batch for `--run` by default. `--approval` installs it locally. `--recover` handles interrupted installs. |
| `npm run report` | [reporting/index.mjs](tools/reporting/index.mjs) | Rebuilds the [archive summary](summary.md), the missing statements tracker in [Markdown](research/MISSING.md) and [searchable HTML](research/MISSING.html), plus [LEDGER](research/LEDGER.md), [OVERVIEW](research/OVERVIEW.md), [COVERAGE](research/COVERAGE.md) and [OUTSTANDING](research/OUTSTANDING.md). Use `--check` to compare only. |
| `npm run validate` | [validation/index.mjs](tools/validation/index.mjs) | Checks schemas, relationships, evidence, research state, original bytes and PNG dimensions. Prints totals. |
| `npm run export` | [export/index.mjs](tools/export/index.mjs) | Validates and writes `dist/archive.json`. Use `--check` to compare an existing export without replacing it. |
| `npm test` | [tests](tests/) | Runs `node --test` for unit and integration tests. |
| `npm run tasks -- --help` | [tasks/index.mjs](tools/tasks/index.mjs) | Lists commands for creating plans, recording checkpoints and reconciling outcomes. |
| `npm run verify` | [package.json](package.json) | Runs tests, archive validation, report freshness and portable task validation. Stops at the first failure. |

### Plan and track work

The [task guide](tasks/README.md) covers manual plans, ledger and approved index generators, separate work and tracking commits, recovery, and follow-up. Execution needs Git and a full checkout. The tests use isolated temporary Git repositories. `npm run tasks -- validate` reads portable plans, templates, history and boards without local state.

Use [generate.mjs](tools/tasks/generate.mjs) to add a source adapter. Return ordered tasks with stable selectors and input hashes. Resolve those selectors in `slices` and check them in `validateSource`. The [queue](tools/tasks/queue.mjs) checks transitions, [proof](tools/tasks/proof.mjs) matches publications to commits, and [receipts](tools/tasks/receipts.mjs) checks records. Exercise a handoff with `node --test tests/integration/tasks-workflow.test.mjs`.

### Routine maintenance

Run a focused test while changing one tool. Run the full checks before submitting changes.

```sh
node --test tests/unit/maintenance-discovery.test.mjs
node --test tests/integration/maintenance-workflow.test.mjs
npm run verify
```

After an intentional change to the underlying data, refresh stale reports with `npm run report`, inspect `git diff -- summary.md research/`, then rerun `npm run verify`. The review workflow below generates its own staged reports.

For a combined dataset, run `npm run export` followed by `npm run export -- --check`. The JSON contains records, inventories, counts and a [payload digest](docs/data-model.md#combined-export). Keep `raw/` and `assets/` alongside the archive when consumers need the referenced files. Leave `dist/`, `.work/` and `node_modules/` untracked.

## Maintain the archive

The example follows the Ivan Salabashev tournament (`IS`). The year, session ID and URL below are illustrative. Start with the [competition brief](research/competitions/IS.md), [paper register](sources/papers/IS.json), [open questions](research/OUTSTANDING.md) and [scouting decisions](sources/scouting.json).

### 1. Check monitored pages

For a new source, follow the [discovery procedure](docs/maintenance.md#1-find-material). Agents use [scan-contest-sources](.agents/skills/scan-contest-sources/SKILL.md) separately. Discovery can update only the watch list and scouting decisions. Get maintainer approval for a new host for that competition before using it.

```sh
npm run check -- --series IS --year 2027 --round MAIN
```

Choose the series and round from [websites.json](sources/websites.json). The command prints a session ID based on the date in Sofia and the path to `findings.json`. **Replace every occurrence of `2027-12-05-01` below with the ID it prints.**

Inspect `checks[].links` and `candidates`. A `checked` page yielded leads. For `manual`, inspect it and record a dated `manualReview` note. Retry failed or unreviewed pages with `npm run check -- --run 2027-12-05-01`. Start a fresh run to change filters, refresh the watch list or revisit a successful page.

### 2. Archive one original

Confirm the publisher, paper, variant, grade group and role. Replace the example URL with the **exact public URL** of a selected document from this session. Skip participant lists, results, private links and credentials.

```sh
npm run archive -- --run 2027-12-05-01 --series IS --url "https://example.org/paper.pdf"
```

The command saves `.work/<run>/downloads/<sha256>.<ext>` and records the download in `findings.json`. It leaves the live archive unchanged. Compare the digest with [sources/documents.json](sources/documents.json) using the [local file example](#check-whether-a-file-is-already-archived).

- For known bytes, reuse the document ID and record the additional source URL.
- For new bytes, copy the file unchanged into `.work/<run>/staged/raw/IS/2027/`. Stage the complete updated `sources/documents.json` under the same `staged/` root. Keep the public URL, referrer, original name, credit and reuse terms.
- Give revised documents and new illustrations new paths. Preserve existing originals and images. Follow [sources and attribution](docs/sources-and-attribution.md) for shared files, HTML attachments and ZIP members.

### 3. Review and prepare changes

Complete `findings.json` using the [worked review record](docs/maintenance.md#4-review-the-mathematical-evidence). Keep every printed position in order. Use `add` for a new problem, `repeat` for another appearance of an existing ID and `correct` for a documented correction. Check the original visually and record [answer and solution evidence](docs/editorial-guidelines.md#record-grading-evidence) separately.

```sh
npm run review -- --run 2027-12-05-01
```

Review the counts and citations. Resolve or separate pending reviews. Put complete replacement files under `.work/<run>/staged/`, mirroring repository paths. For example, a new paper may need `compiled/IS/2027.json`, `sources/papers/IS.json`, new PNGs and `assets/manifest.json`. Include unchanged records in each edited file. The tools read all other files from the live archive.

```sh
npm run review -- --run 2027-12-05-01 --prepare
npm run validate -- --overlay .work/2027-12-05-01/staged
npm run report -- --overlay .work/2027-12-05-01/staged --check
npm run publish -- --run 2027-12-05-01 --dry-run
```

Preparation writes the staged tracking data, events and reports, then records the proposed files and checksums in `batch.json`. The dry run validates the proposal and prints the file list, change count and approval digest.

### 4. Apply an approved batch locally

**Stop for explicit human approval of the exact SHA-256 digest.** Show the files, affected positions, evidence, previous decisions, unresolved gaps and check results. If inputs change, prepare and review a fresh batch.

Only after approval, replace `APPROVED_DIGEST` with the approved value.

```sh
npm run publish -- --run 2027-12-05-01 --approval APPROVED_DIGEST
npm run verify
git status --short
```

A successful installation writes `.work/<run>/publication.json`. Git commits and pushes are separate. Use `npm run publish` for this repository script. The registry command `npm publish` has a different purpose.

## Use the functions

Paste each complete block into PowerShell or a POSIX shell at the repository root. Each command runs one ES module offline and exits without writing files.

### Trace a problem to its paper and key

```sh
node --input-type=module -e "
import { view } from './tools/archive-data.mjs'
const files = view()
const edition = files.load('compiled/IS/2018.json')
const item = edition.appearances.find(a =>
  a.paperId === 'IS-2018-MAIN-1' && a.position === '8')
const problem = edition.problems.find(p => p.id === item.problemId)
const content = item.presentation ?? problem
console.log(problem.title, content.correctChoice, content.answer)
console.log(item.answerBasis, item.solutionBasis)

const docs = files.load('sources/documents.json').documents
for (const citation of item.citations) {
  const doc = docs.find(d => d.id === citation.documentId)
  console.log(citation.roles, citation.label, doc?.path ?? citation.url)
}
"
```

Expect `Числото на върха`, choice `В`, answer `16.`, and `official-key` with `best-effort`. The two citations lead to the question and the key. This example uses a primary appearance with single-document citations. For repeats, look up the canonical ID across **all** editions and use the selected appearance's presentation when present. See the [data model](docs/data-model.md).

### Check whether a file is already archived

Try a known paper first. Then substitute the path printed by `npm run archive` to check a download.

```sh
node --input-type=module -e "
import { readFileSync } from 'node:fs'
import { sha, view } from './tools/archive-data.mjs'
const inventory = view().load('sources/documents.json').documents
function findOriginal(path) {
  const digest = sha(readFileSync(path))
  return inventory.find(doc => doc.id === digest)?.path ?? 'No matching bytes'
}
console.log(findOriginal('raw/IS/2018/main/paper-1.pdf'))
"
```

The sample prints `raw/IS/2018/main/paper-1.pdf`. This lookup compares bytes, so it also finds an identical copy saved under another name. A new digest still requires a visual review of the document.

### Test discovery without a network request

```sh
node --input-type=module -e "
import { discover } from './tools/discovery/pages.mjs'
const series = { id: 'IS', pages: [{ url: 'https://example.org/' }] }
const [page] = await discover(series, {
  year: 2027,
  fetchImpl: async () => new Response('<a href=paper.pdf>Задачи 2027</a>')
})
console.log(page.status, page.links[0].kind, page.links[0].url)
"
```

Expect `checked paper https://example.org/paper.pdf`. The injected response supplies the whole page. See the [workflow tests](tests/integration/maintenance-workflow.test.mjs) for temporary sessions, simulated downloads, approval checks and rollback.

## Function index

These ES modules live under [tools/](tools/). For example, `archive(view())` in `archive-data.mjs` reads local data, while `archive(base, options)` in `archive/index.mjs` downloads a selected source. Import the library modules below for reusable functions. The validation and export `index.mjs` files execute their commands on import.

| Module | Exports and responsibilities |
| --- | --- |
| [archive-data.mjs](tools/archive-data.mjs) | `root` and `fixed` identify inputs. `view(overlay)` exposes `load`, `files` and `locate`. `archive` loads records, `counts` summarizes them, `json` formats output and `sha` hashes bytes. |
| [discovery/session.mjs](tools/discovery/session.mjs) | `root`, `main`, `today`, `workPath` and `session` handle startup and session state. `activeSeries` loads the watch list. `safe`, `check`, `text` and `day` validate inputs. `json`, `pretty`, `save`, `fileHash` and `sha256` handle storage and digests. |
| [discovery/check.mjs](tools/discovery/check.mjs) and [pages.mjs](tools/discovery/pages.mjs) | `inspect` starts or resumes a run. `discover` parses pages, filters links and returns check results. |
| [archive/http.mjs](tools/archive/http.mjs) and [index.mjs](tools/archive/index.mjs) | `sourceURL` normalizes links, `participantMaterial` flags excluded content, `download` limits redirects and bytes, and `detectFormat` checks the file type. `archive` records the download. |
| [review/scouting.mjs](tools/review/scouting.mjs) | `scoutKey` identifies a series and URL. `reviewScouting` checks decisions, `candidateDocuments` selects queued sources and `canArchive` checks session eligibility. |
| [review/findings.mjs](tools/review/findings.mjs), [match.mjs](tools/review/match.mjs), [state.mjs](tools/review/state.mjs) and [index.mjs](tools/review/index.mjs) | `positionKey` identifies a paper position. `review` validates evidence, `match` compares proposed changes, `stageResearch` updates staged tracking and events, and `inspectReview` coordinates preparation. |
| [publication/files.mjs](tools/publication/files.mjs) | `mutable`, `allowed` and `list` control file selection. `baseline` hashes the structured archive, `manifest` records changes and `runTool` calls other tools. |
| [publication/index.mjs](tools/publication/index.mjs) and [transaction.mjs](tools/publication/transaction.mjs) | `publish` verifies the batch and approval. `install` applies changes with backups and a journal. `recover` restores files or finishes cleanup. |
| [validation/schema.mjs](tools/validation/schema.mjs) and [verify.mjs](tools/validation/verify.mjs) | `schemas` builds the schema validator. `verifyFiles` checks inventories against disk. `verify(view())` returns validated `data` and `totals`. |
| [validation/content.mjs](tools/validation/content.mjs) and [math.mjs](tools/validation/math.mjs) | `check` asserts conditions, `unique` indexes records, `presentation` checks choices and images, `evidence` checks citation roles, `reordered` checks alternate choices and `verifyMath` parses formulas. |
| [reporting/index.mjs](tools/reporting/index.mjs) and [summary.mjs](tools/reporting/summary.mjs) | `runReports(view(), { check: true })` checks the root summary and research reports. Omit the options to regenerate them. `archiveSummary` renders the overview using the same grading and gap counts as the research reports. |
| [reporting/reports.mjs](tools/reporting/reports.mjs) and [reporting/missing.mjs](tools/reporting/missing.mjs) | `reports(data)` returns lines for each report. `SUMMARY` becomes `summary.md` at the archive or staging root. The tracker uses the ledger’s merged paper positions. `MISSING` contains Markdown and `MISSING.html` uses the [offline template](tools/reporting/missing.html). |
| [export/bundle.mjs](tools/export/bundle.mjs) | `bundle({ data, totals })` builds the combined JSON payload and digest in memory. |

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| A source is rejected | Check the exact URL against the session and current watch list. The host must be approved for that series in both. Start a new run after a watch-list change. |
| Download fails | Check the file type, redirect and size. The tools allow 8 MiB per monitored page, 64 MiB per document and 20 seconds per request including redirects. Inspect unexpected responses manually. |
| `Evidence mismatch` | Match the reviewed ID, action, URLs and grading labels to the exact appearance. Check repeats that inherit a corrected primary record. |
| `Stale batch` | Set the unpublished `batch.json` aside outside `staged/`. Recheck inputs, prepare again and request approval for the new digest. |
| Missing file or checksum mismatch | Inspect the inventory and original bytes using the [validation guide](docs/validation.md). Preserve earlier versions. |
| Interrupted publication | Confirm the process has stopped. Inspect `.work/.publication/journal.json` and the session receipt. Follow [recovery instructions](docs/maintenance.md#6-publish-and-verify) for the matching run. |

For a confirmed interruption with a journal, use `npm run publish -- --run 2027-12-05-01 --recover` with the actual run ID, then `npm run verify`. If files were edited externally, compare them before recovery. Keep the journal and backups intact until recovery succeeds.
