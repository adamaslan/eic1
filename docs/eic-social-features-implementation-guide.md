# EIC social features: implementation guide

Written by Claude Sonnet 5.5 (claude-sonnet-5-5), 2026-11-27

Covers messaging, discovery and profile sharing: one prerequisite and twelve features. Code facts were checked on branch `feat/ig-social-ease` (based on `origin/main` `2018e65`). That branch's inbox, chat, Discover and profile changes were **uncommitted** when this was written. Nothing in features 1–12 is built.

Sizes are estimates: **S** about a day, **M** a few days, **L** a week or more. Limits marked "proposed" are starting points, not approved values.

## Rules that apply to every feature

- **Private by default.** Nothing publishes, shares or calls a new service without an explicit user action that shows what leaves the device.
- **Honest states.** Show "Delivered" only from the recipient's signed receipt. Show nothing like "Seen" unless that feature is chosen.
- **Old clients keep working.** Ship the code that reads a new format before the code that writes it.
- **Owner confirmation before merge** for changes to auth, sessions, rate limits, cryptography, webhooks, database schema or vault record handling.
- **Review.** The author does not merge. The cross-project record also asks for two independent reviews on messaging and Discover changes.
- **No hosted changes from this guide.** Applying SQL, deploying the Edge function or setting production variables each need separate approval.

## Common commands

Setup:

```bash
cd ~/code/.worktrees/eic1/ig-social && npm ci
```

Local gate (the Netlify build runs lint, so a lint error blocks deploy):

```bash
cd ~/code/.worktrees/eic1/ig-social && npm run lint && npm run typecheck --workspace web && npm test && npm run build --workspace web
```

Browser tests, default configuration:

```bash
cd ~/code/.worktrees/eic1/ig-social && npx playwright test e2e/profile-share.spec.ts e2e/profile-studio.spec.ts e2e/connect-new-user.spec.ts e2e/chat-link.spec.ts e2e/routes.spec.ts
```

Discover to chat, two vaults, in-memory relay (all three variables are required, or it skips or fails):

```bash
cd ~/code/.worktrees/eic1/ig-social && EIC_LOCAL_RELAY_TEST=1 VITE_EIC_TURNSTILE_SITE_KEY=synthetic-local-key EIC_APP_ORIGIN=http://localhost:5274 npx playwright test --config=playwright.ws24-relay.config.mjs e2e/discover-two-vault.spec.ts
```

Two-vault relay exchange:

```bash
cd ~/code/.worktrees/eic1/ig-social && EIC_LOCAL_RELAY_TEST=1 npx playwright test --config=playwright.ws24-relay.config.mjs e2e/relay-local.spec.ts
```

A skipped test is not a pass. None of these prove the hosted relay.

## Order and decisions

| Step | Features | Blocked on |
|---|---|---|
| A | 0 | Review and live walkthrough |
| B | 7 QR, 11 replies, 5 stage 1 stickers, 6 send to friend | QR dependency approval (7 only) |
| C | 1 joining, 3 delivery speed, 2 notifications | Admission, cost and privacy choices |
| D | 4 profile links, 8 avatars, 9 blocking, 10 devices, 12 groups | Identity and privacy choices |

Dependencies: 5 → 6 (shared attachment format). 11 → 12 (shared payload versioning). 3 → 2 (request budget). 9 → 12 (blocking inside groups).

| Decision | Needed by | Suggested starting point |
|---|---|---|
| Who may join the relay | 1 | Invite from a member, existing quotas |
| Push provider and what a push reveals | 2 | Content-free wake only |
| Acceptable request volume and cost | 3 | Measure before choosing |
| Meaning of "sign in" and who views a profile link | 4 | See PR #162; undecided |
| Can a friend's post be re-shared | 6 | No, own items only |
| QR library | 7 | One that runs fully in the browser |
| Publishing avatars | 8 | Opt-in, built-in avatars only |
| Where reports go | 9 | Undecided |

---

## 0. Ship the current work and prove the live journey (S)

Current state: lint, build and 947 unit tests passed; Discover two-vault passed against the in-memory relay on 2026-11-27. Hosted delivery and a deployed Discover walkthrough are unverified.

- [ ] Add the line "Connect sends a request, not a message. No chat opens until both agree." above the card grid in `apps/web/app/components/discover-directory.tsx`. One-tap Connect currently skips it.
- [ ] Run the local gate and the Discover command above.
- [ ] Commit by explicit path:

