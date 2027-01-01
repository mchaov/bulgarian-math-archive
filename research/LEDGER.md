# Contribution ledger

One answer key can help verify an entire paper. Start with an example below or [choose a competition](COVERAGE.md) you know. You can [share a lead](#share-a-lead) without installing any tools.

## Where you can help

Have a paper or a scan? [Find its missing questions and figures](MISSING.md) and share the source directly from the tracker.

**607 papers** need more evidence. The gaps affect **3,639 numbered questions or subparts**. Some papers still lack a confirmed list of questions.

| What you can help with | Papers | Questions or subparts | Competition brief and example paper ID |
| --- | ---: | ---: | --- |
| Find the original wording, choices or diagrams | 183 | 2,474 | [Европейско кенгуру](competitions/EK.md) · `EK-2007-REG-9-10` |
| Confirm the event date or period from an organizer’s notice | 289 | 1,000 | [Международна олимпиада по математика](competitions/IMO.md) · `IMO-1994-SELECTION` |
| Find an official answer key for the exact paper | 10 | 90 | [Коледно](competitions/KMS.md) · `KMS-2021-MAIN-7-FEB` |
| Supply a clearer copy or an official correction | 44 | 75 | [Математика без граници](competitions/MBG.md) · `MBG-2020-FINAL-8` |
| Find a complete paper to confirm its question numbers | 85 | Unknown | [Математика без граници](competitions/MBG.md) · `MBG-2017-AUTUMN-1` |

A paper can appear in several rows. Each question or subpart counts once per paper, even if both the register and the review queue list it. The totals exclude closed investigations and make no estimate for unknown numbering.

## Published questions awaiting answers

Help verify the answers below. The totals above exclude these published positions (1).

| Paper | Position | Printed number | Problem ID |
| --- | --- | --- | --- |
| SMT-2012-MAIN-6 | 13 | 13 | SMT-2012-MAIN-6-13 |

## Where open work lives

- **Missing or unclear questions.** Look up the paper ID in the [paper registers](../sources/papers/) or the `queue` in [tracking.json](tracking.json). The `reason` and `next` fields explain the gap and what would resolve it. Browse [pending numbers](OUTSTANDING.md#pending-paper-numbers) by competition.
- **Upcoming work.** The [event calendar](events.json) tracks 18 announcements and 13 other follow-ups. Check the [next review dates](COVERAGE.md) and share a new paper, key or correction from the organizer.
- **Source leads.** The [tracking file](tracking.json) holds 7,045 leads under `unreviewed`. Check [past decisions](../sources/scouting.json) before suggesting a link. The follow-up report lists [18 pages to inspect](OUTSTANDING.md#sources-to-inspect) and [223 queued documents](OUTSTANDING.md#queued-documents).
- **Published problems.** The [evidence summary](OVERVIEW.md#grading-evidence) shows where an official answer or explanation would help. The [external citations](OUTSTANDING.md#external-citations) list covers 63 URLs without a confirmed local copy.

## Share a lead

[Open an issue](https://github.com/mchaov/bulgarian-math-archive/issues/new) with the paper ID or competition, year, round, grade and variant. Include the question number, a public link, page number and what the evidence confirms. Leave out personal data and private links.

For changes to the archive, follow the [contribution guide](../CONTRIBUTING.md). The ledger is generated from the records above. Run `npm run report` after review and `npm run verify` to check it.
