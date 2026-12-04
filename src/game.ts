// Pure, deterministic Icebreakers (Penguin Party) game logic. No I/O.

export type Phase = 'lobby' | 'quests' | 'finale'
export type Accessory = 'scarf' | 'beanie' | 'bowtie' | 'glasses' | 'flower' | 'headphones'
export type Stage = 'egg' | 'cracked' | 'chick' | 'fluffy' | 'emperor'

export const STAGE_XP: Record<Stage, number> = { egg: 0, cracked: 1, chick: 2, fluffy: 3, emperor: 5 }
export const QUEST_MS = 5 * 60_000
export const ROUND_MIN_MS = 30_000
export const ROUND_MAX_MS = 15 * 60_000
export const ROUND_STEP_MS = 15_000
export const SKIP_AFTER_MS = 10_000
export const TRIO_AFTER_MS = 4_000
export const FEED_MAX = 30

export interface PublicPlayer {
  id: string; name: string; xp: number; stage: Stage
  color: string
  accessory: Accessory
  groupId: string | null
  online: boolean
  bot: boolean
}
export interface Group {
  id: string; memberIds: string[]; quest: string; tier: 1 | 2 | 3
  color: string
  emoji: string
  createdAt: number
}
export interface Link { a: string; b: string; quest: string; at: number; photo?: string }
export interface FeedItem { id: string; at: number; text: string; kind: 'join' | 'complete' | 'levelup' | 'emperor'; photo?: string }

export type YouEvent =
  | { kind: 'completed'; xpGained: number; leveledUp: boolean; newStage: Stage; quest: string; photo?: string }
  | { kind: 'error'; message: string }

export type Status = 'unjoined' | 'lobby' | 'waiting' | 'quest' | 'ended'

export interface GroupMember { id: string; name: string; color: string; accessory: Accessory; stage: Stage }
export interface HistoryItem { at: number; question: string; photo: string; partners: GroupMember[] }

export interface YouMsg {
  type: 'you'
  phase: Phase; endsAt: number | null
  me: PublicPlayer & { questsDone: number; partnersMet: string[]; history: HistoryItem[] }
  status: Status
  group: null | (Group & { members: GroupMember[] })
  canSkipAt: number | null
  event?: YouEvent
}

export interface WorldMsg {
  type: 'world'
  phase: Phase; endsAt: number | null; now: number
  roundMs: number
  joinUrl: string
  players: PublicPlayer[]
  groups: Group[]
  links: Link[]
  feed: FeedItem[]
  stats: { quests: number; players: number }
}

export const QUESTS: Record<1 | 2 | 3, string[]> = {
  1: [
    'Is a taco a sandwich? Settle it.',
    'Would you rather fight 1 horse-sized penguin or 100 penguin-sized horses?',
    'Is cereal a soup?',
    'Which animal would be the rudest if it could talk?',
    'What would a penguin order at a café?',
    'Is a hot dog a taco?',
    'Which vegetable would win in a fight?',
    'How many ducks could you take on at once? Be honest.',
    'Does a fish know it’s wet?',
    'Which fruit has the worst personality?',
  ],
  2: [
    'You’re a ghost. What’s your one petty haunting?',
    'Pitch a terrible new flavour of tea.',
    'What would be the worst thing to time travel back and say to a caveman?',
    'Your fridge gains sentience. What’s its first complaint?',
    'Invent a sport that should never exist.',
    'You can only communicate in one movie quote forever. Which one?',
    'What do pigeons gossip about?',
    'Rename the days of the week. Go.',
    'What’s the most useless superpower you’d still accept?',
    'Which household object is secretly evil?',
  ],
  3: [
    'Penguins unionise. What are their demands?',
    'You’re the villain in a kids’ movie. What’s your evil plan?',
    'Design the worst possible theme park ride.',
    'In a parallel universe, cats run the world. What’s the first law?',
    'You must replace your hands with an object. Which one?',
    'Write a one-line conspiracy theory about clouds.',
    'You’re a taco. Convince your partner not to eat you.',
    'Invent a holiday and its weirdest tradition.',
    'What would aliens find most confusing about humans?',
    'Your shadow quits. What’s in its resignation letter?',
  ],
}