```bash
cd ~/code/.worktrees/eic1/ig-social && git add \
  apps/web/app/components/discover-directory.tsx apps/web/app/components/person-circle.tsx \
  apps/web/app/layouts/desktop.tsx apps/web/app/platform/use-inbox.ts \
  apps/web/app/routes.ts apps/web/app/routes/chat.tsx apps/web/app/routes/connections.tsx \
  apps/web/app/routes/profile.tsx apps/web/app/routes/messages.tsx apps/web/app/routes/messages.test.tsx \
  packages/features/src/chat.ts packages/features/src/index.ts \
  packages/features/src/inbox.ts packages/features/src/inbox.test.ts \
  docs/eic-social-features-implementation-guide.md && git status --short
```

- [ ] Commit, push and open the PR:

```bash
cd ~/code/.worktrees/eic1/ig-social && git commit -m "feat: messages inbox, chat bubbles, one-tap connect, profile header" && git push -u origin feat/ig-social-ease && gh pr create --fill
```

- [ ] 🖱 **Manual:** on the deploy preview, with two disposable accounts on two devices (one phone): list on Discover, Connect, Accept, message both ways, reload both. Record the build, browsers and outcome in the PR.

**Done when:** both people receive each other's message once, after reload, on the deployed build.

---

## 1. One-step joining (L)

**Goal:** a new person opens a friend's link, sets a passphrase and handle, and lands in a working chat.

**Exists:** connect links (`buildConnectLink` in `packages/features/src/chat-link.ts`); signed invites in `relay-enroll.ts` (14-day life; proposed caps of 1000 members, 10 invites per member, 3 uses per invite); self-join with a human check (`relay-join.tsx`, `joinRelaySelf`); SQL drafts `supabase/local-draft/hosted-relay-v2-members.sql`, `hosted-relay-v3-admission.sql`, `hosted-self-enroll.sql`. Whether any of these are applied to the hosted project is **unverified**.

- [ ] Write down each screen and tap a new person goes through today, using `e2e/connect-new-user.spec.ts`.
- [ ] Confirm with the owner which admission path is live and which is intended.
- [ ] Collapse to one flow: link → passphrase → handle (prefilled suggestion) → "Add and open chat". Keep the explicit connect tap.
- [ ] Enroll automatically after the handle is saved. On failure, keep the connection and show a retry.
- [ ] Keep the pending link across the unlock redirect and a reload.
- [ ] Handle expired, used-up and wrong invites with a plain message and a next step.

**Tests:** extend `e2e/connect-new-user.spec.ts` (new user, returning user, expired invite, reload midway) and `packages/features/src/relay-enroll.test.ts`.

**Done when:** a new person reaches a chat in three screens or fewer, and a replayed or expired invite is refused.

---

## 2. Notifications (L)

**Goal:** learn about a new message without watching the chat.

**Exists:** `apps/web/public/manifest.webmanifest`; background passes while the app is open (`platform/relay-background.ts`) that fire `eic-relay-applied`. A search found no service worker or push code.

- [ ] **Stage A, app open:** show the unread count in the tab title and, where supported, the app icon badge. Source: `useInbox`.
- [ ] **Stage A:** check `platform/foreground-relay.ts` for whether a hidden tab polls. If it does not, Stage A cannot alert a hidden tab; say so in the setting.
- [ ] Decide: provider, what the push service learns, and the opt-in wording.
- [ ] **Stage B, app closed:** add a service worker, a per-device subscription, signed subscribe and unsubscribe actions on the relay, and a content-free "something new" push. A locked vault cannot decrypt, so show no sender or text.
- [ ] Remove subscriptions on opt-out and when the push service reports them gone.
- [ ] Note in the UI that iPhone web push needs the app added to the Home Screen.

**Tests:** permission denied, opt-out, locked vault, duplicate push, payload contains no message or handle.

**Done when:** an opted-in phone with the app closed gets a notification that reveals no content.

---

## 3. Near-instant delivery (L)

**Goal:** messages arrive in seconds while both are active.

**Exists:** about one check per minute. Each publisher uploads a whole signed snapshot. Requests are capped at 2 MiB (`RELAY_HTTP_MAX_BYTES`). The SQL draft `hosted-relay.sql` limits reader nonces (120 per minute, 1200 retained), 10000 stored objects and 32 MiB in total; confirm the scope and the deployed values. Homebase PR #110 puts the free Edge allowance at 500,000 calls a month.

