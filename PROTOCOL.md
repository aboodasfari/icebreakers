# Penguin Party — wire protocol (source of truth for server, phone and screen)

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
interface Link { a: string; b: string; quest: string; at: number }   // permanent, one per completed pair
interface FeedItem { id: string; at: number; text: string; kind: 'join' | 'complete' | 'levelup' | 'emperor' }
```

The 3-emoji claim code uses this fixed 8-emoji alphabet (index-based):
`['🐧','🌮','🍵','🧊','🐟','⭐','🎩','🌈']`. Code = array of 3 indices, unique per player, e.g. `[2,1,0]` = 🍵🌮🐧.

## Client → server

| type | from | payload | meaning |
|---|---|---|---|
| `join` | player | `{name}` | register / rename. Server replies with `you`. Re-sent automatically on reconnect (server keeps identity by id). |
| `complete` | player | `{code:number[]}` | I confirm my partner: code must belong to another member of my current group → group completes. |
| `skip` | player | `{}` | abandon current quest (allowed ≥20s after group created); group dissolves, all back to queue, no XP. |
| `host` | screen | `{action:'start'\|'end'\|'reset'\|'bots', count?:number}` | host controls. `bots` adds `count` (default 40) bot players. |

Claim via URL: phone opened at `/?claim=0-1-2` should, after connecting with its stored id, send `{type:'complete', code:[0,1,2]}` then clear the query string.

## Server → player (`you`, sent on any change to this player or their group, and on connect)

```ts
{
  type: 'you',
  phase: Phase, endsAt: number | null,   // epoch ms when quests phase ends
  me: PublicPlayer & { code: number[]; questsDone: number; partnersMet: string[] /* names */ },
  status: 'unjoined' | 'lobby' | 'waiting' | 'quest' | 'ended',
  group: null | (Group & { members: { id: string; name: string; color: string; accessory: Accessory; stage: Stage }[] }),
  canSkipAt: number | null,
  event?: { kind: 'completed'; xpGained: number; leveledUp: boolean; newStage: Stage; quest: string } // one-shot, for celebration
       | { kind: 'error'; message: string }   // e.g. "That's not your partner's code"
}
```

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

- Quest phase lasts 180 000 ms. When it ends → `finale` (groups dissolved, players `ended`).
- `start` only from lobby; `end` from quests → finale; `reset` → lobby with all human players kept (xp 0, links/feed cleared; bots removed).
- During `lobby`, joined players have status `lobby`. During `quests`, unmatched → `waiting`.
- Pairing tick every 500ms: FIFO; prefer partners not met before (fallback to repeats if waited > 5s); a lone leftover waiting > 8s joins the newest active group (trio). Humans and bots are never paired together. Bots only pair with bots and their group auto-completes after a random 6–18s (so the screen looks alive at scale).
- Completion: every member +1 XP, questsDone++, link added for each pair of members, feed item; levelup feed item when stage changes; `emperor` feed item on reaching emperor. Members return to queue after completion (phone shows celebration ~2.5s client-side while already queued).
- Quest tier = based on min stage of members: egg/cracked → 1, chick/fluffy → 2, emperor → 3.
- Disconnect: player `online=false`; if in a group for >0s, group dissolves and others re-queue. Offline players are never matched. Reconnect restores.
- Name: trimmed, 1–16 chars, defaults to "Penguin N".
