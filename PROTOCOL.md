# Icebreakers (codename Penguin Party) — wire protocol (source of truth for server, phone and screen)

WebSocket endpoint: `/ws?room=main&role=player&id=<playerId>` or `/ws?room=main&role=screen`.
All messages are JSON with a `type` field. Server is authoritative; clients render snapshots.
`playerId` is generated client-side (`crypto.randomUUID()`), stored in `localStorage` key `pp.id`.

## Shared types

```ts
type Phase = 'lobby' | 'quests' | 'finale'
type Accessory = 'scarf' | 'beanie' | 'bowtie' | 'glasses' | 'flower' | 'headphones'
// Stage from XP: 0 egg, 1 cracked, 2 chick, 3 fluffy, 5+ emperor
type Stage = 'egg' | 'cracked' | 'chick' | 'fluffy' | 'emperor'
const STAGE_XP = { egg: 0, cracked: 1, chick: 2, fluffy: 3, emperor: 5 }

interface PublicPlayer {
  id: string; name: string; xp: number; stage: Stage
  color: string        // hex, the penguin's personal accent colour (scarf etc.)
  accessory: Accessory
  groupId: string | null
  online: boolean
  bot: boolean
}
interface Group {
  id: string; memberIds: string[]; quest: string; tier: 1 | 2 | 3
  color: string        // group match colour (vivid, distinct among active groups)
  emoji: string        // group match emoji
  createdAt: number
}
// `quest` is the icebreaker question text (field name kept for compat). `photo` = proof photo URL.
interface Link { a: string; b: string; quest: string; at: number; photo?: string }   // permanent, one per completed pair
interface FeedItem { id: string; at: number; text: string; kind: 'join' | 'complete' | 'levelup' | 'emperor'; photo?: string /* only on 'complete' */ }
interface HistoryItem {
  at: number; question: string
  photo: string        // relative URL, e.g. '/photo/p12?room=main'
  partners: { id: string; name: string; color: string; accessory: Accessory; stage: Stage }[]
}
```

`Group.quest` is now a short icebreaker **question** (e.g. "Tea or coffee — defend your answer"). Tiers: 1 light, 2 fun/opinion, 3 slightly deeper.
The emoji claim code has been **removed** — groups are confirmed by a photo.

## Client → server

| type | from | payload | meaning |
|---|---|---|---|
| `join` | player | `{name}` | register / rename. Server replies with `you`. Re-sent automatically on reconnect (server keeps identity by id). |
| `photo` | player | `{data: string}` | `data:image/jpeg;base64,...` (jpeg/png/webp, ≤150KB decoded). Sender must be in an active group → whole group completes (trust-based). Photo served at `GET /photo/<photoId>?room=main`. |
| `skip` | player | `{}` | abandon current icebreaker (allowed ≥10s after group created); group dissolves, all back to queue, no XP. |
| `host` | screen | `{action:'start'\|'end'\|'reset'\|'bots'\|'duration', count?:number}` | host controls. `bots` adds `count` (default 40) bot players. `duration` sets the round length to `count` ms (lobby only; snapped to 15 s steps, clamped to 30 s–15 min). |

(`complete` and the `?claim=` URL flow are removed.)

## HTTP

`GET /photo/<photoId>?room=main` → image bytes, correct `Content-Type`, `Cache-Control: public, max-age=3600`. 404 if unknown. Photos live in DO memory (lost on DO restart / reset).

## Server → player (`you`, sent on any change to this player or their group, and on connect)

```ts
{
  type: 'you',
  phase: Phase, endsAt: number | null,   // epoch ms when quests phase ends
  me: PublicPlayer & { questsDone: number; partnersMet: string[] /* names */; history: HistoryItem[] /* oldest first */ },
  status: 'unjoined' | 'lobby' | 'waiting' | 'quest' | 'ended',
  group: null | (Group & { members: { id: string; name: string; color: string; accessory: Accessory; stage: Stage }[] }),
  canSkipAt: number | null,
  event?: { kind: 'completed'; xpGained: number; leveledUp: boolean; newStage: Stage; quest: string; photo?: string } // one-shot, for celebration
       | { kind: 'error'; message: string }
}
```

`group.members` includes ALL members (incl. me). When a third player joins a pair (trio), all three receive a fresh `you`.

## Server → player (`reset`)

`{type:'reset'}` — sent to every connected player on host `reset`. Phone clears its joined state and shows the join screen (name prefilled from localStorage); it does NOT auto-rejoin. It is followed by a `you` with `status:'unjoined'`.
On a plain reconnect where the server returns `status:'unjoined'` (e.g. DO restarted), a phone that had joined auto-sends `join` with its stored name.

## Server → screen (`world`, broadcast ≤5/s while changes happen, and on connect)

```ts
{
  type: 'world',
  phase: Phase, endsAt: number | null, now: number,
  joinUrl: string,                 // absolute URL derived from request Host header, e.g. https://xyz.trycloudflare.com/
  players: PublicPlayer[],
  groups: Group[],                 // active groups only
  links: Link[],
  feed: FeedItem[],                // newest last, max 30
  stats: { quests: number; players: number }
}
```

## Server rules (summary — see spec)

