# Fresh session brief: EIC priority fixes, PR #163 (2026-11-27)
Work ONLY in /Users/adamaslan/code/.worktrees/eic1/priority-fixes. Do not touch any other repo or worktree.

Goal: PR ready to merge (EIC PR open, checks green, headers verified on the preview, review findings fixed). Do not merge.
Stop when: EIC PR open, checks green, headers verified on the preview, review findings fixed, all in one PR. Do not merge.
Handoff count: 2
Max handoffs: 10

State at handoff:
- Branch fix/priority-ux-fixes-20261127, head ec6fa5f (= origin), 0 unpushed, tree clean (tracked).
- PR #163 OPEN, MERGEABLE, head ec6fa5ff9bfc1f0378111967afd34683f7d60d3b. Not merged.
- Checks: credential-scan pass; Playwright transition smoke (preview) pass; Netlify Header rules + Redirect rules pass; deploy preview ready. CodeRabbit pass. eslint/tsc/vitest jobs SKIP on PRs by design (gated to workflow_dispatch run_local_suites).
- Headers verified on https://deploy-preview-163--everybodyiscool.netlify.app/feed: CSP, nosniff, Referrer-Policy same-origin, Permissions-Policy, HSTS (all present).
- CodeRabbit had no inline findings; its only failed pre-merge check (description) was fixed by rewriting the PR body (render-path section, what changes, proof pack).
- Local (earlier session): unit 937/937 twice; typecheck ok; lint 0 errors / 1 old warning in player-audio.tsx; build ok; e2e unlock, backup, return-after-unlock, routes, session passed. Full e2e suite NOT run.

Still open (do not treat as done):
- Same-instance transition test for the new return-after-unlock redirect is NOT in e2e/transitions.spec.ts. Marked UNVERIFIED in the PR body. Adding it is a code change.
- Full e2e suite not run. Unencrypted-share notice has no test.
- One earlier unit run had 1 unnamed failure (possible flake). Capture the name if seen again.
- Reviewer: no cross-model reviewer yet. Author is claude-sonnet-5-5; reviewer must be a different model.
- Owner confirmation required before merge (unlock/session is sensitive). Do not merge.

Do not repeat:
- <Navigate state={{...}}> inline loops and freezes Lock; the memoized redirectState is required.
- No script-src CSP: SPA shell has inline scripts. Referrer-Policy same-origin is deliberate.
- Items 3, 5, 6 already fixed on main. Item 1 (Home -> "/") is intended.
- Do NOT touch the wiki-guard hook's other repos (nuwrrrld-portal, gcp3-mobile): out of scope.

Limits: never merge. Item 8 (replace vault from backup) not authorized: design and ask first. Do not touch ~/code/eic1 main checkout (foreign dirty files).
Untracked, not mine, do not commit: .claude/fresh-session-brief.md (this file).

Next step: decide whether the stop condition is met on re-check (gh pr checks 163; curl -sI preview /feed). If the only open items are the reviewer and owner confirmation, report that and stop. If the owner asks for the transitions test, add it in a new commit, push once, and re-verify.

Predecessor: Orca structured session orca_session_id:823d2e15-e279-488f-99ed-7d34a6468461 (claude-haiku-5-5, handoff 1 -> 2)
