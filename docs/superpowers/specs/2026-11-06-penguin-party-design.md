# Penguin Party — design spec

Keywords: **Side Quest · Level Up · Penguin** (plus Frontier for the huddle/edge flavour).

A ~4-minute in-person social game for ~60 people. Everyone joins on their phone via a QR code on a
big screen. Phones pair people up in the room for quick cooperative side quests; completing quests
levels your penguin up (egg → chick → fluffy → emperor). The big screen shows the whole colony and
the web of connections made.

## Game flow

| Phase | Duration | Big screen | Phone |
|---|---|---|---|
| `lobby` | until host starts (~30s) | Join QR + URL, penguin eggs dropping onto the ice floe as people join, player count | Name entry → "You're in! Watch the big screen" with your egg |
| `quests` | 180s countdown | Ice floe with all penguins, small join QR in corner (late joiners welcome), glowing link lines between quest partners, live feed, top-5, countdown | Looking → Matched → Quest → Level-up loop |
| `finale` | ~30s | All penguins huddle to centre, top 3 crowned, constellation of all links, stats ("142 connections made") | Your final penguin, level, partners met |

Host controls on the big screen: **Start** (lobby → quests), **End early**, **Reset**. Keyboard: Space = start/advance, B = add 40 bots (testing/demo fill).

## Phone states (single page, state driven by server)

1. **join** — name input (max 16 chars), big "Join" button. Assigned a random penguin accessory (scarf/hat/bow tie/glasses/flower) and colour.
2. **waiting** — "Finding you a partner…" with gently bobbing penguin. Max ~10s in practice.
3. **matched** — whole screen floods with the pair's shared **colour + emoji** (e.g. purple + 🐧) and the partner's name: "Find **Sam** — hold your phone up!". Shows own QR (small) + "I found them" button which reveals the quest.
   Simplification: matching and the quest are on the same screen; the colour flood is the background.
4. **quest** — shared quest card (same text on both phones), partner name(s), a timer hint (~30s), and two actions:
   - Each phone shows its own big **3-emoji code** (e.g. 🍵🌮🐧) plus a QR of `/?claim=<code>`.
   - **Primary confirm:** tap your partner's 3 emojis on an 8-emoji keypad (works on every phone, no camera permission).
   - **Alt confirm:** scan partner's QR with the native camera app; it opens `/?claim=<code>` in a new tab
     which uses the same `localStorage` identity to complete (iOS Safari lacks `BarcodeDetector`, so no in-page scanner).
   Either partner confirming the other completes the quest for the whole group.
   **Skip** button (after 20s) re-queues both without XP.
5. **levelup** — full-screen celebration: penguin grows into next stage with eased animation + confetti + synthesised chime. Auto-returns to `waiting` after ~2.5s. If no level change, a smaller "+XP" toast instead.
6. **ended** — final penguin, level name, number of quests, list of partner names.

Reconnect: phone stores `playerId` in `localStorage`; on reload it rejoins with the same identity and the server re-sends current state.

## Levels & XP

- Each completed quest: +1 XP to every member of the group.
- Stages: 0 egg 🥚, 1 cracked egg, 2 chick 🐣, 3 fluffy, 5 emperor 👑 (XP thresholds 0/1/2/3/5).
- Quest deck tier follows the *lower* level of the pair: tier 1 icebreakers, tier 2 playful, tier 3 performance/recruit-a-third.

## Pairing rules (server)

- Queue of `waiting` players, matched FIFO.
- Prefer partners never met before; fall back to any partner if the only candidates are repeats and wait > 5s.
- When matching, if exactly one leftover remains and has waited > 8s, add them to the most recently formed active group (making a trio).
- Disconnected player in an active group: remaining member(s) are put back in the queue (no XP).
- Each group gets a unique colour+emoji pair among currently active groups.

## Quest deck

~10 quests per tier, short (≤30s), cooperative, safe for a work event. Examples:
- T1: "Find one thing you both have in common", "Tell each other your go-to tea order", "Agree on the best taco filling".
- T2: "Invent a secret handshake", "Do your best penguin waddle together", "Name a band you'd start together".
- T3: "Recruit a third person and take a 3-penguin selfie", "Teach someone nearby your handshake".

## Big screen visuals

- Dark navy night sky, aurora, falling snow; an ice floe occupying most of the screen.
- Each player is a procedural SVG penguin (flat two-tone, blinking, idle bob) whose shape depends on stage (egg → emperor with crown). Accessory + colour from server.
- Penguins wander slowly; when a group forms, its penguins waddle toward each other; on completion a glowing link line is drawn permanently between them and a sparkle burst plays.
- Live feed (bottom-left): "Sam & Priya completed *Invent a secret handshake*", "Alex became an Emperor 👑".
- Top-5 (right), countdown ring (top-right), join QR (small corner during quests, big in lobby).
- Finale: penguins ease into a huddle in the centre, link lines form the constellation, top 3 get crowns + spotlight.
- Respects `prefers-reduced-motion`. Synth sounds on the big screen only (joins, level-ups, finale); phones get a small chime + vibration on match/level-up.

## Architecture

- **Cloudflare Worker** (`src/worker.ts`) serving static assets (`public/`) and routing `/ws?room=X&role=player|screen` to a **Durable Object** `Room`.
- **Room DO** (`src/room.ts`): holds all state in memory (players, groups, links, phase, timer), accepts WebSocket connections, runs the pairing loop on a 1s interval/alarm, broadcasts:
  - to each player: their own state snapshot `{type:'you', ...}`
  - to screens: `{type:'world', players, groups, links, feed, phase, endsAt}` (throttled ~5/s)
- Pure game logic in `src/game.ts` (no I/O) so it's unit-testable: `join`, `leave`, `tick(now)`, `complete(byId, targetCode)`, `skip`, `start`, `end`.
- Front-end: vanilla HTML/CSS/JS, `public/index.html` (phone) and `public/screen.html` (big screen), shared `public/penguin.js` drawing helper. QR codes via a small vendored QR generator (no CDN dependency at runtime).
- Default room `main`; one room is enough for the event.
- Local dev: `wrangler dev` + `cloudflared tunnel --url http://localhost:8787` for phone access; event: `wrangler deploy` (or keep the tunnel).

## Testing

- Unit tests for `game.ts` (vitest): pairing FIFO, avoid repeats, trio formation, disconnect re-queue, completion awards XP to all group members, level thresholds, invalid code rejected, phase transitions.
- Bot mode: `B` on screen asks server to add 40 bot players that auto-pair and auto-complete after a random 5–20s, to visually test the screen at scale.
- Manual: two real phones through tunnel.

## Out of scope

Accounts, persistence across restarts, multiple rooms UI, moderation, custom quests.