export const GROUP_COLORS = [
  '#ff3b6b', '#ff8c1a', '#ffd60a', '#32d74b', '#00c7be', '#0a84ff',
  '#5e5ce6', '#bf5af2', '#ff2d92', '#a2845e', '#64d2ff', '#30b0c7',
]
export const GROUP_EMOJIS = ['🐧', '🐟', '🧊', '⭐', '🌈', '🍕', '🎈', '🦄', '🍩', '🚀', '🌵', '🎸']
export const PENGUIN_COLORS = [
  '#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7',
  '#748ffc', '#da77f2', '#f783ac', '#20c997', '#ff922b', '#91a7ff',
]
export const ACCESSORIES: Accessory[] = ['scarf', 'beanie', 'bowtie', 'glasses', 'flower', 'headphones']
const BOT_NAMES = [
  'Waddles', 'Pebble', 'Flipper', 'Snowy', 'Pingu', 'Tux', 'Iceberg', 'Sardine', 'Skipper', 'Frost',
  'Puddle', 'Blizzard', 'Krill', 'Slushie', 'Nugget', 'Mumble', 'Gloria', 'Chilly', 'Popsicle', 'Biscuit',
]

export function stageFor(xp: number): Stage {
  if (xp >= 5) return 'emperor'
  if (xp >= 3) return 'fluffy'
  if (xp >= 2) return 'chick'
  if (xp >= 1) return 'cracked'
  return 'egg'
}

function tierFor(stage: Stage): 1 | 2 | 3 {
  if (stage === 'egg' || stage === 'cracked') return 1
  if (stage === 'chick' || stage === 'fluffy') return 2
  return 3
}

const STAGE_LABEL: Record<Stage, string> = {
  egg: 'an egg', cracked: 'a cracked egg', chick: 'a chick', fluffy: 'a fluffy penguin', emperor: 'an Emperor',
}

interface Player {
  id: string; name: string; xp: number; color: string; accessory: Accessory
  online: boolean; bot: boolean
  groupId: string | null
  queuedAt: number | null
  questsDone: number
  met: Set<string>
  /** Everyone this player has ever been grouped with; never matched again. */
  paired: Set<string>
  doneQuests: Set<string>
  history: HistoryItem[]
}

interface InternalGroup extends Group { autoCompleteAt: number | null }

export interface GameOpts { now?: () => number; rng?: () => number }

export class Game {
  phase: Phase = 'lobby'
  endsAt: number | null = null
  roundMs = QUEST_MS
  players = new Map<string, Player>()
  groups = new Map<string, InternalGroup>()
  links: Link[] = []
  feed: FeedItem[] = []
  questsCompleted = 0

  private now: () => number
  private rng: () => number
  private seq = 0
  private dirty = new Set<string>()
  private events = new Map<string, YouEvent>()
  worldDirty = true

  constructor(opts: GameOpts = {}) {
    this.now = opts.now ?? Date.now
    this.rng = opts.rng ?? Math.random
  }

  // ---------- helpers ----------
  private nextId(prefix: string) { return `${prefix}${++this.seq}` }
  private pick<T>(arr: T[]): T { return arr[Math.floor(this.rng() * arr.length) % arr.length] }
  private markDirty(id: string) { this.dirty.add(id); this.worldDirty = true }
  private event(id: string, ev: YouEvent) { this.events.set(id, ev); this.markDirty(id) }
  private addFeed(text: string, kind: FeedItem['kind'], photo?: string) {
    this.feed.push({ id: this.nextId('f'), at: this.now(), text, kind, ...(photo ? { photo } : {}) })
    if (this.feed.length > FEED_MAX) this.feed.splice(0, this.feed.length - FEED_MAX)
    this.worldDirty = true
  }

  private cleanName(name: unknown): string | null {
    if (typeof name !== 'string') return null
    const n = name.trim().slice(0, 16)
    return n.length ? n : null
  }

