# Working on easyPhoto: start here (any coding agent)

This file is for every coding agent (Claude Code, Codex, Cursor, Antigravity,
others) and for people new to the repo. It points to the documents that
decide how work is done; it doesn't repeat them.

## Read first, in this order

1. **`CLAUDE.md`**: the operating rules. They apply to every agent, not only
   Claude: the frozen index (§1, §1a), what Google sees (§2), no AI slop (§3),
   correct output (§4), branches and releases (§5), the gate every PR passes
   (§6).
2. **`docs/HANDOVER.md`**: where the work stands now. What's live, what's
   in `dev`, what's held and why, the next steps, how a change is made and
   verified, known follow-ups. It is a snapshot: check the live state
   (`gh pr list`, `git log origin/master`, status.search.google.com) before
   acting on it.
3. **`docs/weekly-log.md`**: every release (what shipped, the gate, what was
   verified live), Search Console figures, and the owner's decisions in their
   own words.
4. **`docs/plan-500k-2027.md`**: the growth plan and its stages.

## Rules that trip new agents up

- **Nothing is merged or released without the owner's yes in chat.**
  A plan, a review or an earlier approval doesn't carry over to a new change.
- **Work in your own git worktree**, branched from `origin/dev`. Other agents
  use the main checkout and the other `EasyPhoto-*` folders at the same time;
  leave them alone. No force-push; add a follow-up commit.
- **New user-facing text** goes to the owner for a read-aloud before merge.
  Put the exact strings in the PR.
- **Prove "SEO-visible changes: none"** with `scripts/release/seodiff.py`
  (built HTML of the branch against `master`).
- **Before a page, copy, design or ad change ships**, it gets the
  MakeAdsenseTool review (Claude Code's `make-adsense-tool` agent; its rules
  are in `~/.claude/agents/make-adsense-tool.md` on the owner's Mac). Fix
  every BLOCKER and MAJOR. An agent that can't run it says so in the PR, and
  the owner has it run before merge.
- **Every bug fix ships with a test that fails on the old code.**
- **Plain, short English** in copy and in messages to the owner. No Hinglish.
- **Disk is tight on the owner's Mac.** Don't run `npm ci` in a new worktree:
  link `node_modules` from the main checkout when `package-lock.json` matches
  (`ln -s <main checkout>/node_modules node_modules`).

## Keeping the docs current

When your work changes the state of things, update in the same PR (or a
docs PR right after):

- `docs/HANDOVER.md`: what's live, in `dev`, held; next steps; follow-ups.
- `docs/weekly-log.md`: a row for every production release, and every owner
  decision that overrides a rule.

## Historical docs

Most files in `docs/` record a past round of work (AdSense remediation
rounds, dated release runbooks, rewrites, reviews). Treat them as history,
not instructions. In particular `docs/ANTIGRAVITY-HANDOFF.md` (June 2026) and
`docs/NEXT-RELEASE.md` (October 2026) are out of date: `CLAUDE.md` and
`docs/HANDOVER.md` win wherever they disagree.
