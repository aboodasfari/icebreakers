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
| `host` | screen | `{action:'start'\|'end'\|'reset'\|'bots', count?:number}` | host controls. `bots` adds `count` (default 40) bot players. |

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

- Quest phase lasts 90 000 ms. When it ends → `finale` (groups dissolved, players `ended`).
- `start` only from lobby; `end` from quests → finale; `reset` → empty lobby: ALL players removed (humans and bots), groups/links/feed/photos cleared; players get `{type:'reset'}`.
- During `lobby`, joined players have status `lobby`. During `quests`, unmatched → `waiting`.
- Pairing tick every 500ms: FIFO; you are NEVER grouped with anyone you've been grouped with before (including skipped groups) — if nobody new is free you keep waiting; a leftover waiting > 4s joins the newest active pair with no past partners of theirs (trio). Humans and bots are never paired together. Bots only pair with bots and their group auto-completes after a random 6–18s (no photo) (so the screen looks alive at scale).
- Completion (via `photo`): every member +1 XP, questsDone++, history item appended, link (with `photo`) added for each pair of members, feed item (with `photo`); levelup feed item when stage changes; `emperor` feed item on reaching emperor. Members return to queue after completion (phone shows celebration ~2.5s client-side while already queued).
- Quest tier = based on min stage of members: egg/cracked → 1, chick/fluffy → 2, emperor → 3.
- Disconnect: player `online=false`; if in a group for >0s, group dissolves and others re-queue. Offline players are never matched. Reconnect restores.
- Name: trimmed, 1–16 chars, defaults to "Penguin N".
