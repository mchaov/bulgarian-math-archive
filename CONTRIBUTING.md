# Contribute to the Bulgarian Mathematical Archive

Contributions can be as small as a source link or a correction to one answer. A complete submission lets someone else identify the paper, find the evidence and reproduce the decision.

## Give us a lead

1. Find a paper in the [missing statements and figures tracker](research/MISSING.md) or choose another need from the [contribution ledger](research/LEDGER.md). Check the [coverage table](research/COVERAGE.md), [detailed follow-up list](research/OUTSTANDING.md) and [competition briefs](research/competitions/) for existing evidence.
2. Select **Share source** in the tracker to open an issue with the paper ID in the title, or [open an issue](https://github.com/mchaov/bulgarian-math-archive/issues/new) for another lead. Give the competition, year, round, collection, variant, printed number or subpart and problem ID if known.
3. Link the organizer's document and page. For a correction, include the old value, proposed value, matching key and any official amendment. Explain what you verified and what remains uncertain.

Do not attach participant lists, private links or credentials. No tools are needed to suggest a lead.

## Follow one real record

Open the [2018 Иван Салабашев edition](compiled/IS/2018.json) and search for `IS-2018-1-08` (“Числото на върха”). Its primary appearance points to position 8 on paper `IS-2018-MAIN-1` in the [register](sources/papers/IS.json), held on 1 December 2018. Find each citation's `documentId` in the [document inventory](sources/documents.json). Check page 2 of the question paper and page 1 of the variant В key. Compare the [diagram](assets/IS/2018/IS-2018-1-08.png) with the original.

The alternatives are А 14, Б 15, В 16 and Г 17. The official answer is В. The written calculation is independent. Retain `official-key` for the answer and `best-effort` for the explanation. The topic is a number pyramid, classified as B2. See the [complete worked example with both originals](docs/editorial-guidelines.md#worked-example) before making a change.

## Set up the tools

Install Node.js 22 or later. Run the following in the root of your local copy.

```sh
npm ci
npm run verify
```

These checks work offline once dependencies are installed. For commands with arguments in Windows PowerShell, use `npm.cmd` to preserve the separator, for example `npm.cmd run check -- --series IS --year 2027 --round MAIN`. The [maintenance guide](docs/maintenance.md) includes the complete procedure, field names, sample findings, recovery steps and batch format.

## Pick up a task

For work that spans several sessions, follow the [task guide](tasks/README.md). Run `npm run tasks -- list`, then `npm run tasks -- status PLAN`. Check with other contributors before starting the next task. Local checkpoints stay on your machine.

Commit the scoped work first. Record evidence for every acceptance criterion, including a reason for leaving files unchanged. After verification, commit the generated board and history entry together. Use a follow-up plan for remaining work. Keep earlier outcomes intact.

## Discover and archive material

**For people** — Start with the [monitored pages](sources/websites.json). Compare the organizer's index with [current decisions](sources/scouting.json) and the [research queue](research/tracking.json). Read the actual document, confirm its printed edition and check for corrections. A calendar can confirm a date while the paper is still missing. A web search snippet alone is insufficient.

**For agents** — Read [AGENTS.md](AGENTS.md) and invoke the [discovery skill](.agents/skills/scan-contest-sources/SKILL.md), for example:

```text
$scan-contest-sources Check Иван Салабашев 2018 for revised answer keys.
$scan-contest-sources Find missing original papers for Стоян Попратилов. Report only.
```

The skill can update only the monitored pages and scouting decisions. It stops before downloading files, publishing or making Git changes. A new host requires explicit approval for that competition. Keep unapproved domains out of the watch list. Both people and agents should record the original public URL, referrer, first observation, inspection date, evidence, decision and next action. Use one decision per competition and URL. Read the [decision definitions](.agents/skills/scan-contest-sources/SKILL.md#record-the-handoff).

Run a separate source check and preserve only explicitly selected public mathematical documents. Use the actual ID printed by the check in place of the sample session below. The download URL is illustrative.

```sh
npm run check -- --series IS --year 2027 --round MAIN
npm run check -- --run 2027-12-05-01
npm run archive -- --run 2027-12-05-01 --series IS --url "https://example.org/paper.pdf"
```

Resume only when a page needs a retry. The tool uses a single ignored `.work/<run>/` directory. Record public originals unchanged, their SHA-256, attribution, aliases, external source and known reuse terms. Preserve all supporting files for archived HTML. Never run embedded scripts or macros. See [sources and attribution](docs/sources-and-attribution.md) for shared originals, web-only citations and revisions.

## Prepare a contribution

- **New competitions and collections.** Obtain approval for the competition and its hosts. Choose a unique uppercase code, add it to the [competition catalog](catalog/competitions.json) and watch list, define its rounds, write an English research brief and add a real paper register. Create a new [collection](catalog/collections.json) only for a distinct audience. Assign an unused positive ID and a Bulgarian name. Set `schoolGrade` only for school collections. An ID alone never implies a grade.
- **Paper evidence.** Record the event date or documented period, printed title, group, variant, numbers, subparts and links in the register. Use a reason and a next step when evidence is incomplete. Keep an unnumbered paper unnumbered. Never infer questions from keys.
- **Problems and appearances.** Search across competitions first. Add one canonical record to the competition/year file for a new ID. Add an appearance for each paper. Reuse an existing ID when the mathematics repeats. Include a complete alternative presentation for changed wording, options, images or solutions. Follow the [data model](docs/data-model.md), [schemas](schemas/) and [classification guide](docs/classification.md).
- **Text and illustrations.** Preserve original mathematics, diagrams, option labels, units and instructions. Write the problem and explanation in Bulgarian, credit a translation, preserve original evidence and use explicit math delimiters. Record each image's role, dimensions and Bulgarian description. Match its logical ID to the [asset manifest](assets/manifest.json) and reuse existing bytes where possible.
- **Grading.** Follow the latest organizer correction for the exact paper. Keep the answer and explanation labels independent. If the official key gives only a letter, mark an independent explanation as best effort, or leave it unavailable. A best-effort answer needs a complete question, a documented search for an official answer and the URLs checked. See the [grading table](docs/editorial-guidelines.md#record-grading-evidence).

## Review and publish locally

Complete `findings.json` in the session. Include every number on each reviewed paper, even if a position is unresolved. Copy only the proposed replacement files into `.work/<run>/staged/`, mirroring their final repository paths. Keep originals and images immutable. Preserve the existing records in each changed JSON file. Work on one batch at a time.

```sh
npm run review -- --run 2027-12-05-01
npm run review -- --run 2027-12-05-01 --prepare
npm run publish -- --run 2027-12-05-01 --dry-run
```

The `--prepare` step generates `.work/<run>/staged/summary.md` and the staged research reports. Check that the changes in problem counts, grading evidence and unresolved positions match your proposal.

Show the maintainer the exact proposed changes, affected IDs, sources and locators, outstanding questions, validation results and digest. **Wait for explicit approval of that digest.** A change to the files, evidence or archive requires another review. The following command applies the reviewed batch locally. Replace the quoted value with the approved digest.

```sh
npm run publish -- --run 2027-12-05-01 --approval "APPROVED_SHA256"
npm run verify
```

Use the [recovery procedure](docs/maintenance.md#6-publish-and-verify) if a publication is interrupted. Publishing a batch does not perform Git operations. Keep current decisions, evidence and unresolved work. Leave temporary downloads, session logs and publication artifacts outside contributions.

## Check the result and request review

| Command | Use |
| --- | --- |
| `npm run report` | Regenerate the [archive summary](summary.md) and research reports |
| `npm run validate` | Check schemas, record relationships, mathematics, sources, checksums and illustrations |
| `npm test` | Exercise offline scenarios, including review and recovery |
| `npm run verify` | Run the tests and validation, then check report freshness |
| `npm run export` | Build the combined native JSON in `dist/archive.json` |
| `npm run export -- --check` | Compare an existing export against a fresh build in memory |

After changing archive records, run `npm run report` and inspect the totals. Correct the underlying records if needed and regenerate the reports. Never edit counts by hand. Run `npm run verify` and include any changes to `summary.md` and the research reports in the same contribution.

Check edited citations against the actual originals by hand. Follow the [validation guide](docs/validation.md). In a pull request, list the IDs, evidence, decisions, checks run, changed totals and remaining concerns. Keep the root README in Bulgarian, documentation and tooling in English and source evidence in its original language.