  // ---------- player actions ----------
  join(id: string, name?: unknown, opts: { bot?: boolean } = {}): void {
    const existing = this.players.get(id)
    const clean = this.cleanName(name)
    if (existing) {
      if (clean && clean !== existing.name) existing.name = clean
      this.setOnline(id, true)
      this.markDirty(id)
      return
    }
    const p: Player = {
      id, name: clean ?? `Penguin ${this.players.size + 1}`, xp: 0,
      color: this.pick(PENGUIN_COLORS), accessory: this.pick(ACCESSORIES),
      online: true, bot: !!opts.bot,
      groupId: null, queuedAt: this.phase === 'quests' ? this.now() : null,
      questsDone: 0, met: new Set(), paired: new Set(), doneQuests: new Set(), history: [],
    }
    this.players.set(id, p)
    if (!p.bot) this.addFeed(`${p.name} joined the colony`, 'join')
    this.markDirty(id)
  }

  setOnline(id: string, online: boolean): void {
    const p = this.players.get(id)
    if (!p || p.online === online) return
    p.online = online
    if (!online) {
      p.queuedAt = null
      if (p.groupId) this.dissolve(p.groupId)
    } else if (this.phase === 'quests' && !p.groupId) {
      p.queuedAt = this.now()
    }
    this.markDirty(id)
  }

  inActiveGroup(id: string): boolean {
    const p = this.players.get(id)
    return !!(p && p.groupId && this.groups.has(p.groupId) && this.phase === 'quests')
  }

  // Any member submitting a photo completes the whole group (trust-based).
  photo(id: string, photoUrl: string): boolean {
    const p = this.players.get(id)
    if (!p) return false
    const g = p.groupId ? this.groups.get(p.groupId) : undefined
    if (!g || this.phase !== 'quests') {
      this.event(id, { kind: 'error', message: "You're not on an icebreaker right now" })
      return false
    }
    this.completeGroup(g, photoUrl)
    return true
  }

  skip(id: string): void {
    const p = this.players.get(id)
    const g = p?.groupId ? this.groups.get(p.groupId) : undefined
    if (!p || !g) return
    if (this.now() < g.createdAt + SKIP_AFTER_MS) {
      this.event(id, { kind: 'error', message: 'You can skip after 10 seconds' })
      return
    }
    this.dissolve(g.id)
  }

  // ---------- host actions ----------
  start(): void {
    if (this.phase !== 'lobby') return
    const now = this.now()
    this.phase = 'quests'
    this.endsAt = now + this.roundMs
    for (const p of this.players.values()) {
      p.groupId = null
      p.queuedAt = p.online ? now : null
      this.dirty.add(p.id)
    }
    this.worldDirty = true
  }

  end(): void {
    if (this.phase !== 'quests') return
    this.phase = 'finale'
    this.endsAt = null
    this.groups.clear()
    for (const p of this.players.values()) {
      p.groupId = null
      p.queuedAt = null
      this.dirty.add(p.id)
    }
    this.worldDirty = true
  }

  reset(): void {
    this.phase = 'lobby'
    this.endsAt = null
    this.groups.clear()
    this.players.clear()
    this.links = []
    this.feed = []
    this.questsCompleted = 0
    this.dirty.clear()
    this.events.clear()
    this.worldDirty = true
  }

  addBots(count = 40): void {
    const n = Math.max(0, Math.min(200, Math.floor(Number(count) || 0)))
    for (let i = 0; i < n; i++) {
      const id = this.nextId('bot-')
      this.join(id, `${this.pick(BOT_NAMES)} ${id.slice(4)}`, { bot: true })
    }
  }

  /** Round length can only change in the lobby; snapped to 15s steps between 30s and 15min. */
  setRoundLength(ms: number): void {
    if (this.phase !== 'lobby' || !Number.isFinite(ms)) return
    const snapped = Math.round(ms / ROUND_STEP_MS) * ROUND_STEP_MS
    const next = Math.max(ROUND_MIN_MS, Math.min(ROUND_MAX_MS, snapped))
    if (next === this.roundMs) return
    this.roundMs = next
    this.worldDirty = true
  }

  host(action: unknown, count?: unknown): void {
    if (action === 'start') this.start()
    else if (action === 'duration') this.setRoundLength(Number(count))
    else if (action === 'end') this.end()
    else if (action === 'reset') this.reset()
    else if (action === 'bots') this.addBots(count === undefined ? 40 : Number(count))
  }

