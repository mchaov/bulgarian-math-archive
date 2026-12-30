# Validating a contribution

Run the commands from the archive root with Node.js 22 or later. Install the locked dependencies with `npm ci`. After installation, the checks below run offline.

| Command | Purpose |
| --- | --- |
| `npm run validate` | Check current records, cross-file relationships, source bytes, images and research state. Print archive totals on success. |
| `npm test` | Run the automated tests with Node's test runner. |
| `npm run report -- --check` | Compare the maintained reports with the current records without updating the files. |
| `npm run verify` | Run the tests, archive validation and report freshness check in sequence. |
| `npm run report` | Regenerate reports after an intentional data change. Review the diff before submission. |
| `npm run export` | Build the combined JSON on demand. See the [export digest](data-model.md#combined-export) for an independent integrity check. |

On PowerShell, use `npm.cmd` if local shell settings interfere with the command arguments.

## Review a proposed batch

Follow the [maintenance procedure](maintenance.md) to record findings and prepare the proposed changes. To check a staged directory together with the existing archive, substitute the actual session ID in this example.

```sh
npm run validate -- --overlay .work/2027-12-05-01/staged
npm run publish -- --run 2027-12-05-01 --dry-run
```

Read the changed files, paper positions, outstanding evidence and approval digest. Submit that exact digest for explicit approval. If any proposed data changes, prepare and review a fresh batch. After applying an approved batch, run `npm run verify` and compare the reported totals with the reviewed change.

## Diagnose failures

| Symptom | What to inspect |
| --- | --- |
| Schema error | Read the file and JSON pointer in the error. Check the [Draft 2020-12 schemas](../schemas/), required fields, literal types and relative `$schema` link. |
| Duplicate position or missing appearance | Match the exact `paperId` and string `position` between the register and edition. A published or duplicate position must have exactly one corresponding appearance. |
| Wrong canonical record | Find the unique canonical ID and its one primary appearance across all editions. Keep a repeat in the edition where it appeared. |
| Invalid date, period or collection | Check the event year, the original paper's eligible audience and the competition's documented rounds and collection IDs. |
| Grading evidence mismatch | Check the selected presentation, cited roles, correction and separate answer and solution labels against the [grading table](editorial-guidelines.md#record-grading-evidence). |
| Invalid choice or solution image | Check literal labels, the order in this edition, logical asset IDs, image roles, dimensions and one-based paragraph numbers. Verify each diagram visually. |
| Mismatched original or image | Compare the exact bytes with the inventory and inspect the source before deciding whether the file is damaged or a genuine revision. Never change a recorded checksum just to pass a check. |
| Incorrect queue or receipt | Match the paper to its own pending positions. Confirm the URL, competition and document digest for an archived source. Keep a closed alias separate from open research. |
| Stale report | Confirm the structured data first, regenerate with `npm run report`, inspect the changes and rerun `npm run verify`. |

## Read the totals correctly

- Count canonical IDs once. Count appearances by paper and position. Their difference is the number of repeats.
- Count memberships by distinct pairs of problem and collection IDs. One problem can belong to multiple collections. A repeated appearance in the same collection contributes no extra membership.
- Count unresolved register positions separately from papers with unknown numbering. The review queue overlaps some registered positions. Match by paper and position before combining those lists.
- Count logical illustration IDs separately from physical PNGs. More than one logical image may resolve to the same bytes. Research images need no published appearance.

## Check the evidence by hand

A passing offline check cannot confirm what an organizer printed or whether an external URL still serves the same document. For every changed position, compare the edition, group, instructions, number, diagrams, choice order, key, corrections and solution against the public evidence and preserved originals. Inspect the documents safely as described in [Sources and attribution](sources-and-attribution.md). Record unavailable or conflicting evidence and a concrete next step.

Use the [worked example](editorial-guidelines.md#worked-example) to trace a real record end to end. In a review request, list the changed IDs and paper positions, links and locators, checks run, changes in totals and any remaining gaps.
