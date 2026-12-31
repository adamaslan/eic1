# 50 features: sharing photos and getting to know each other

Written by Claude Opus 5.6 (claude-opus-5-6), 2026-12-30

**Round 1 is built: the 15 features marked A** (1, 2, 3, 4, 5, 6, 7, 8, 29, 30, 31, 44, 45, 46, 50). The other 35 are still proposals. Code facts were checked on `089f23b`.

Most of Round 1 is on the new **Play** tab. "Who's it for?" appears after posting a photo, and the hello openers appear in an empty chat.

## What the app can do today

- **Photos stay on your device unless you share them.** A post holds up to 6 photos. Location data is removed when a photo is added.
- **"Everyone" means anyone with the link.** A shared link shows one post and its first photo, and expires after 90 days. The app has no public photo feed.
- **Discover is text only:** name, handle and bio.
- **Chat is text only.** A photo can't be sent in a message, which is the biggest gap for sharing with one person.
- **Three games are half built.** Two truths and a lie, emoji story and sticker remix have tested rules in `packages/features/src`, but no screens.

## The four building blocks

Each feature needs one of these. The letter appears in the tables below.

| | Building block | Features | What it takes |
|---|---|---|---|
| **A** | Parts the app already has | 15 | New screens only |
| **B** | Game cards in chat | 11 | An optional card inside the encrypted message. Older versions of the app show a plain text line instead. |
| **C** | Small photos in chat | 19 | B, plus a shrunken photo inside the encrypted message |
| **D** | A public photo wall | 5 | A new online service, with reporting and removal |

**Size** compares the features with each other: S is one simple screen, M has several steps or saved progress, L is a feature with its own storage or service.

## Share with everyone

| # | Feature | What happens | Needs | Size |
|---|---|---|---|---|
| 1 | **Who's it for?** | After you save a photo, the app asks: anyone with a link, one friend, or just me. | A | S |
| 2 | **Photo of the day** | Everybody gets the same daily prompt, such as "something round". One tap starts the post. | A | S |
| 3 | **Postcard maker** | Your photo on the front, a message and a stamp on the back. Share it as a picture. | A | M |
| 4 | **Polaroid** | Adds a white frame, a handwritten caption and a slight tilt. | A | S |
| 5 | **Photo booth strip** | Four photos become one vertical strip. | A | S |
| 6 | **Collage** | Pick 2 to 6 photos and a layout, and get one picture to share. | A | M |
| 7 | **Month in photos** | Builds a contact sheet from this month's posts. You choose what stays in before sharing. | A | M |
| 8 | **Error message memes** | Puts a Windows 95 pop-up with your own words on top of a photo. | A | S |
| 9 | **The Wall** | A public page of photos that people chose to post. You can remove yours at any time. | D | L |
| 10 | **Prompt gallery** | See everyone's answer to today's prompt, after you post your own. | D | M |
| 11 | **Sticker applause** | Put a sticker on a Wall photo. No like counts or rankings. | D | M |
| 12 | **Photo chain** | Each new photo must share one thing with the last, and you say what it is. | D | M |
| 13 | **Everybody mosaic** | Wall photos become tiny tiles in one big weekly picture. | D | M |

## Share with one person

| # | Feature | What happens | Needs | Size |
|---|---|---|---|---|
| 14 | **Send to a friend** | Tap Send on a photo, pick a friend, done. They choose whether to save it. | C | M |
| 15 | **Photo reply** | Answer a message with a photo. | C | S |
| 16 | **Open later** | Send a photo that stays wrapped until a birthday or another date. | C | M |
| 17 | **Blind swap** | You each send a photo. Neither appears until both have arrived. | C | M |
| 18 | **Scratch-off** | Your friend rubs away a silver layer to see the photo. | C | S |
| 19 | **Photo request** | Ask for something specific: "show me your view right now". | B | S |
| 20 | **Same-time snap** | You both have ten minutes to photograph what's in front of you, then see the two side by side. | C | M |
| 21 | **Decorate and return** | Your friend adds stickers or drawings to your photo and sends it back. | C | M |
| 22 | **Remember this?** | The app brings up an old photo of yours. Send it to the friend it reminds you of, with a note. | C | S |
| 23 | **Note on the back** | Tap a photo to flip it over and read a private message. | C | S |
| 24 | **Photo and a song** | Pair a photo with a song from the music library. | C | S |
| 25 | **Album for two** | An album that you and one friend both add to. | C | L |

## Photo games

| # | Feature | What happens | Needs | Size |
|---|---|---|---|---|
| 26 | **Too close** | Guess what it is from an extreme close-up. Each wrong guess zooms out. | C | M |
| 27 | **Pixel reveal** | A blocky photo sharpens step by step. Guess early for more points. | C | S |
| 28 | **Caption contest** | Send one photo to several friends. They write captions and you pick a winner. | C | M |
| 29 | **Photo bingo** | A 3 by 3 card such as "a dog" or "a red door". Fill it with photos and share the card. | A | M |
| 30 | **Color hunt** | Find something in today's color. The app checks how close your photo gets. | A | S |
| 31 | **Matching pairs** | The flip-two-cards memory game, made from your own photos. Pass the phone to play together. | A | S |
| 32 | **Sliding puzzle** | Your friend must solve the puzzle to see the photo. | C | M |
| 33 | **What changed?** | Alter one thing in Paint and send both versions. Your friend finds the change. | C | M |
| 34 | **Finish my photo** | Send part of a photo. Your friend draws the rest, then sees the original. | C | M |
| 35 | **Emoji clue** | Describe one of four photos using only emoji. Your friend picks which one. | C | S |
| 36 | **Sticker remix** | Everyone decorates the same theme with the same stickers, then all are revealed together. *Rules already written.* | B | M |
| 37 | **Guess the year** | Send an old photo. Your friend guesses when it was taken. | C | S |