  // ---------- groups ----------
  private dissolve(groupId: string): void {
    const g = this.groups.get(groupId)
    if (!g) return
    this.groups.delete(groupId)
    const now = this.now()
    for (const m of g.memberIds) {
      const p = this.players.get(m)
      if (!p) continue
      p.groupId = null
      p.queuedAt = p.online && this.phase === 'quests' ? now : null
      this.markDirty(m)
    }
    this.worldDirty = true
  }

  private completeGroup(g: InternalGroup, photo?: string): void {
    const now = this.now()
    const members = g.memberIds.map(m => this.players.get(m)!).filter(Boolean)
    this.groups.delete(g.id)
    this.questsCompleted++
    for (let i = 0; i < members.length; i++)
      for (let j = i + 1; j < members.length; j++)
        this.links.push({ a: members[i].id, b: members[j].id, quest: g.quest, at: now, ...(photo ? { photo } : {}) })
    const names = members.map(m => m.name)
    const who = names.length <= 2 ? names.join(' & ') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`
    this.addFeed(`${who} broke the ice: “${g.quest}”`, 'complete', photo)
    for (const p of members) {
      const before = stageFor(p.xp)
      p.xp += 1
      p.questsDone += 1
      p.doneQuests.add(g.quest)
      for (const o of members) if (o.id !== p.id) p.met.add(o.id)
      if (photo) p.history.push({ at: now, question: g.quest, photo, partners: members.filter(o => o.id !== p.id).map(o => this.member(o)) })
      const after = stageFor(p.xp)
      const leveledUp = after !== before
      if (leveledUp) {
        if (after === 'emperor') this.addFeed(`${p.name} became an Emperor`, 'emperor')
        else this.addFeed(`${p.name} grew into ${STAGE_LABEL[after]}`, 'levelup')
      }
      p.groupId = null
      p.queuedAt = p.online ? now : null
      this.event(p.id, { kind: 'completed', xpGained: 1, leveledUp, newStage: after, quest: g.quest, ...(photo ? { photo } : {}) })
    }
  }

  private createGroup(members: Player[]): InternalGroup {
    const now = this.now()
    const minStage = members.map(m => stageFor(m.xp)).reduce((a, b) => (STAGE_XP[a] <= STAGE_XP[b] ? a : b))
    const tier = tierFor(minStage)
    const fresh = QUESTS[tier].filter(q => !members.some(m => m.doneQuests.has(q)))
    const quest = this.pick(fresh.length ? fresh : QUESTS[tier])
    const active = [...this.groups.values()]
    const freeColors = GROUP_COLORS.filter(c => !active.some(g => g.color === c))
    const freeEmojis = GROUP_EMOJIS.filter(e => !active.some(g => g.emoji === e))
    const g: InternalGroup = {
      id: this.nextId('g'), memberIds: members.map(m => m.id), quest, tier,
      color: this.pick(freeColors.length ? freeColors : GROUP_COLORS),
      emoji: this.pick(freeEmojis.length ? freeEmojis : GROUP_EMOJIS),
      createdAt: now,
      autoCompleteAt: members.every(m => m.bot) ? now + 6000 + Math.floor(this.rng() * 12000) : null,
    }
    this.groups.set(g.id, g)
    for (const m of members) {
      m.groupId = g.id
      m.queuedAt = null
      for (const o of members) if (o !== m) m.paired.add(o.id)
      this.markDirty(m.id)
    }
    return g
  }

  // ---------- tick ----------
  tick(now: number = this.now()): void {
    if (this.phase !== 'quests') return
    if (this.endsAt !== null && now >= this.endsAt) {
      this.end()
      return
    }
    for (const g of [...this.groups.values()])
      if (g.autoCompleteAt !== null && now >= g.autoCompleteAt)
        this.completeGroup(g, `/shared/demo-photo.svg?shot=${g.id}`)
    this.pairPool(now, false)
    this.pairPool(now, true)
  }

  private pairPool(now: number, bots: boolean): void {
    const queue = [...this.players.values()]
      .filter(p => p.bot === bots && p.online && !p.groupId && p.queuedAt !== null)
      .sort((a, b) => a.queuedAt! - b.queuedAt!)
    const taken = new Set<string>()
    for (const a of queue) {
      if (taken.has(a.id)) continue
      const candidates = queue.filter(b => b !== a && !taken.has(b.id))
      let partner = candidates.find(b => !a.paired.has(b.id))
      if (!partner) continue
      taken.add(a.id); taken.add(partner.id)
      this.createGroup([a, partner])
    }
    const left = queue.filter(p => !taken.has(p.id))
    for (const p of left) {
      if (now - p.queuedAt! <= TRIO_AFTER_MS) continue
      const newest = [...this.groups.values()]
        .filter(g => g.memberIds.length < 3
          && g.memberIds.every(m => this.players.get(m)?.bot === bots && !p.paired.has(m)))
        .sort((x, y) => y.createdAt - x.createdAt)[0]
      if (newest) {
        for (const m of newest.memberIds) {
          p.paired.add(m)
          this.players.get(m)?.paired.add(p.id)
        }
        newest.memberIds.push(p.id)
        p.groupId = newest.id
        p.queuedAt = null
        for (const m of newest.memberIds) this.markDirty(m)
      }
    }
  }

  // ---------- snapshots ----------
  drain(): { dirty: string[]; events: Map<string, YouEvent> } {
    const out = { dirty: [...this.dirty], events: this.events }
    this.dirty = new Set()
    this.events = new Map()
    return out
  }

  private pub(p: Player): PublicPlayer {
    return {
      id: p.id, name: p.name, xp: p.xp, stage: stageFor(p.xp), color: p.color,
      accessory: p.accessory, groupId: p.groupId, online: p.online, bot: p.bot,
    }
  }

  private member(m: Player): GroupMember {
    return { id: m.id, name: m.name, color: m.color, accessory: m.accessory, stage: stageFor(m.xp) }
  }

  private pubGroup(g: InternalGroup): Group {
    return { id: g.id, memberIds: [...g.memberIds], quest: g.quest, tier: g.tier, color: g.color, emoji: g.emoji, createdAt: g.createdAt }
  }

  statusFor(id: string): Status {
    const p = this.players.get(id)
    if (!p) return 'unjoined'
    if (this.phase === 'lobby') return 'lobby'
    if (this.phase === 'finale') return 'ended'
    return p.groupId ? 'quest' : 'waiting'
  }

  youFor(id: string, event?: YouEvent): YouMsg {
    const p = this.players.get(id)
    const base = { type: 'you' as const, phase: this.phase, endsAt: this.endsAt }
    if (!p) {
      return {
        ...base, status: 'unjoined', group: null, canSkipAt: null,
        me: { id, name: '', xp: 0, stage: 'egg', color: PENGUIN_COLORS[0], accessory: 'scarf', groupId: null, online: true, bot: false, questsDone: 0, partnersMet: [], history: [] },
        ...(event ? { event } : {}),
      }
    }
    const g = p.groupId ? this.groups.get(p.groupId) : undefined
    return {
      ...base,
      status: this.statusFor(id),
      me: {
        ...this.pub(p), questsDone: p.questsDone, history: p.history,
        partnersMet: [...p.met].map(m => this.players.get(m)?.name).filter((n): n is string => !!n),
      },
      group: g ? {
        ...this.pubGroup(g),
        members: g.memberIds.map(m => this.players.get(m)!).filter(Boolean).map(m => this.member(m)),
      } : null,
      canSkipAt: g ? g.createdAt + SKIP_AFTER_MS : null,
      ...(event ? { event } : {}),
    }
  }

  world(joinUrl: string): WorldMsg {
    return {
      type: 'world', phase: this.phase, endsAt: this.endsAt, now: this.now(), roundMs: this.roundMs, joinUrl,
      players: [...this.players.values()].map(p => this.pub(p)),
      groups: [...this.groups.values()].map(g => this.pubGroup(g)),
      links: [...this.links],
      feed: [...this.feed],
      stats: { quests: this.questsCompleted, players: this.players.size },
    }
  }
}
