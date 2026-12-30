# Editorial guidelines

Preserve the Bulgarian mathematical record and the evidence behind it. The root README is in Bulgarian. Write documentation, research summaries, reports and tooling in English. Use English schema keys. Retain the original language and spelling of source titles, author credits, labels and quoted evidence.

## Prepare a question

1. Read the entire paper, including shared instructions, diagrams, variants and later corrections. Record the organizer's date or documented period, printed number, subpart and collection eligibility in the [register](../sources/papers/).
2. Search across years and competitions before assigning an ID. Compare quantities, conditions and figures as well as wording. A reused problem keeps its ID. Add an appearance for that paper and supply its own presentation if any detail differs. A new task with changed mathematical conditions needs a separate ID.
3. Preserve existing Bulgarian wording. For a new Bulgarian paper, transcribe faithfully, including units, symbols, instructions and literal choice labels. When translating an original, preserve the mathematical content, identify the translation in the credit and link the original. Do not silently normalize an apparent error.
4. Choose a primary skill, all substantive methods and a concise Bulgarian topic using the [classification guide](classification.md). Set `isWordProblem` independently from the response format and presence of illustrations.
5. Check every answer against the exact edition and any official amendments. Record a citation with its role and locator for each source used. Leave an incomplete question in research with the blocker and next action. Never recreate a question from a key.

## Worked example

Find `IS-2018-MAIN-1` in the [Иван Салабашев register](../sources/papers/IS.json). The date is 1 December 2018 and collection `1` is Първи клас. Position `"8"` points to `IS-2018-1-08` in the [2018 edition](../compiled/IS/2018.json). Its primary appearance supplies the references. Here is the Bulgarian record as stored.

### Числото на върха

> Във всяка клетка над долния ред запиши сбора на двете числа точно под нея. Кое число ще се появи в сивата клетка?

![Пирамида от шестоъгълници с числата 1, 2, 2 и 3 в основата](../assets/IS/2018/IS-2018-1-08.png)

| А | Б | В | Г |
| --- | --- | --- | --- |
| 14 | 15 | 16 | 17 |

**Official answer.** The grade 1 row and question 8 column give the Cyrillic label **В**. The choice with that label has value **16**. Keep `correctChoice` as `"В"` and `answer` as `"16."`.

**Independent explanation.**

> Отдолу нагоре получаваме първо 1 + 2 = 3, 2 + 2 = 4 и 2 + 3 = 5. На следващия ред записваме 3 + 4 = 7 и 4 + 5 = 9. На върха е 7 + 9 = 16.

Compare [page 2 of the paper](../raw/IS/2018/main/paper-1.pdf#page=2) with the [public original](https://b0118edb-dc92-4f36-a58c-d5dc4340b055.filesusr.com/ugd/5200a4_2c9ee08c06984c6f8c779a74bd825226.pdf#page=2). The printed question uses a diagram to show the addition rule. The archive text expresses the rule in words. Check [page 1 of the answer table](../raw/IS/2018/main/key-1-9.pdf#page=1) against the [organizer's key](https://b0118edb-dc92-4f36-a58c-d5dc4340b055.filesusr.com/ugd/5200a4_b6ed2f2ebefb498d839bcc0ed93c3e4e.pdf#page=1). The key supplies the label alone, so this appearance uses `answerBasis: "official-key"` and `solutionBasis: "best-effort"`.

This is a numerical pyramid. The record uses `type: "patterns"`, `problemTypes: ["B2"]`, `topic: "Числова пирамида"`, `responseType: "choice"` and `isWordProblem: false`. The question image resolves through logical ID `IS-2018-1-08.png` in the [manifest](../assets/manifest.json).

## Record grading evidence

Read the complete Bulgarian wording alongside the original figures and instructions. Use the organizer's latest correction for that exact paper. Otherwise prefer the Bulgarian organizer's version, followed by other matching official sources. Preserve all originals and cite any amendment. If equally authoritative sources still disagree, defer the affected decision and document what would resolve it.

Use one row of this table per appearance.

| Available evidence | `answerBasis` | `solutionBasis` |
| --- | --- | --- |
| Key and official worked solution | `official-key` | `official-solution` |
| Key and independent explanation | `official-key` | `best-effort` |
| Key alone, no reliable explanation | `official-key` | `unavailable` |
| Official solution supplies the answer without a separate key | `official-solution` | `official-solution` |
| Complete question, documented search for grading evidence, independently solved | `best-effort` | `best-effort` |
| Complete non-choice question, documented search, no confirmed answer | `best-effort` | `unavailable` |

Keep official grading even when an independent calculation gives another result. Remove unsupported objections from explanations, notes and briefs. Preserve genuine differences between source versions. Use an official explanation or independently checked reasoning consistent with the key. If neither is reliable, use `unavailable` for the solution and omit its text, steps and figures.

When official grading is missing, record `checkedUrls`, `missingEvidence` and the reason in the review. Cross-check an independent answer separately. If no answer can be confirmed for a complete written, drawing or marking question, set `answer` to exactly `No answer available`. Cite the question and omit grading claims and answer figures. The [ledger](../research/LEDGER.md) lists these published follow-ups separately. Replace the marker once evidence supports an answer.

Keep incomplete statements and ungraded choice questions in the [review queue](../research/tracking.json). If a key has no corresponding option, investigate the exact paper and variant. Never invent a choice or label.

## Preserve response details

- Use `choice` for options in the printed order. Preserve Cyrillic and Latin labels exactly. Supply either `correctChoice` or `acceptedChoices` for multiple accepted labels. Include text, a picture, or both for each option. Recheck labels after a repeat reorders options.
- Use `written` for a written response, `drawing` for construction or drawing, and `marking` when the solver marks a supplied figure. A marking question requires a question image.
- Give images the appropriate role of `question`, `symbols`, `choice`, `answer` or `solution`. Reference a choice picture by its asset ID in `choices[].image` and list it in `images` with role `choice`. Preserve Bulgarian descriptions and dimensions.
- Separate solution paragraphs with a blank line. Where a figure belongs with a particular paragraph, put its asset ID in `solutionSteps[].images` and give the paragraph's one-based `step`. Assign a solution figure to at most one step.
- Use plain Unicode where practical. In JSON, write inline mathematics as `"\\(a+b\\)"` and display mathematics as `"\\[a^2+b^2=c^2\\]"`. Keep each complete formula within one paragraph. Avoid macros, external links and styling instructions inside formulas.

Follow the [maintenance guide](maintenance.md) to submit the evidence and the [validation guide](validation.md) to check it.
