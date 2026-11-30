# Handoff brief: eic connect link as /?connect=<payload>

Work ONLY in /Users/adamaslan/code/eic1-connect-query. Do not touch any other repo or worktree.

Goal: push `feat/connect-link-query` and open its PR against `main` in adamaslan/eic1.
Stop when: the PR is open (URL reported) with the cross-model roles recorded in the body. Do NOT merge; the author (Claude Sonnet 5.5) must not merge its own PR.
Handoff count: 1
Max handoffs: 3

## State
- Branch `feat/connect-link-query`, head `356790b`, 1 commit ahead of origin/main (`257bb3e`), NOT pushed. No PR exists yet (unverified: `gh` timed out on api.github.com earlier, so retry `gh pr list --head feat/connect-link-query --state all`).
- Tree clean. node_modules is a real `npm ci` install (an earlier symlink to another checkout broke `@veil/*` resolution; do not symlink).
- Verified locally: `npx vitest run` = 86 files / 882 tests pass; eslint clean on touched files. NOT run: Playwright e2e (`npm run test:e2e`), no typecheck script exists.

## What changed
Texted connect links now build as `https://everybodyiscool.com/?connect=<payload>` (was `/#connect=`). `buildConnectLink` uses new `CONNECT_QUERY_PREFIX`. The shell inline script in `apps/web/app/root.tsx` rewrites `?connect=` into the legacy `#connect=` fragment via `history.replaceState` before capture, so every downstream reader is unchanged and old `#connect=` links still work. `connectQueryToHash` in chat-link.ts is the tested twin of that inline script. e2e specs updated to `?connect=`. Chat and post links stay in the fragment.

## Decisions and why
- User chose `/?connect=<payload>` (over `/connect?<payload>`), and chose to edit eic1-relay-activate; I rebuilt it in a fresh worktree off origin/main because origin/main's chat-link.ts had diverged (it now adds a signed `relayInvite` to the connect card; kept and moved to the query form).
- Privacy trade-off to state in the PR: a query reaches the host and link-preview fetchers; the fragment did not. Connect card holds handle, pubkey, optional feed URL, and now the `relayInvite` (relay validates membership/quota). Not yet assessed whether exposing the invite matters; flag it for the reviewer.

## Standing limits
- Stage by explicit path; never `git add -A`. Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; PR body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- PR body must record author (Claude Sonnet 5.5, claude-sonnet-5-5), reviewer (none yet, needs a different model), merger (none), final head SHA.
- eic1 has no docs/wiki-* folder check done yet: run `find . -maxdepth 2 -iname 'wiki-*' -type d`; if one exists, ingest per its SCHEMA.md, else do nothing.
- Keep PR count <= 3 open per repo; check `gh pr list` first.
- No secrets in the PR body.

## Not mine, do not sweep up
- Sibling checkout `~/code/eic1-relay-activate` (branch `chore/eic-relay-verify-jwt`) still holds the same edits uncommitted; leave it alone.

## Next step
`git push -u origin feat/connect-link-query`, then `gh pr create` with a real title (<70 chars) and a body summarizing the above. If GitHub is still unreachable, report that and stop; do not loop.

Predecessor: orca-session 6d07b855-16a7-4d85-a5da-7c74189b2653 (structured chat, stays open)
