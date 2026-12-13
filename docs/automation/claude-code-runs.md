# Claude Code runs and skills

Small helpers that use the owner's Claude plan (no API cost). They are for the owner, not for
public users of the app. None of them merges, force-pushes, sends an email or presses Submit.

## Skills (type the name in Claude Code or the desktop app)

| Skill               | What it does                                                                  |
| ------------------- | ----------------------------------------------------------------------------- |
| `/tailor-resume`    | Resume, cover letter and form answers for one job, saved to its Apply kit tab |
| `/triage-new-jobs`  | Today's new jobs with ✓/✕ and one reason; hides only the ✕ you agree to       |
| `/fill-apply-queue` | Claude in Chrome fills each queued job's form and stops before Submit         |

They work in your own signed-in browser with Claude in Chrome. The files are in
`.claude/skills/`.

## Job-source doctor

1. **Every night (GitHub Actions, free on a public repo):** `.github/workflows/source-doctor.yml`
   reads a few jobs from each free source with the app's own readers
   (`apps/api/src/source-doctor/doctor.ts`). A source that fails or finds nothing gets an issue
   **Source broken: <name>** with the label `source-broken`. A source that works again gets its
   issue closed. If every source fails at once (usually the runner's network) the run fails
   instead and GitHub emails you. Run it by hand: Actions › Job-source doctor › Run workflow.
2. **Tuesday and Friday, 05:00 Berlin (Claude Code scheduled run):** uses this prompt:

   > In mohamedfaizel/job-search-dashboard, list open issues with the label `source-broken`.
   > If there are none, stop at once. Otherwise, for each one: read the issue, find why the
   > reader in `apps/api/src` no longer works, fix it with a unit test, run that package's
   > tests and lint, and open one pull request that says "Fixes #<issue>". If only one board
   > closed its page, change the board list in `apps/api/src/source-doctor/doctor.ts`
   > instead. Follow CLAUDE.md. Never merge, never force-push, never close the issue yourself.

## Weekly Dependabot check

Dependabot opens grouped PRs every Monday (`.github/dependabot.yml`).
**Monday, 15:00 Berlin (Claude Code scheduled run):** uses this prompt:

> In mohamedfaizel/job-search-dashboard, list open pull requests by dependabot[bot]. If there
> are none, stop at once. For each: if CI is green, leave one comment "Ready to merge: CI is
> green." (once). If CI is red and the fix is small (a lint rule, a type, a renamed option),
> push the fix to that PR's branch as a new commit and say what you changed. If the fix is big
> (code changes in many files, a breaking API), leave one short comment why and stop. Follow
> CLAUDE.md. Never merge, never force-push, never close a PR.

## Setting the schedules up again

The two runs are Claude Code scheduled tasks on the owner's account. To change the time or the
prompt, edit them at claude.ai/code (Scheduled), with the prompts above.
