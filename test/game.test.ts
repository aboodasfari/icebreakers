import { describe, it, expect, beforeEach } from 'vitest'
import { Game, stageFor, QUESTS } from '../src/game'

let t = 0
let game: Game
const tick = (ms = 500) => { t += ms; game.tick(t) }

function seeded(seed = 1) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646 }
}

beforeEach(() => {
  t = 1_000_000
  game = new Game({ now: () => t, rng: seeded(42) })
})

function startWith(...ids: string[]) {
  ids.forEach(id => game.join(id, id))
  game.start()
}

function groupOf(id: string) {
  const g = game.players.get(id)!.groupId
  return g ? game.groups.get(g)! : null
}

describe('pairing', () => {
  it('pairs FIFO', () => {
    startWith('a', 'b')
    game.join('c', 'c'); t += 10; game.join('d', 'd')
    // a,b queued at start; c,d joined later
    tick()
    expect(groupOf('a')!.memberIds.sort()).toEqual(['a', 'b'])
    expect(groupOf('c')!.memberIds.sort()).toEqual(['c', 'd'])
    expect(game.youFor('a').status).toBe('quest')
    expect(game.youFor('a').group!.members.map(m => m.name).sort()).toEqual(['a', 'b'])
  })

  it('never re-pairs the same people, even after waiting', () => {
    startWith('a', 'b')
    tick()
    game.photo('a', '/photo/x')
    tick(60_000)
    expect(groupOf('a')).toBeNull()
    expect(groupOf('b')).toBeNull()
    expect(game.youFor('a').status).toBe('waiting')
  })

  it('a skipped partner is not matched again', () => {
    startWith('a', 'b')
    tick()
    tick(11_000)
    game.skip('a')
    tick(30_000)
    expect(groupOf('a')).toBeNull()
  })

  it('trio never adds someone to a group with a past partner', () => {
    startWith('a', 'b')
    tick()
    game.photo('a', '/photo/x')
    game.join('c', 'c'); game.join('d', 'd')
    tick()
    for (const g of game.groups.values()) {
      const ids = g.memberIds
      expect(ids.includes('a') && ids.includes('b')).toBe(false)
    }
    tick(10_000)
    for (const g of game.groups.values()) {
      const ids = g.memberIds
      expect(ids.includes('a') && ids.includes('b')).toBe(false)
    }
  })

  it('prefers new partners over repeats', () => {
    startWith('a', 'b')
    tick()
    game.photo('a', '/photo/x')
    game.join('c', 'c')
    tick()
    expect(groupOf('a')!.memberIds.sort()).toEqual(['a', 'c'])
    expect(game.youFor('b').status).toBe('waiting')
  })

  it('forms a trio after a lone player waits 4s', () => {
    startWith('a', 'b', 'c')
    tick()
    expect(groupOf('c')).toBeNull()
    tick(3000)
    expect(groupOf('c')).toBeNull()
    tick(1000)
    expect(groupOf('c')!.memberIds.length).toBe(3)
  })

  it('trio: existing pair members are notified and see all members', () => {
    startWith('a', 'b', 'c')
    tick()
    game.drain()
    tick(4500)
    const { dirty } = game.drain()
    expect(dirty.sort()).toEqual(['a', 'b', 'c'])
    for (const id of ['a', 'b', 'c'])
      expect(game.youFor(id).group!.members.map(m => m.name).sort()).toEqual(['a', 'b', 'c'])
  })

  it('never pairs humans with bots', () => {
    startWith('a')
    game.addBots(3)
    tick(10_000)
    expect(groupOf('a')).toBeNull()
    for (const g of game.groups.values())
      expect(g.memberIds.every(m => game.players.get(m)!.bot)).toBe(true)
  })

  it('bots auto-complete with a sample photo in the same links, feed, and history as real photos', () => {
    game.addBots(2)
    game.start()
    tick()
    expect(game.groups.size).toBe(1)
    tick(18_500)
    expect(game.questsCompleted).toBe(1)
    const photo = game.links[0].photo
    expect(photo).toMatch(/^\/shared\/demo-photo\.svg\?shot=g/)
    expect(game.feed.find(f => f.kind === 'complete')!.photo).toBe(photo)
    for (const p of game.players.values()) {
      expect(game.youFor(p.id).me.history[0].photo).toBe(photo)
    }
    const { events } = game.drain()
    expect(events.size).toBe(2)
    expect([...events.values()].every(e => e.kind === 'completed' && e.photo === photo)).toBe(true)
  })

  it('gives each bot photo its own URL and clears the album on reset', () => {
    game.addBots(4)
    game.start()
    tick()
    tick(18_500)
    const photos = game.links.map(l => l.photo)
    expect(photos).toHaveLength(2)
    expect(new Set(photos).size).toBe(2)
    game.reset()
    expect(game.links).toEqual([])
    expect(game.feed).toEqual([])
    expect(game.players.size).toBe(0)
  })

  it('gives unique group colours and avoids quests members have done', () => {
    startWith('a', 'b', 'c', 'd', 'e', 'f')
    tick()
    const colors = [...game.groups.values()].map(g => g.color)
    expect(new Set(colors).size).toBe(colors.length)
    const g = groupOf('a')!
    game.photo('a', '/photo/x')
    tick(6000)
    expect(groupOf('a')!.quest).not.toBe(g.quest)
  })
})