- [ ] Count requests per active minute and bytes per send in the in-memory relay. Record the baseline.
- [ ] Add one signed "which feeds changed" read covering many feeds; fetch manifests and chunks only for changed ones.
- [ ] Poll faster only for the open, visible chat (proposed 15 s), slower elsewhere (60 s), never when hidden. Back off on errors.
- [ ] Bound growth: design cleanup of superseded and acknowledged data. **Deleting hosted data needs explicit confirmation.**
- [ ] Only if still too slow, evaluate a realtime "changed" hint and its metadata cost.

**Files:** `platform/foreground-relay.ts`, `platform/relay-background.ts`, `packages/features/src/relay-adapter.ts`, `relay-http.ts`, `supabase-relay-store.ts`, `supabase/functions/eic-relay/entry.ts`.

**Tests:** signature, replay and rollback tests stay green; duplicate suppression; cap reached fails closed with local data intact.

**Done when:** measured latency improves and requests per active minute stay within the chosen budget.

---

## 4. Profile links, `/username` (L)

**Goal:** one short permanent link.

**Exists:** the proposal `docs/username-profile-urls.md` in PR #162. It is documentation only. Read it:

```bash
cd ~/code/.worktrees/eic1/ig-social && git fetch origin docs/username-profile-urls-20261126 && git show origin/docs/username-profile-urls-20261126:docs/username-profile-urls.md
```

- [ ] Decide what sign-in means and who may view.
- [ ] Add `messages` to the proposal's reserved-name list; it is a new top-level route.
- [ ] Generate or test the reserved list from `apps/web/app/routes.ts` so future routes cannot be claimed.
- [ ] Define unique ownership bound to a signing key, plus rename, deletion, reclaim delay, look-alike names and duplicate old handles.
- [ ] Enforce visibility on the server. Before sign-in, expose no name, photo or bio, including in link previews.
- [ ] Add the route after all fixed routes and before `*`.
- [ ] Reject unsafe return addresses after sign-in (`platform/return-path.ts`).

**Done when:** the acceptance list in the proposal passes.

---

## 5. Photos, stickers and drawings in chat (M–L)

**Exists:** chat payload `{ v: 1, body, sentAt }`, body 1–2000 characters (`CHAT_BODY_MAX`). Built-in stickers in `apps/web/public/stickers`. Images are resized to 1920 px with 320 px thumbnails (`packages/media/src/policy.ts`). Automatic sync allows 64 KiB on unknown networks and 1 MiB on cellular.

- [ ] Add an optional `attachment` to `ChatPayloadSchema` and `ChatMessageSchema` in `packages/features/src/chat.ts`. Always send a readable `body` fallback such as "Sent a sticker". The current payload schema ignores unknown fields, so old clients show the fallback; add a test that proves it.
- [ ] **Stage 1:** built-in stickers by ID only, no image bytes. Unknown IDs show the fallback.
- [ ] **Stage 2:** drawings and small photos inside the sealed payload (proposed cap 48 KiB). Strip photo metadata.
- [ ] Render only embedded image data. No remote URLs, no active SVG.
- [ ] **Stage 3:** larger media needs separate encrypted chunks and depends on the storage work in feature 3.

**Tests:** round trip, oversize refused with the draft kept, old-reader fallback, bad type refused, narrow-network deferral.

**Done when:** a sticker or small photo arrives on the second device, and an old client still shows a message.

---

## 6. Send to a friend (M)

**Exists:** post links up to 8000 characters (`MAX_POST_LINK_CHARS`), too long for a 2000-character message; native share in `apps/web/app/platform/share.ts`.

- [ ] Depend on the `attachment` field from feature 5; do not paste bundle links into message text.
- [ ] Add a friend picker sheet using `useInbox` and `PersonCircle`, with search from `filterInbox`.
- [ ] Add "Send to friend" on own posts (`routes/item.tsx`), own profile and playlists.
- [ ] Preview what will be sent. Warn when the item is marked private.
- [ ] The receiver sees a card with an explicit "Save to my vault". Nothing imports automatically.

**Tests:** own item only, private warning, size cap, receiver import is explicit.

**Done when:** sending a post takes two taps from the post.

---

## 7. QR code for your profile (S)

- [ ] 🖱 **Decision:** approve one QR library. It must run entirely in the browser; never send the link to a QR web service.
- [ ] Measure the connect link first, with a display name and a 160-character and a 500-character bio. A QR code holds at most 2953 bytes, and dense codes scan poorly. If too long, leave the preview text out of the QR version.
- [ ] Add "Show QR code" beside **Share profile** in `routes/profile.tsx`, calling `buildConnectLink` only on tap.
- [ ] Show the same "What the link includes" disclosure. Provide a text link as the accessible alternative.