- Quest phase lasts `roundMs` (default 300 000 ms (5 min), set by the host in the lobby; `world` includes `roundMs`). When it ends → `finale` (groups dissolved, players `ended`).
- `start` only from lobby; `end` from quests → finale; `reset` → empty lobby: ALL players removed (humans and bots), groups/links/feed/photos cleared; players get `{type:'reset'}`.
- During `lobby`, joined players have status `lobby`. During `quests`, unmatched → `waiting`.
- Pairing tick every 500ms: FIFO; you are NEVER grouped with anyone you've been grouped with before (including skipped groups) — if nobody new is free you keep waiting; a leftover waiting > 4s joins the newest active pair with no past partners of theirs (trio). Humans and bots are never paired together. Bots only pair with bots and their group auto-completes after a random 6–18s with an illustrated practice photo at `/shared/demo-photo.svg?shot=<groupId>`. Each completion has a distinct URL and uses the same links, feed, history, and gallery UI as a real photo. Practice images are static assets, not camera uploads or stored participant photos.
- Completion (via `photo`): every member +1 XP, questsDone++, history item appended, link (with `photo`) added for each pair of members, feed item (with `photo`); levelup feed item when stage changes; `emperor` feed item on reaching emperor. Members return to queue after completion (phone shows celebration ~2.5s client-side while already queued).
- Quest tier = based on min stage of members: egg/cracked → 1, chick/fluffy → 2, emperor → 3.
- Disconnect: player `online=false`; if in a group for >0s, group dissolves and others re-queue. Offline players are never matched. Reconnect restores.
- Name: trimmed, 1–16 chars, defaults to "Penguin N".

## Display and host controls

- `Group.emoji` is a legacy wire field for the pair badge. Both clients draw custom SVG badges from this value, rather than displaying emoji. A matching colour and badge identify the people having an icebreaker together.
- On `/screen`, **Space** starts/ends a round, **R** twice within two seconds resets it, **Left / Right** shorten or lengthen the next round by 15 seconds while in the lobby, **M** toggles sound, and **F** toggles fullscreen. In development mode (`?dev=1` or a mock preview), **B** adds 40 bots; the hint and shortcut are disabled outside development mode.
- The finale is one continuous show, so people walking around have time to turn and watch:
  1. The last five seconds count down large on screen, then a whistle blows and "Time's up!" lands with a short screen bump.
  2. The night's connections light up across the ice as a recap ("Nice to meet you." plus penguin and connection totals).
  3. The house lights go down and the crowd gathers behind three ice blocks.
  4. Flat canvas searchlights (hard-edged cones and floor pools, no strobing) sweep the crowd and lock onto each winner from third to first, with a drumroll. First place gets a longer sweep.
  5. Each winner hops out of the crowd and jumps onto their ice block. On landing, their name pill and crown appear and an award sting plays (a bigger fanfare for first).
  6. The lights come back up, the crowd celebrates, and confetti falls. The whole show runs about 26 seconds with three winners.
- Only players with at least one icebreaker (XP above zero) can take a podium spot, so an empty or idle room shows an empty floe.
- Light generated music plays throughout: a bouncy waddle in the lobby, a hoppy marimba groove during the round, and a slow music box for the album. It sits out the finale until the winners are placed. Sound requires a host gesture and respects mute. Reset, the dev Replay and choosing Photos cancel pending animation and audio. Reduced-motion users get static lights and instant placement, without sweeps, jumps, screen bumps or confetti.
- The persistent photo album opens nine seconds after the ceremony finishes (about 35 seconds after game over with three winners), or immediately with Photos. Albums with multiple pages cycle through all photos, eight per page, every eight seconds and wrap back to the beginning. Pause / Play controls automatic paging; focusing a photo, enlarging it, or hiding the tab also suspends paging. Reduced-motion users start with automatic paging off. There is no last-48-photo cutoff or timed fade. Click a photo to enlarge it, use the arrows to browse, and **Escape** to return. **G**, or the Photos / The huddle buttons, switches between the album and the penguins. Manually choosing The huddle cancels the pending automatic transition; an empty album stays on the podium until Photos is selected. Arrow keys page through the album. Host keyboard shortcuts are suppressed while a photo is enlarged.
- The album has a Save all button (or **S**) that downloads one ZIP of every photo from the round to the host's computer. Files are numbered and named after the people in them; practice SVGs become JPEGs. It must be used before Reset.
- While the room remains alive, reloading the screen reconstructs the album from its links rather than resetting the round. The phone's ended view also keeps its personal album and lets players enlarge photos. All participant photos still live only until reset or room restart/eviction; closing every client can allow the in-memory room to be discarded. This is not durable photo storage.
- The camera requests the front-facing/selfie camera by default, including the file-capture hint; the browser/device makes the final choice. Flip still switches cameras.
- Phone albums offer Save photo in the enlarged view and Save all photos below the last photo for the entire personal album. Images are prepared before tapping so supported phones can open the native file share sheet; choose Save Image(s) there. Websites cannot directly write to the phone's Photos library. Browsers without file sharing download a single image or one ZIP containing all images. Sharing, downloads, and cancellation do not add supplementary status text; failures still show an error with a retry action. Practice SVGs are converted to JPEG for saving. Save photos before the host resets the room; these controls are not a durable backup.

## Development previews

Open `/?dev=1` or `/screen?dev=1` to show the small development navbar. It also appears automatically on `?mock=...` pages. Its selector includes every phone state and the screen lobby, active round, and album, including one-photo, three-photo, 60-photo, and empty albums. Previous / next moves between previews, Replay restarts animations, and Live returns to the real app with the navbar still available. The finale preview replays in place without reloading, preserving the host's sound permission. Normal event URLs do not show it.

Mocks run entirely in the browser and do not join or control a real room or overwrite the phone's real player identity/name. The camera preview uses the practice illustration, without requesting camera permission, and stays in review until Send is clicked. Other camera entry points still use the real camera/file chooser. The podium preview plays the full game-over sequence; album previews use `view=gallery` to skip straight to photos. Screen finale mocks support `photos=<count>` (up to 80) or `nophotos=1`; the phone's ended mock also supports `nophotos=1`.