describe('completion', () => {
  it('photo outside a group -> error event, no XP', () => {
    startWith('a')
    tick()
    game.drain()
    expect(game.inActiveGroup('a')).toBe(false)
    expect(game.photo('a', '/photo/x')).toBe(false)
    const { dirty, events } = game.drain()
    expect(dirty).toContain('a')
    expect(events.get('a')!.kind).toBe('error')
    expect(game.players.get('a')!.xp).toBe(0)
  })

  it('awards XP to all members, links, and events', () => {
    startWith('a', 'b', 'c')
    tick(); tick(4500)
    const g = groupOf('c')!
    expect(g.memberIds.length).toBe(3)
    game.drain()
    const other = g.memberIds.find(m => m !== 'c')!
    game.photo('c', '/photo/p1?room=main')
    for (const m of g.memberIds) {
      expect(game.players.get(m)!.xp).toBe(1)
      expect(game.players.get(m)!.questsDone).toBe(1)
    }
    expect(game.links.length).toBe(3)
    const { events } = game.drain()
    expect(events.get(other)).toMatchObject({ kind: 'completed', xpGained: 1, leveledUp: true, newStage: 'cracked' })
    expect(game.world('x').feed.some(f => f.kind === 'complete')).toBe(true)
    expect(game.youFor('c').me.partnersMet.length).toBe(2)
    expect(game.youFor('c').status).toBe('waiting')
    const h = game.youFor('c').me.history
    expect(h.length).toBe(1)
    expect(h[0]).toMatchObject({ question: g.quest, photo: '/photo/p1?room=main' })
    expect(h[0].partners.map(p => p.id).sort()).toEqual(g.memberIds.filter(m => m !== 'c').sort())
    expect(game.links.every(l => l.photo === '/photo/p1?room=main')).toBe(true)
    expect(game.world('x').feed.find(f => f.kind === 'complete')!.photo).toBe('/photo/p1?room=main')
  })

  it('stage thresholds 0/1/2/3/5', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(stageFor)).toEqual(['egg', 'cracked', 'chick', 'fluffy', 'fluffy', 'emperor', 'emperor'])
  })

  it('emperor feed + tier 3 quests', () => {
    startWith('a', 'b')
    game.players.get('a')!.xp = 4
    game.players.get('b')!.xp = 4
    tick()
    game.photo('a', '/photo/x')
    expect(game.feed.filter(f => f.kind === 'emperor').length).toBe(2)
    game.join('c', 'c')
    game.players.get('c')!.xp = 5
    tick()
    expect(groupOf('a')!.tier).toBe(3)
    expect(QUESTS[3]).toContain(groupOf('a')!.quest)
  })
})

