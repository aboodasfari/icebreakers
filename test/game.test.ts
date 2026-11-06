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

  it('avoids repeats, falls back after 5s', () => {
    startWith('a', 'b')
    tick()
    const g = groupOf('a')!
    game.complete('a', game.players.get('b')!.code)
    expect(groupOf('a')).toBeNull()
    tick()
    expect(groupOf('a')).toBeNull()
    tick(4000)
    expect(groupOf('a')).toBeNull()
    tick(1000)
    expect(groupOf('a')!.memberIds.sort()).toEqual(['a', 'b'])
    expect(g.id).not.toBe(groupOf('a')!.id)
  })

  it('prefers new partners over repeats', () => {
    startWith('a', 'b')
    tick()
    game.complete('a', game.players.get('b')!.code)
    game.join('c', 'c')
    tick()
    expect(groupOf('a')!.memberIds.sort()).toEqual(['a', 'c'])
    expect(game.youFor('b').status).toBe('waiting')
  })

  it('forms a trio after a lone player waits 8s', () => {
    startWith('a', 'b', 'c')
    tick()
    expect(groupOf('c')).toBeNull()
    tick(7000)
    expect(groupOf('c')).toBeNull()
    tick(1000)
    expect(groupOf('c')!.memberIds.length).toBe(3)
  })

  it('never pairs humans with bots', () => {
    startWith('a')
    game.addBots(3)
    tick(10_000)
    expect(groupOf('a')).toBeNull()
    for (const g of game.groups.values())
      expect(g.memberIds.every(m => game.players.get(m)!.bot)).toBe(true)
  })

  it('bots auto-complete', () => {
    game.addBots(2)
    game.start()
    tick()
    expect(game.groups.size).toBe(1)
    tick(18_500)
    expect(game.questsCompleted).toBeGreaterThanOrEqual(1)
    expect(game.links.length).toBeGreaterThanOrEqual(1)
  })

  it('gives unique group colours and avoids quests members have done', () => {
    startWith('a', 'b', 'c', 'd', 'e', 'f')
    tick()
    const colors = [...game.groups.values()].map(g => g.color)
    expect(new Set(colors).size).toBe(colors.length)
    const g = groupOf('a')!
    game.complete('a', game.players.get(g.memberIds.find(m => m !== 'a')!)!.code)
    tick(6000)
    expect(groupOf('a')!.quest).not.toBe(g.quest)
  })
})

describe('completion', () => {
  it('wrong code -> error event, no XP', () => {
    startWith('a', 'b')
    tick()
    game.drain()
    const bad = game.players.get('a')!.code
    game.complete('a', bad)
    const { dirty, events } = game.drain()
    expect(dirty).toContain('a')
    expect(events.get('a')!.kind).toBe('error')
    expect(game.players.get('a')!.xp).toBe(0)
    expect(groupOf('a')).not.toBeNull()
  })

  it('awards XP to all members, links, and events', () => {
    startWith('a', 'b', 'c')
    tick(); tick(8000)
    const g = groupOf('c')!
    expect(g.memberIds.length).toBe(3)
    game.drain()
    const other = g.memberIds.find(m => m !== 'c')!
    game.complete('c', game.players.get(other)!.code)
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
  })

  it('stage thresholds 0/1/2/3/5', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(stageFor)).toEqual(['egg', 'cracked', 'chick', 'fluffy', 'fluffy', 'emperor', 'emperor'])
  })

  it('emperor feed + tier 3 quests', () => {
    startWith('a', 'b')
    game.players.get('a')!.xp = 4
    game.players.get('b')!.xp = 4
    tick()
    game.complete('a', game.players.get('b')!.code)
    expect(game.feed.filter(f => f.kind === 'emperor').length).toBe(2)
    tick(6000)
    expect(groupOf('a')!.tier).toBe(3)
    expect(QUESTS[3]).toContain(groupOf('a')!.quest)
  })
})

describe('skip & disconnect', () => {
  it('skip only after 20s', () => {
    startWith('a', 'b')
    tick()
    game.drain()
    game.skip('a')
    expect(game.drain().events.get('a')!.kind).toBe('error')
    expect(groupOf('a')).not.toBeNull()
    t += 20_000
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
    game.complete('a', game.players.get('b')!.code)
    const code = game.players.get('a')!.code
    game.setOnline('a', false)
    game.join('a', 'a')
    expect(game.players.get('a')!.online).toBe(true)
    expect(game.players.get('a')!.xp).toBe(1)
    expect(game.players.get('a')!.code).toEqual(code)
    expect(game.players.size).toBe(2)
  })

  it('unknown id is unjoined; codes unique', () => {
    expect(game.youFor('zzz').status).toBe('unjoined')
    game.addBots(100)
    const codes = new Set([...game.players.values()].map(p => p.code.join(',')))
    expect(codes.size).toBe(100)
  })
})

describe('phases', () => {
  it('start/end/reset', () => {
    game.join('a', '  Alice  ')
    expect(game.players.get('a')!.name).toBe('Alice')
    expect(game.youFor('a').status).toBe('lobby')
    game.end()
    expect(game.phase).toBe('lobby')
    game.start()
    expect(game.phase).toBe('quests')
    expect(game.endsAt).toBe(t + 180_000)
    expect(game.youFor('a').status).toBe('waiting')
    game.end()
    expect(game.phase).toBe('finale')
    expect(game.youFor('a').status).toBe('ended')
    game.addBots(2)
    game.reset()
    expect(game.phase).toBe('lobby')
    expect(game.players.size).toBe(1)
    expect(game.links.length).toBe(0)
  })

  it('times out to finale after 180s and dissolves groups', () => {
    startWith('a', 'b')
    tick()
    expect(game.groups.size).toBe(1)
    t += 180_000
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
