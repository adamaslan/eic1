# EIC global todo

Written by Claude Opus 5.6 (claude-opus-5-6), 2027-01-02. Checked against `main` at `3834e24`, which is also the last production build recorded (#195).

This is the one list for Everybody Is Cool. It replaces the open items scattered across older docs, PR comments and session notes. Edit this file; the copy in homebase is a snapshot.

**The main gap:** most of the app works, but two brand-new people can't find each other in Discover or message each other on the live site. Sections 1 and 2 fix that.

**Labels:** 🖱 = dashboard, device or owner decision, with no command. ⛔ = touches sign-in, keys, database rules or vault records, so a different model must approve it before merge.

## Where things stand

| Area | State | Evidence |
|---|---|---|
| Posts, journal, calendar, chores, playlists, drawing, listings, backup file | Work on the live site | Walkthrough, Jan 1 |
| Joining Discover | **Off**: the live build has no Turnstile site key | Checked Jan 2 |
| Chat between two new people | **Not delivered**: relay enrollment returns 403 | Walkthrough, Jan 1 |
| Chat between relay members | Passes locally and in CI; not proven on the live site | #190, #194 |
| Google sign-in | Reaches Google's page; **nobody has recorded a completed sign-in** | #195 |
| Username and password login | Merged and tested on the hosted project, form hidden | #195 |
| Short share links, hosted backup | Off on purpose | Checked Jan 2 |

---

## 1. Owner actions that unblock everything else

- [ ] **1a. 🖱 Dashboard: turn on joining Discover.** The hosted SQL limit fix is already applied (Dec 30, #190), so only the keys are missing.
  1. Create a widget for `everybodyiscool.com`: https://dash.cloudflare.com/?to=/:account/turnstile
  2. Add its secret key as `TURNSTILE_SECRET_KEY`: https://supabase.com/dashboard/project/_/functions/secrets
  3. Add its site key as `VITE_EIC_TURNSTILE_SITE_KEY` for Production, then redeploy: https://app.netlify.com/projects/everybodyiscool/configuration/env

  Verify:

  ```bash
  B=https://everybodyiscool.com
  M=$(curl -s $B/ | grep -oE '/assets/manifest-[A-Za-z0-9_-]+\.js' | head -1)
  D=$(curl -s $B$M | grep -oE '/assets/discover-[A-Za-z0-9_-]+\.js' | head -1)
  [ -n "$D" ] || echo "COULD NOT FIND THE DISCOVER FILE"
  [ -n "$D" ] && { curl -s $B$D | grep -q 'is not set up in this build' && echo "STILL OFF" || echo "JOIN IS ON"; }
  ```

  Expect `JOIN IS ON`. On Jan 2 it printed `STILL OFF`. Then open Discover and confirm it loads: it currently shows "Couldn't load Discover" to non-members, and membership is the likely cause, not a proven one.

- [ ] **1b. 🖱 Phone: complete one real Google sign-in** at https://everybodyiscool.com/me and choose a username. The hosted project had 0 users on Jan 1.

- [ ] **1c. 🖱 Owner decision: show username and password login?** There is no password reset. If yes, do steps 3 and 4 of [password-login-setup.md](docs/password-login-setup.md). Steps 1 and 2 are already done.

- [ ] **1d. 🖱 Owner decision: may the relay delete replaced message snapshots after 7 days?** Recommended: yes. Nothing removes them today, so sending stops at a cap: about 100 sends with one friend at the default of 200 rows. Messages stay on the device. Read the live cap (read-only) at https://supabase.com/dashboard/project/_/sql/new

  ```sql
  select enabled, feed_max_rows, max_members, cardinality(public_keys) as approved_keys from eic_relay.config;
  ```

- [ ] **1e. 🖱 Owner decision: can a hidden profile be found by exact username?** Recommended: yes. Needed before the new Discover (section 4).

## 2. Prove it with real people

- [ ] **2a. 🖱 Two people, two devices: friends.** Both sign in, add each other by username, reload, then one signs in on another device. Pass: same username and friend list everywhere. Needs 1b.
- [ ] **2b. 🖱 Two people, two devices: chat.** Both join Discover, one requests, the other accepts, each sends a message. Then one goes offline, sends, and reconnects. Pass: every message shows "✓✓ Delivered" without pressing "Check for messages", with no duplicates. Needs 1a.
- [ ] **2c. 🖱 iPhone Safari:** repeat 2b, then try the share sheet and leaving a page during a save (#188).

Before a live test, confirm the same flow passes locally:

```bash
git -C ~/code/eic1 fetch -q origin main && git -C ~/code/eic1 worktree add --detach ~/code/eic1-relay-check origin/main && cd ~/code/eic1-relay-check && npm ci && npm run test:e2e:relay
```

Expect 0 failures. Then clean up:

```bash
git -C ~/code/eic1 worktree remove ~/code/eic1-relay-check
```

## 3. Fix next

Keep at most 3 PRs open. 3a to 3c are finished branches that were never opened as PRs. Each merges into `main` without conflicts (checked Jan 2), but their tests have not been rerun on today's `main`. A model other than the author reviews and merges each.

- [ ] **3a. ⛔ Two saves at once can create two identities.** Friends can then receive a chat address nobody publishes to. Still present in `packages/features/src/sharing.ts`. Vaults already affected need a separate repair.

  ```bash
  gh pr create -R adamaslan/eic1 --head fix/chat-auto-receive --base main --fill
  ```

- [ ] **3b. Sending and the background relay loop can overlap.** The branch queues them.

  ```bash
  gh pr create -R adamaslan/eic1 --head fix/eic-chat-live-send --base main --fill
  ```

- [ ] **3c. Moving a graph pin while a filter is on forgets the hidden pins.** `savePinsMerged` exists but nothing calls it. Check the fix in a browser.

  ```bash
  gh pr create -R adamaslan/eic1 --head fix/journal-spec-and-graph-pins --base main --fill
  ```

The rest need building. Start with the first as written; for another, change `NAME`:

```bash
NAME=share-link-handle
git -C ~/code/eic1 fetch -q origin main && git -C ~/code/eic1 worktree add ~/code/eic1-$NAME -b fix/$NAME origin/main && cd ~/code/eic1-$NAME && npm ci && npm test
```

- [ ] **3d. `share-link-handle`:** someone new who opens a shared post is told to choose a handle, but the prompt covers the form. Let them choose it in the prompt.
- [ ] **3e. `chat-membership-message`:** when a message can't be relayed because neither person is a member, say so and say what to do. Also stop the fixed "Saved · Sent · Delivered" legend looking like a status.
- [ ] **3f. ⛔ `backup-overwrite`:** uploading a hosted backup from an out-of-date device replaces newer notes, and both devices report success. Refuse unless the person confirms. Hosted backup is off, so nobody is affected yet; **fix before turning it on**.
- [ ] **3g. ⛔ `relay-retention`:** build the cleanup from 1d, with a test that sends 500 messages without a refusal. Needs 1d.
- [ ] **3h. `old-address`:** `everybodyiscool.netlify.app` serves the whole app, but the relay refuses it and its vaults are separate. Show a banner explaining how to move a backup. **Don't redirect first**, because that would cut people off from their vault.
- [ ] **3i. `canonical-domain`:** the daily production check, `verify:prod` and the link-preview image still use the old address. Change `.github/workflows/prod-verify.yml`, `package.json` and `apps/web/app/root.tsx`.
- [ ] **3j. ⛔ `friend-block`:** add block and unblock for account friends. The database supports it; no screen uses it.
- [ ] **3k. ⛔ `friend-reconnect`:** if a friend removed you, asking again doesn't restore you on their side.
- [ ] **3l. ⛔ `restored-feed`:** a device restored from an old backup may send updates that friends reject. Found by reading code; reproduce it first.
- [ ] **3m. `stale-tabs`:** chat catch-up and "Check for messages" don't refresh the inbox or badge in other tabs, and an open thread reloads twice after a receive.

### Tests and upkeep

- [ ] **3n. `runtime-watch-control`:** the browser-error test installs its own blocks, so it passes even if the shared watcher stops working (review of #182).
- [ ] **3o. `chat-tab-tests`:** add tests for switching chats mid-send and for a hidden tab marking messages read. #194 fixed both without tests.
- [ ] **3p. `supabase-start`:** confirm whether plain `supabase start` still fails because the relay's `index.ts` is generated, not committed. CI works around it.
- [ ] **3q. `stale-docs`:** correct the "not applied" headers in `hosted-relay-v4-self-enroll-limit.sql` and `20261224000000_social_backend.sql`, mark steps 1 and 2 done in `password-login-setup.md`, and retire `DISCOVER-MESSAGING-TODO.md` in favor of this file. Don't edit SQL statements in an applied migration.
- [ ] **3r. Small polish:** the header says "Sign in" while the panel says "Log in"; unknown pages show "not found" but return status 200; word graphs are faint on the teal theme.
- [ ] **3s. Close finished issues.** Comments on these say they shipped. Read each one's last comment first:

  ```bash
  for n in 11 13 14 15 21 35; do gh issue view $n -R adamaslan/eic1 --json number,title,comments -q '"#\(.number) \(.title)\n  \(.comments[-1].body[0:300])\n"'; done
  ```

  Then close them:

  ```bash
  for n in 11 13 14 15 21 35; do gh issue close $n -R adamaslan/eic1 --comment "Shipped; see the verification comment above."; done
  ```

  Check #12, #16, #17 and #18 separately. #12 was called fixed once and then seen again on the live site.

## 4. Build next: accounts, Discover and chat on Supabase

The plan is homebase #248. Setup, Google sign-in, usernames and account friends have shipped. Don't start a step until two real people have used the one before it.

- [ ] **4a. ⛔ One identity on every device.** The signing key is uploaded once and never read back, so a second device can't act as the same person in chat. Nothing checks the uploaded proof either.
- [ ] **4b. ⛔ One friend list.** Account friends can't be messaged; link friends can, but don't follow you between devices. Needs 4a.
- [ ] **4c. ⛔ Discover for account users, first slice:** hidden by default, opt in, request by username, accept or decline, block both ways, behind its own flag. Scope and 11 checks are in homebase #263, which needs updating: it says the existing Discover isn't a live service, and #189, #190 and #194 changed that. Needs 1e and 2a.
- [ ] **4d. ⛔ Chat through accounts:** arrives in seconds, catches up after being offline, and agrees across devices. Needs 4a and 4b.
- [ ] **4e. ⛔ Your vault on a new device,** then ongoing sync that keeps both versions of a conflict. Needs 4a.
- [ ] **4f. ⛔ Delete my account, and report a person.** Neither exists. Have both before promoting Discover.
- [ ] **4g. Retire the old relay,** after checking nobody has undelivered messages. Ask before deleting hosted data.

## 5. Features

Each line is a candidate, not a promise. Start each in its own worktree with the block in section 3. Basics people expect come first.

- [ ] **Posts:** edit and delete your own, comments, albums
- [ ] **Calendar:** edit events, end times, repeats, `.ics` import and export
- [ ] **Market:** message the seller, mark as on hold or sold, more categories, price range
- [ ] **Chat:** photos, replies, reactions, unsend, opt-in notifications while closed
- [ ] **Chat games, 9 left:** photo request (19), sticker remix (36), emoji story (39), 41–43 and 47–49. Full list: [fifty-photo-and-friend-features.md](docs/fifty-photo-and-friend-features.md)
- [ ] **Photos for one friend, 19 features:** settle the message size limit and 1d first
- [ ] **Journal:** photos, mood, tags, "on this day"
- [ ] **Chores:** share with your household, streaks, more schedules
- [ ] **Music:** remember my folder, keep songs offline, lock-screen controls, sleep timer
- [ ] **Paint:** draw on a photo, layers, reopen an editable drawing
- [ ] **Piano:** MIDI keyboard, record a take, progress. 🖱 Test one lesson at a real piano
- [ ] **Profile:** page at `/username` ([design](docs/username-profile-urls.md)), links, pinned posts, view as a friend
- [ ] **Graph:** act from the map, named groups, all 26 letters in word graphs
- [ ] **Vault:** backup reminder, ⛔ change passphrase, ⛔ restore preview and merge
- [ ] **Share links:** exact storage accounting and cleanup of expired links first, then expiry choice and a "my links" page, then turn it on
- [ ] **Whole app:** works offline, one search box, a short guided start

## 6. Other owner decisions

None of these block sections 1 to 3.

| Decision | Recommended |
|---|---|
| Invites: is a friend's connect link allowed to admit a new person? ([background](docs/owner-decisions-2026-12-18.md)) | Yes. The code already does it |
| Can the server know who your friends are and who messages whom, but not what they say? | Yes. 4d depends on it |
| Hosted backup, or skip it for vault sync (4e)? | Skip it, so there is one recovery system |
| Pending friend links stay in the tab only? | Yes |
| Playlists saved behind sign-in go in the encrypted vault? | Yes |
| Photo sharing: where are the "Stack Club" designs, or is readable sharing (#175) enough? | Check #175 first |
| What should email or alerts do, and for whom? | Content-free and off by default (#169) |
| A public photo wall? | Wait until reporting and removal exist |

**Canceled, don't build:** shorter connect links (Nov 25).

## Already done

Older notes list these as open. They aren't:

- Losing a journal entry by leaving mid-save: now warns (#188)
- Share publishing rejected by the storage client (#187)
- Cookie Jar defects (#173), browser suite failures (#182), flaky journal test
- Discover letting in only one new person a day: fixed in code and on the hosted project (#190)
- Removing then re-adding a Discover friend, and dropped messages when storage is full (#194)
- Adding the live site to the relay's allowed addresses: `everybodyiscool.com` already works

<!-- model-stamp: Claude Opus 5.6 (claude-opus-5-6) | session a9abb3ba | 2027-01-02 | author -->