describe('skip & disconnect', () => {
  it('skip only after 10s', () => {
    startWith('a', 'b')
    tick()
    game.drain()
    game.skip('a')
    expect(game.drain().events.get('a')!.kind).toBe('error')
    expect(groupOf('a')).not.toBeNull()
    t += 10_000
    game.skip('a')
    expect(groupOf('a')).toBeNull()
    expect(groupOf('b')).toBeNull()
    expect(game.players.get('a')!.xp).toBe(0)
  })

  it('disconnect dissolves group and re-queues others', () => {
    startWith('a', 'b', 'c')
    tick()
    const partner = groupOf('a')!.memberIds.find(m => m !== 'a')!
    game.setOnline('a', false)
    expect(groupOf(partner)).toBeNull()
    expect(game.youFor(partner).status).toBe('waiting')
    tick()
    expect(groupOf('a')).toBeNull()
    expect(groupOf(partner)).not.toBeNull()
  })

  it('reconnect keeps identity', () => {
    startWith('a', 'b')
    tick()
    game.photo('a', '/photo/x')
    game.setOnline('a', false)
    game.join('a', 'a')
    expect(game.players.get('a')!.online).toBe(true)
    expect(game.players.get('a')!.xp).toBe(1)
    expect(game.players.size).toBe(2)
  })

  it('unknown id is unjoined', () => {
    expect(game.youFor('zzz').status).toBe('unjoined')
  })
})

describe('phases', () => {
  it('host sets round length in the lobby only, snapped and clamped', () => {
    game.host('duration', 182_000)
    expect(game.roundMs).toBe(180_000)
    expect(game.world('').roundMs).toBe(180_000)
    game.host('duration', 1_000)
    expect(game.roundMs).toBe(30_000)
    game.host('duration', 'nope')
    expect(game.roundMs).toBe(30_000)
    game.host('duration', 99 * 60_000)
    expect(game.roundMs).toBe(15 * 60_000)
    game.start()
    expect(game.endsAt).toBe(t + 15 * 60_000)
    game.host('duration', 60_000)
    expect(game.roundMs).toBe(15 * 60_000)
    game.reset()
    expect(game.roundMs).toBe(15 * 60_000)
  })

  it('start/end/reset', () => {
    game.join('a', '  Alice  ')
    expect(game.players.get('a')!.name).toBe('Alice')
    expect(game.youFor('a').status).toBe('lobby')
    game.end()
    expect(game.phase).toBe('lobby')
    game.start()
    expect(game.phase).toBe('quests')
    expect(game.endsAt).toBe(t + 5 * 60_000)
    expect(game.youFor('a').status).toBe('waiting')
    game.end()
    expect(game.phase).toBe('finale')
    expect(game.youFor('a').status).toBe('ended')
    game.addBots(2)
    game.reset()
    expect(game.phase).toBe('lobby')
    expect(game.players.size).toBe(0)
    expect(game.youFor('a').status).toBe('unjoined')
    expect(game.links.length).toBe(0)
  })

  it('times out to finale after 5 min and dissolves groups', () => {
    startWith('a', 'b')
    tick()
    expect(game.groups.size).toBe(1)
    t += 5 * 60_000
    game.tick(t)
    expect(game.phase).toBe('finale')
    expect(game.groups.size).toBe(0)
    expect(game.youFor('a').status).toBe('ended')
  })

  it('default names and name trimming', () => {
    game.join('a', '   ')
    expect(game.players.get('a')!.name).toBe('Penguin 1')
    game.join('b', 'x'.repeat(40))
    expect(game.players.get('b')!.name.length).toBe(16)
  })
})
