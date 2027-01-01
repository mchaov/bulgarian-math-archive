# How the archive fits together

To find a problem by competition and year, open `compiled/<code>/<year>.json`. To find the source of a numbered question, start with `sources/papers/<code>.json`. Both routes meet at the **appearance**, the record of one problem in one position on a particular paper.

## Which record owns each fact?

| Record | Key | What to read |
| --- | --- | --- |
| [Competition](../catalog/competitions.json) | `id` | Names, aliases, category, tracking status, collections and rounds |
| [Collection](../catalog/collections.json) | `id` | Audience name, kind and school grade when applicable |
| [Edition](../schemas/edition.schema.json) | `competitionId` and `year` | The canonical problems introduced here and all appearances in this competition year |
| [Paper](../schemas/paper.schema.json) | `id` | Date or period, round, variant, eligible collections, sources and ordered positions |
| [Problem](../schemas/problem.schema.json) | `id` | Title, classification, question, response, images, answer and any solution |
| [Appearance](../schemas/appearance.schema.json) | `paperId` and `position` | `problemId`, printed number, grading evidence, citations, optional video solution and alternative presentation |
| [Document](../sources/documents.json) | `id` | SHA-256, local path, public sources, provenance and recorded reuse terms |
| [Illustration](../assets/manifest.json) | `id` | Logical name, physical PNG, checksum, dimensions, description and use |

Treat IDs as stable identifiers. Look up relationships through their fields. A filename or an ID prefix can point to the first recorded appearance even when the question you need belongs to a different edition.

## Read a particular appearance

1. Find the paper in its competition's register. Keep `position` as a string, including any subpart or disambiguator. Use the appearance's `number` to show the printed number.
2. Match `paperId` and `position` in the edition's `appearances`. Look up `problemId` in a global index of `problems` across editions. Exactly one appearance has `primary: true` for that ID.
3. Keep the canonical title and classification. If the appearance contains `presentation`, use that complete presentation for its statement, choices, images, answer and solution. A missing solution in an alternative presentation must stay missing.
4. Read `answerBasis`, `solutionBasis` and citations from the selected appearance. The paper holds shared credits, round, edition and variant. Use the corresponding appearance values where these vary within a paper. Resolve each image's `assetId` through the manifest and each local citation through the document inventory.

For example, the canonical [EK 2007](../compiled/EK/2007.json) problem `EK-2007-REG-2-16` has answer 65 under choice `C`. [BK 2025](../compiled/BK/2025.json) uses the same ID in `BK-2025-MAIN-2`, position `5`. Its wording and choices differ. The correct label there is `B`.

For a complete non-choice question, the exact string `No answer available` in the effective `answer` field marks an unconfirmed answer. Its appearance uses `answerBasis: "best-effort"` and `solutionBasis: "unavailable"`. Exclude this marker from automatic grading. An official key with an unavailable explanation still supplies a usable answer. See the [grading rules](editorial-guidelines.md#record-grading-evidence).

## Video solutions

Set `videoSolution` on each appearance covered by a video. The [Klasirane index](../sources/klasirane-resources.json) provides trusted video associations. Match its competition, edition, round and group to the paper, then copy `video` exactly, including timestamps and playlist parameters. One video can cover multiple questions. No playback or availability check is needed. Omit the field for an uncertain paper match or a missing URL. Keep `video_lookup` in the source index only.

Use the same HTTPS YouTube watch or `youtu.be` URL in the verified findings row and the compiled appearance. The combined export preserves the link. A video supplements the written evidence. It does not change `answerBasis`, `solutionBasis` or required citations. A repeat can have its own link and never inherits one from another appearance.

## Collections and dates

Use `paper.collectionIds` for eligibility. The competition's list describes its overall audience. Collection IDs 1–12 currently identify named school collections. Read `schoolGrade` explicitly. ID 13 identifies the Balkan Mathematical Olympiad, and 14 identifies the International Mathematical Olympiad. Neither represents a school grade. New collections use unused positive IDs.

For example, `BMO-2020-SELECTION-01` appears in the [BMO selection](../compiled/BMO/2020.json) and the [IMO selection](../compiled/IMO/2020.json). Position `1` on each paper has its own citations. Count one distinct problem, two appearances and two memberships. Within a collection, count each problem ID once, regardless of how many papers contain it.

Use the event year for the edition. Preserve `dateLabel` and record a verified `date` or a [period](../schemas/common.schema.json) with a year and either a season or start and end dates. The [BMO register](../sources/papers/BMO.json) records `Пролет 2020` for the selection paper. No specific day is implied.

## Registers and research

A register position marked `published` identifies a primary appearance. A `duplicate` identifies a repeat. Other statuses retain the reason for the gap without a problem ID. An empty positions list means that numbering is unconfirmed.

The [review queue](../research/tracking.json) can cover a registered gap or a paper awaiting registration. Match pending numbers to the register by paper ID and position before counting open work. Keep [expected materials](../research/events.json) separate from verified papers. A watch entry alone does not establish that an edition took place.

## Combined export

Run `npm run export` from the repository root to create `dist/archive.json` on demand. Edit the underlying records and regenerate the export when they change. Use `npm run export -- --check` to reproduce the bytes in memory and compare them with the saved file.

The [export schema](../schemas/export.schema.json) wraps the four catalog objects, `editions` and `registers` arrays, the document and asset inventories, aggregate `counts` and an integrity digest. For example, iterate `editions[].appearances` and look up `documents.documents[]`. The JSON omits nested `$schema` properties. Paths still resolve from the repository root. Images and original documents remain separate files.

To verify `sha256`, parse the JSON, remove only the top-level `sha256` field and compute SHA-256 over the UTF-8 bytes of compact `JSON.stringify` output in the original property order, without indentation or a trailing newline. Compare the lowercase hexadecimal result. The formatted file's byte digest will differ.

See the [worked example](editorial-guidelines.md#worked-example) and [validation checks](validation.md).