**Tests:** decode the rendered code in `e2e/profile-share.spec.ts` and compare with the copied link; confirm no private bio.

**Done when:** a second phone scans it and reaches the connect screen.

---

## 8. Avatars on Discover cards and link previews (M)

**Exists:** the directory card is strictly `name`, `handle`, `bio`, and a signed command is capped at 4096 bytes (`discover-directory.ts`), so photo bytes do not fit.

- [ ] Add an optional built-in `avatarId` to the card schema.
- [ ] Deploy the server that accepts it **before** any client sends it; the schema rejects unknown fields. **Needs approval.**
- [ ] Check `supabase/local-draft/hosted-directory.sql` and `supabase-directory-store.ts` carry the field.
- [ ] Add an opt-in picker to the card form. Never copy the private profile avatar.
- [ ] Pass the avatar to `PersonCircle` in `discover-directory.tsx`; unknown IDs fall back to the initial.
- [ ] Treat link preview images as public; add them only as a separate choice.

**Tests:** private avatar never published (extend `e2e/avatar-surfaces.spec.ts`), old cards still load, unknown ID.

**Done when:** a listed person who opted in shows their chosen avatar to another vault.

---

## 9. Block from chat and profile, and reporting (M–L)

**Exists:** device-only Discover blocking, up to 500 people (`discover-blocks.ts`). It leaves existing friends and chats unchanged.

- [ ] Define block, hide and remove separately, and show the difference in plain words.
- [ ] Add Block to the chat header and friend profile, reusing the block list.
- [ ] On block: stop sealing messages to them, ignore their inbound messages and receipts, hide the thread, stop fetching their feed.
- [ ] Make reimporting their link or a new request keep them blocked until unblocked.
- [ ] State clearly that already delivered content cannot be recalled.
- [ ] Server-side enforcement and reporting: decide destination and what is disclosed. Never upload message text automatically.

**Tests:** block, unblock, reimport, second tab, stale client.

**Done when:** a blocked person's new messages and requests never appear.

---

## 10. Two devices and easier recovery (L)

**Exists:** `exportBackup` and `importBackup` in `packages/vault/src/backup.ts`. The relay draft notes that two devices advancing one identity need explicit reconciliation.

- [ ] **Stage 1:** prompt for a backup after the first friend; show when it was last done; add a guided restore.
- [ ] Warn before restoring over an existing vault.
- [ ] **Stage 2:** write a design before code: device identity, linking, outbox sequence conflicts, device removal, lost-device handling. Owner approval needed.

**Tests:** extend `e2e/backup.spec.ts`: restore keeps chats and connections; restored vault sends without duplicates.

**Done when:** stage 1 restores a working chat on a second browser, with a clear warning not to use both at once.

---

## 11. Replies, reactions and unsend (M)

**Exists:** receipts are a second payload shape inside the chat envelope, and messages are referenced by envelope signature (`markDelivered`).

- [ ] **Replies:** optional `replyTo` (signature) beside `body`. Old clients show plain text.
- [ ] **Reactions and unsend** have no body. Today's reader rejects unknown shapes as damaged. First check in `packages/features/src/sync.ts` what a rejected envelope does to the rest of a sync, then ship readers that skip unknown shapes safely, and only later the writers.
- [ ] Accept a reaction or unsend only from a participant in that thread; unsend only from the original sender.
- [ ] Handle an event arriving before its message.
- [ ] Add long-press and keyboard menus on bubbles in `routes/chat.tsx`.
- [ ] Word unsend as "Remove (their device may have already saved it)".
- [ ] Update the inbox preview in `inbox.ts`.

**Tests:** wrong sender refused, out of order, replay, old reader, preview after unsend.

**Done when:** all three work between two vaults and an old reader keeps syncing.

---

## 12. Group chats (L)

**Exists:** each envelope is sealed to one recipient; a feed carries one chat chunk per recipient.

- [ ] Write a design first: group identity, member limit (proposed 8), who adds or removes, what newcomers see, and how members who are not friends exchange keys.
- [ ] **Stage 1:** only among mutual friends, one sealed copy per member, with `groupId` and a signed member list.
- [ ] Show delivery per member or as "delivered to 3 of 5".
- [ ] Apply blocking inside groups.
- [ ] Measure snapshot growth; each message costs one copy per member. Depends on feature 3.

**Tests:** join, leave, removed member gets nothing new, forged membership refused, caps.

**Done when:** three disposable vaults hold a consistent conversation through one member being offline.

<!-- model-stamp: Claude Sonnet 5.5 (claude-sonnet-5-5) | session fa87162d | 2026-11-27 | author -->
