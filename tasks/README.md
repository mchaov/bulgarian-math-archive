# Plan, verify and hand off repository work

Use a plan when a contribution spans several sessions or contributors. Each task has a scope, ordered checkpoints, expected outputs and acceptance criteria. One contributor works on one task per plan at a time. Coordinate ownership before starting. The lock protects only the current checkout.

- **Git** carries `tasks/<plan>/plan.json`, a generated `README.md` board and one immutable `history/T001.json` outcome per recorded task.
- **Your checkout** keeps `.work/tasks/<plan>/state.json`, briefs, checkpoint receipts, evidence, reconciliation reports and `progress.md`. Leave these ignored.
- **You** run source, publication and Git commands separately. A task never authorizes a host, a publication, a commit or a push. Follow [maintenance](../docs/maintenance.md) and [contributor instructions](../AGENTS.md).

Use Node.js 22+, Git with full history and `npm ci`. Run commands at the repository root. In Windows PowerShell use `npm.cmd` for commands with flags.

## Pick up work

```sh
npm run tasks -- list
npm run tasks -- status maintenance-2027
npm run tasks -- next maintenance-2027
npm run tasks -- show maintenance-2027 T001 S001
```

Substitute a listed plan ID. Omit the step from `show` for the whole task and its outcome. Start with `begin` on a clean checkout. For an active task on this machine, use [recovery](#recover-or-hand-off).

## Create a plan

Choose one starting point. Each command creates a new draft and board. Review drafts and commit each chosen plan before execution.

```sh
npm run tasks -- create maintenance-2027 --from manual
npm run tasks -- create archive-review --from ledger
npm run tasks -- create source-intake --from indexed
```

| Starting point | What it covers |
| --- | --- |
| Manual | Edit the [general example](templates/general.json) copied into `plan.json`. For specific papers, use `--template ingestion` or `--template research` with the manual generator. Replace all illustrative series, links and paths. |
| Ledger | Merges active registers and research by paper and printed position. Groups by first blocker, competition, edition and round. Dates precede keys, missing papers, ambiguous and unnumbered papers. Each paper keeps its other blockers, known positions, previous IDs and public leads. Published questions awaiting answers are a separate section of the [ledger](../research/LEDGER.md). |
| Indexed | Reads the approved [Klasirane snapshot](../sources/klasirane-resources.json) offline. Each provider category becomes one task. Steps reference the original listing and split mixed archive rounds by group. Uncertain mappings stay open. |

Use lowercase plan IDs such as `review-2027`. In the draft set a meaningful title and objective. Copy task objects for additional work. Number tasks `T001`, `T002` and steps within each task `S001`, `S002`. Keep source assignments, selectors and input checksums intact. Use exact repository-relative files or directory prefixes ending in `/` for `scope`. Manual plans can pin read-only inputs with `{"path":"docs/data-model.md","sha256":"…"}`.

Set `onPartial` and `onDeferred` independently to `stop` (default) or `continue`. Continuing makes the next task eligible after the tracking commit. Technical failures always stop advancement. Checks are fixed. Plan text cannot run commands.

```sh
npm run tasks -- refresh maintenance-2027
npm run tasks -- validate maintenance-2027
```

Review and commit the draft and board together. Starting freezes the plan. Use a new plan for later scope changes.

## Work through a task

The default manual example reviews the setup guide. The first start on a machine runs `npm run verify`. Read the generated brief and fill the file printed as `fill`.

```sh
npm run tasks -- begin maintenance-2027 T001
```

For example, the first receipt in `.work/tasks/maintenance-2027/checkpoints/T001/S001.json` could read

```json
{
  "step": "S001",
  "evidence": "Compared the engine requirement and verify script with the setup section in developer.md."
}
```

Complete the work for the step. Review and commit any output files within scope. Use a linear series of local work commits. Checkpointing requires a clean working tree. Each checkpoint records the commit, receipt digest and linked publications. It prepares the next editable file.

```sh
npm run tasks -- checkpoint maintenance-2027 T001 S001
```

Perform the second step, record its evidence and commit any corrections before running

```sh
npm run tasks -- checkpoint maintenance-2027 T001 S002
```

### Archive evidence

For each archive step, inspect the source groups with `show`. Follow the [archive workflow](../developer.md#maintain-the-archive). Link each scoped review session in publication order, using the actual session ID from `npm run check`.

```sh
npm run tasks -- link source-intake T001 2027-01-03-01
```

Complete the generated receipt in source order. See [an example and field descriptions](../docs/task-receipts.md). A stored document needs extraction evidence. Reconcile papers against originals, registers, research and compiled appearances. Keep exact supplied video URLs and never download videos. Each incomplete group needs a concrete next action.

Before a checkpoint, finish linked sessions, review the dry run, obtain the required approval, publish and commit verified work. A reviewed session with no pending work, downloads, verified rows or staged changes may close without publication. Archive changes must match the linked batches, including committed bytes.

## Record the outcome

After the last checkpoint, fill `.work/tasks/<plan>/evidence/T001.json`. Supply a short public summary and specific evidence for **each** prefilled criterion, in order. Cite stable paths, paper IDs and test results. Keep private details and local paths out of portable fields.

| Status | Committed changes | Remaining work |
| --- | --- | --- |
| `completed` | Yes | None |
| `unchanged` | None | Explain why existing outputs meet every criterion |
| `partial` | Yes | List each outstanding step |
| `deferred` | None | List each blocked step |

For closed work use `"remaining": []`. For open work include entries such as `{"step":"S002","reason":"Only a key was available.","next":"Request the original question sheet for group A."}`.

```sh
npm run tasks -- finish maintenance-2027 T001
```

Finish checks every work commit against scope, runs `git diff --check` and `npm run verify`, then records the verified outcome and generates a handoff. Inspect the summary, paths, commits, checks, remaining work and next task. **Commit the two listed tracking files together in a separate commit.** Keep the referenced commits in history. Squashing or rebasing them breaks reconciliation.

## Recover or hand off

- **Interruption on this machine** — Read `status`, inspect Git and check linked publication receipts. Complete or [recover an interrupted publication](../docs/maintenance.md#6-publish-and-verify) first. Never reapply an installed batch. Commit any verified outputs. Run `resume PLAN TASK` to recheck the work and continue at the first unrecorded checkpoint.
- **Technical blocker** — Use `hold PLAN TASK "reason"`. Fix the cause, then resume. A surviving `lock` file contains a PID and time. Confirm the writer has stopped, inspect the state and remove only that stale lock. Use `refresh PLAN` to regenerate the board and local progress after an interrupted write. Restore altered evidence from a trusted copy.
- **Policy pause** — After committing the outcome, use `resume PLAN NEXT-TASK` to acknowledge the pause, then `begin PLAN NEXT-TASK`.
- **Another checkout** — Transfer the work and tracking commits together between tasks. If a task was interrupted before its outcome reached Git, begin it again at the current committed outputs. Inspect existing work as baseline, reconstruct the receipts and recheck all steps. Previous local progress is never inferred.

## Reconcile and follow up

```sh
npm run tasks -- reconcile maintenance-2027
npm run tasks -- follow-up maintenance-2027 remaining-2027
```

Reconcile after the final tracking commit or between tasks. The command checks Git history, retained receipts and live data, then writes `.work/tasks/<plan>/reconciliation/plan.json`. Compare historical and current counts. Shared documents, images, problems and videos count once by identity. Printed positions count once per paper. Lost or changed evidence returns a nonzero exit code for review. Resolved gaps remain visible alongside the original decisions.

Use `follow-up` only for recorded partial or deferred work. It copies affected archive steps or the full general task into a new draft linked to the parent history. Review current evidence and the parent's next actions before starting. Earlier outcomes stay intact.