## Get to know each other

| # | Feature | What happens | Needs | Size |
|---|---|---|---|---|
| 38 | **Two truths and a lie** | Write three statements. Friends guess the lie. *Rules already written.* | B | S |
| 39 | **Emoji story** | Take turns adding to a story, using only emoji. *Rules already written.* | B | S |
| 40 | **This or that** | Ten quick picks each, such as beach or mountains, then see where you match. | B | S |
| 41 | **How well do you know me?** | Write five questions about yourself. Your friend takes the quiz. | B | M |
| 42 | **Answer together** | One question a day. You see your friend's answer only after giving yours. | B | S |
| 43 | **Three in common** | Work together to find three unexpected things you share before the timer ends. | B | M |
| 44 | **Question deck** | Cards from silly to serious, for people in the same room. Skipping is always fine. | A | S |
| 45 | **Say hello** | A new, empty chat offers three opening lines based on your friend's bio. | A | S |
| 46 | **Trading card** | Your avatar, handle and three fun facts as a collectible card to share. | A | S |
| 47 | **Song swap** | "A song that sounds like summer." You each pick one, then both are revealed. | B | S |
| 48 | **Word tennis** | Trade the first word that comes to mind. Read the whole chain at the end. | B | S |
| 49 | **Rose, thorn, bud** | A weekly check-in: one good thing, one hard thing, one thing to look forward to. | B | S |
| 50 | **Friend passport** | Collect a private stamp for each thing you do with a friend. Only you see it. | A | M |

## Suggested build order

Each round is one or more pull requests, and each is useful without the next.

1. **Round 1: A, 15 features.** No new service and no change to messages. Start with 1, 2, 4, 5, 8 and 44.
2. **Round 2: B, 11 features.** Build the chat card once, then add the games. Start with 38 and 39, since their rules exist.
3. **Round 3: C, 19 features.** Start with 14, because the other photo features build on it.
4. **Round 4: D, 5 features.** Only if you decide you want a public wall.

Round 1 differs from the table in two places:

- **Who's it for?** links to the post's sharing buttons, or dismisses with "Just me". There is no friend picker yet; that arrives with Send to a friend (14).
- **Photo bingo** keeps its card only while the screen is open. Make the picture to keep it.

**Round 2 status (partial, 2 of 11):** Built 38 Two truths and a lie and 40 This or that inside chat. A game is ordinary message text, so the message format does not change and older versions show the same text as a plain line. The chat screen only shows a card for recognised text. Nothing is sent until the user taps Send. The lie goes out only in the reveal. Not yet built: 39, 41–43, 45–49, and the Round 2 game 36 (sticker remix, which has rules but no UI). Known limit: a This-or-that choice that contains the word "or" may split in the wrong place on the card. The text itself is unaffected.

## Rules for all 50

- **Nothing leaves the device without a tap** that says who will see it.
- **Sharing is never required to play.** Every question can be skipped. There are no streaks to lose and no public scores.
- **Games with a hidden answer don't send it early.** The answer goes out only at the reveal.
- **Wrapped photos are for fun, not security.** In 16, 17, 18, 26, 27 and 32 the photo is already on your friend's device, so a determined person could look early. The app should never call it locked.
- **Group games run through the host.** In 28, 36, 38 and 39 the host sends a separate message to each friend, so group chat isn't needed.
- **Everything works by keyboard and screen reader,** and respects reduced motion.

## Risks to settle along the way

- **Photo size in chat.** The existing guide proposes a 48 KiB limit for photos in messages. The newer account message table accepts only 16 KiB per message, so Round 3 must first confirm which delivery path it uses.
- **Message storage fills up.** The chat server keeps every old snapshot and stops accepting sends at its cap (see `docs/supabase-hosted-chat.md`). Photos use space much faster, so cleanup has to be decided before Round 3.
- **Link sharing may be switched off.** Short photo links depend on a setting whose live value I haven't checked. Without it, sharing uses files or long links.
- **Real delivery is unproven here.** Rounds 2 and 3 need a test with two real devices on the live site.

## Decisions for you

1. **Do you want a public wall (9 to 13)?** I suggest waiting. Strangers' photos need reporting, removal and someone to check them, and the app currently promises that sharing is private and manual. The other 45 don't depend on it.
2. **Are any of these wrong for the app?** Cross out or swap numbers before the build starts.
3. **Is the order right?** If sending photos to friends matters most, 14 and its groundwork can come before Round 1.

<!-- model-stamp: Claude Opus 5.6 (claude-opus-5-6) | session 01Sh4FFY | 2026-12-30 | author -->
<!-- model-stamp: Claude Sonnet 5.6 (claude-sonnet-5-6) | session 01Sh4FFY | 2026-12-31 | editor -->
<!-- model-stamp: Claude Haiku 5.5 (claude-haiku-5-5) | session 01Sh4FFY | 2026-12-31 | editor -->
