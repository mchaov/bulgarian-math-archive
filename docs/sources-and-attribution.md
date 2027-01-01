# Sources and attribution

A contributor should be able to follow a citation to the exact question, answer, worked solution or correction and check the corresponding archive copy independently. Preserve the public URL even after adding a local document.

## Establish the source

1. Confirm the publisher, competition, edition, round, group and variant from the document or an organizer's accompanying notice. Compare the page with the printed number and subpart. Distinguish an event date from a publication date.
2. Prefer an organizer's original. For a mirror, record the host that supplied the bytes and the evidence identifying the original publisher. Preserve author names, the paper's title, any translation credit and the source of a correction.
3. Record an organizer's index or calendar as supporting evidence when needed. A link to a folder, a filename or an answer letter alone cannot establish the wording of a question.
4. Save only public mathematical materials. Omit participant lists, registration records, credentials, temporary signatures and private links. If a link contains an access key, retain the public referring page and the document's locator there.

The [watch list](../sources/websites.json) identifies pages to inspect. The [scouting record](../sources/scouting.json) explains how a URL was evaluated. Neither replaces a citation on a published appearance.

## Klasirane resource index

The maintainer has approved Klasirane as a source across competitions, including linked mathematical documents and ZIP archives. The [resource index](../sources/klasirane-resources.json) preserves the supplied snapshot dated 2026-12-31. It lists external resources separately from the [inventory of archived files](../sources/documents.json).

Identify a listing by Klasirane’s `code`, `round`, `year_label` and `group`. Preserve suffixes such as `2025a` and `2025n`. The `keys` field may link to an answer key, worked solutions or a booklet. A null field means the snapshot lists no link for that resource. The index alone does not establish a document’s contents, publisher or reuse terms.

## Map documents to files

Use the [document inventory](../sources/documents.json) and its [schema](../schemas/document.schema.json). Compute the lowercase SHA-256 digest of the original bytes. Both `id` and `sha256` use that digest.

- **New bytes.** Preserve them unchanged in `raw/<competition>/<year>/`. Use the documented year range or `undated/` when needed. A revised source at the same URL receives its own record. Retain the previous original while its citations still refer to it.
- **Known bytes.** Reuse the document ID. Record additional names in `originalNames`, source references in `urls` and linking pages in `referrers`. Retain alternate source paths in `aliases`. Resolve a file through `path`. An alias need not exist on disk.
- **Shared material.** Store a shared original once under `raw/shared/` and preserve each associated series, role and edition reference. Keep an HTML document and its relative attachments together. Use `relatedDocuments` to record their relationships.
- **Packages.** Preserve a ZIP archive unchanged. Record the original name, uncompressed size and SHA-256 of each member in `members`. Where a citation addresses a member, retain its exact `member` locator. A package URL can also be the common source of several individually preserved documents.
- **Safe inspection.** Treat HTML, office documents, attachments and packages as untrusted. Keep archived HTML inert. Avoid executing scripts, macros or embedded programs. Check archive paths before extracting anything into the local working area.

Repository paths use forward slashes and exact case. Record `publisher`, `authors` and specific `sourceNotes` when established. Distinguish the institution that issued the problem from a host that carries a copy.

## Cite a document at the point of use

Every [appearance](../schemas/appearance.schema.json) has a `citations` array. Each citation keeps the public `url`, its original `label` with a page or other locator, and one or more `roles`.

| Role | Evidence |
| --- | --- |
| `question` | Statement, instructions, answer options or required figure |
| `key` | Official grading answer for the corresponding question or part |
| `solution` | Organizer's published working |
| `correction` | Official amendment to a key, used together with `key` |

Use exactly one of the following references on each citation.

| Field | When to use it |
| --- | --- |
| `documentId` | One verified local original matches the citation. |
| `documentIds` | Two or more distinct local documents support this citation. Record only verified matches. |
| `match: "web-only"` | The evidence is cited online without a local copy. |
| `match: "unresolved"` | A local match still needs verification. Keep the public locator and the open question. |

Keep a URL's page fragment, meaningful query parameters and original spelling. An index can host many files, and one URL can serve several revisions. Compare the content before connecting an address to a digest.

For example, the [2023 grade 4 correction](https://www.parvamatematicheska.com/otgovori-matem-predizvikat-2023/) in [MP question 19](../compiled/MP/2023.json) has roles `key` and `correction` and the value `web-only`. The amended answer is 1015. The other key references remain available for comparison. In [IMO 1985 question 3](../compiled/IMO/1985.json), a supplementary citation is `unresolved` while a separate citation identifies the archived original.

## Illustrations and reuse terms

Link a diagram to the relevant question, choice, answer or solution through its logical ID in the [asset manifest](../assets/manifest.json). Keep the source of the figure in the appearance's citations. Preserve the original file bytes, dimensions and Bulgarian description. Identical images may have different IDs and share a single physical path. Assets marked `research` can support an unresolved paper even when no published problem currently uses them.

Record published reuse terms in `rights.terms` and link the evidence in `rights.url`. Use `rights.status: "undocumented"` where no terms have been established. A public download, a checksum and inclusion in the archive do not establish permission to reuse a third party's work. The repository's [software license](../LICENSE) is separate from the documented terms for original papers, illustrations and other third-party material. Keep attribution and any restrictions with each source.
