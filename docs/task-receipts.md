# Evidence for an archive checkpoint

Follow the [task workflow](../tasks/README.md). Open the generated receipt for the active step. Preserve its `slice` ID, group order, absent links and original video URLs. The following example illustrates one group. Replace the illustrative IDs and observations with actual evidence.

```json
{
  "slice": "S001",
  "groups": [
    {
      "group": "Group A",
      "questions": "reused",
      "questionsId": "DOCUMENT_SHA256",
      "keys": "archived",
      "keysId": "KEY_SHA256",
      "extraction": {
        "questions": [
          {"method": "mixed", "locator": "pp. 1–2", "papers": ["EX-2027-MAIN-1"]}
        ],
        "keys": [
          {"method": "text", "locator": "p. 7, group A", "papers": ["EX-2027-MAIN-1"]}
        ]
      },
      "additional": [],
      "papers": [
        {"paperId": "EX-2027-MAIN-1", "positions": ["1", "2а", "2б"], "figures": ["2б"]}
      ],
      "videoSolution": null,
      "evidence": "Compared all three printed positions and the diagram on page 2 with the compiled appearances.",
      "next": null
    }
  ]
}
```

## Document decisions

| Value for `questions` or `keys` | Required evidence |
| --- | --- |
| `null` | The listing supplies no such link. Keep the corresponding ID null. |
| `archived` | The linked publication records the exact URL and document checksum. Supply the inventory ID and extraction. |
| `reused` | Existing bytes match. Confirm that the inventory retains the URL alias, ID and correct competition. Supply extraction. |
| `inaccessible` or `deferred` | Explain the blocker in `evidence` and specify a concrete `next` action. |
| `excluded` | Explain why. Add `questionsExclusion` or `keysExclusion` with `participant-data`, `non-mathematical` or `out-of-scope`. |

For new documents found during a ledger review, add each linked download to `additional`, for example `{"url":"https://example.org/correction.pdf","parts":[{"method":"text","locator":"p. 1","papers":["EX-2027-MAIN-1"]}]}`. Keep the assigned paper and previously published IDs.

## Extraction and review

- Give each stored standalone file one extraction entry. Choose `text`, `ocr`, `mixed` or `manual`. Include a locator and all paper IDs the file supports. Use the [extraction tools](../tools/extraction/) for member and byte checks. Never execute embedded programs.
- For ZIPs record every inventory member exactly once using its exact `member` name. For supporting files use `attachment` with `reason` and empty `papers`. For unreadable content use `blocked` with a reason, empty paper list and follow-up.
- Compare each original with every printed position and subpart. List required drawings in `figures`. Use `positions: null`, an empty figure list and a follow-up when numbering is unknown. A key alone cannot establish the questions. Explain any year discrepancy in the paper's `editionEvidence`.
- Check each appearance, including repeats, against the [editorial rules](editorial-guidelines.md). Preserve the supplied video URL on covered appearances, including timestamps and playlists. Ignore search links. Keep unresolved positions in research with reasons and next actions.

A contributor must inspect the originals. A comparison cannot detect a page missing from both the register and the transcription.
