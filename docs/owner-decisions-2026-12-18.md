# Owner decisions: EIC top 10, issues 3, 4, 6 and 9

Written by Claude Sonnet 5.5 (claude-sonnet-5-5), 2026-12-18. Nothing here changes app behavior. Each box stays open until the owner answers.

Source: the fix guide and findings in homebase PR #233.

## Issue 3: invites and vouching

Today a member's connect link carries a signed invite when a relay feed is set (`packages/features/src/chat-link.ts`, `signRelayInvite`), so it admits the new person without manual approval. This has not been verified on the hosted relay. #168 has a ticked box saying the owner confirmed both vouched invites and self-join, but its merge comment does not mention the confirmation.

- [ ] 🖱 **Owner:** was that tick your approval? Then run **one** of these.

```bash
gh pr comment 168 --repo adamaslan/eic1 --body "Owner decision: vouched invites and self-join with Turnstile are both approved."
```

```bash
gh pr comment 168 --repo adamaslan/eic1 --body "Owner decision: only ordinary access is approved. Vouched invites are not approved yet."
```

If the answer is the second one, a follow-up PR must stop connect links from carrying an invite.

## Issue 4: photo sharing

No "Stack Club" design options were found in the homebase or eic1 docs, PRs or the WS24 tabs searched.

- [ ] 🖱 **Owner:** link the design options.
- [ ] 🖱 **Owner:** first check whether readable post sharing (#175), which shares a post with its photos as one page, already covers the need.
- [ ] 🖱 **Owner:** if it doesn't, pick an option.

## Issue 6: connect links are long

**Stays canceled** (owner decision, Nov 25). No code change.

Measured with synthetic data: 460 characters without a relay feed, 1,043 with one, 1,159 with a name and bio. The relay part sits after `#` so the web host never receives it. A server-side short link would change that, so reopening this is also a privacy decision.

- [ ] 🖱 **Owner:** no action unless you want to reopen it.

## Issue 9: storage

- [ ] 🖱 **Owner:** pending links (a tapped link waiting for unlock) stay in `sessionStorage` (`apps/web/app/pending-links.ts`)? **Recommendation: yes.** Saving them permanently would leave a friend's link on a shared device. That this is what the storage question meant is an inference.
- [ ] 🖱 **Owner:** where do playlists saved behind sign-in live? **Recommendation: the existing encrypted vault**, because EIC has no account server.

Record the answers:

```bash
gh pr comment docs/owner-decisions --repo adamaslan/eic1 --body "Storage decisions: pending links stay in sessionStorage; playlists live in the encrypted vault."
```

Edit the sentence first if you decide otherwise.

<!-- model-stamp: Claude Sonnet 5.5 (claude-sonnet-5-5) | session 01Sh4FFZ | 2026-12-18 | author -->
