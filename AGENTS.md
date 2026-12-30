# Repository Guidelines

## Scope and Layout

This repository collects Bulgarian math competition problems and their sources. Keep contributions focused on data, evidence, and documentation. The bank is in progress. Wait for a data contribution before creating directories. Do not add placeholder records or application code.

- `raw/` holds unstructured originals such as papers, scans, answer keys, and solutions. Preserve original files unchanged.
- `compiled/` holds reviewed problem and source records in JSON. Keep corrections and transcriptions here.
- `assets/` holds images referenced by the JSON, including diagrams and illustrated choices. Reuse an existing image when possible.

See [README.md](README.md) for example paths. Store local references relative to the repository root with forward slashes and exact filename case. Keep public source URLs separate from local paths.

## Problem Data

Use UTF-8 JSON with two-space indentation, double-quoted keys, and no trailing commas. Preserve Bulgarian Cyrillic, mathematical notation, units, and choice labels. Include the topic and eligible grades so readers can find suitable problems. Provide Bulgarian descriptions for images.

Keep published IDs such as `IS-2018-1-08` stable. Record repeated appearances under the same ID. Preserve each paper's wording, choice order, and correct labels.

## Sources and Attribution

- Record the competition, date or period, round, grade group, variant, printed number, and subpart where available.
- Cite the organizer's URL and page for each question, key, solution, or correction. Preserve author credits. Record reuse terms for documents and images. If redistribution is unclear, provide a citation only.
- Verify the answer against the exact paper and any corrections. Distinguish official answers from independent explanations. Flag gaps for review. Never infer a missing question from a key.

## Validation

There is no build or test suite. Run this Node.js syntax check with each changed JSON file's path.

```sh
node -e "JSON.parse(require('node:fs').readFileSync(process.argv[1], 'utf8'))" path/to/file.json
```

Check for duplicate IDs and paper positions. Open changed citations and compare records with the originals. Verify that every local path resolves and that each image matches the cited problem, choice, or solution.

## Commits and Pull Requests

The history contains only `Initial commit`. Prefer short imperative subjects such as `Correct the source for IS-2018-1-08`. Run `git diff --cached --check` to catch whitespace errors. In pull requests, list affected IDs or batches, cite sources, and report checks and unresolved gaps.
