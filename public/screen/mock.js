// Local world simulator for ?mock=lobby|quests|finale&n=60 (no server needed).
const NAMES = ['Sam', 'Priya', 'Alex', 'Mo', 'Jun', 'Ana', 'Leo', 'Zara', 'Kai', 'Ivy', 'Noah', 'Mia', 'Omar', 'Tess', 'Ravi', 'Luca', 'Nina', 'Ezra', 'Yuki', 'Ben', 'Aisha', 'Finn', 'Gus', 'Hana', 'Ida', 'Jo', 'Kofi', 'Lena', 'Max', 'Nora', 'Oli', 'Pia', 'Quinn', 'Rosa', 'Sol', 'Theo', 'Uma', 'Vik', 'Wren', 'Xan', 'Yara', 'Zed', 'Abdul', 'Bea', 'Cleo', 'Dev', 'Elif', 'Fern']
const COLORS = ['#ff8a3d', '#5cf2b0', '#a77bff', '#ff6fae', '#ffd34d', '#4fc3ff', '#ff5d5d', '#7be36b']
const ACC = ['scarf', 'beanie', 'bowtie', 'glasses', 'flower', 'headphones']
const GCOL = ['#ff5d73', '#ffb020', '#36e0a0', '#3fa9ff', '#b56bff', '#ff7ad9', '#f2f24a', '#3ff0f0', '#ff8f40', '#8cff5a']
const GEMO = ['🐧', '🌮', '🍵', '🧊', '🐟', '⭐', '🎩', '🌈', '🍕', '🎈']
const QUESTS = ['Invent a secret handshake', 'Find one thing you have in common', 'Agree on the best taco filling', 'Name a band you’d start together', 'Do your best penguin waddle', 'Tell each other your go-to tea order']
const stageFor = (xp) => xp >= 5 ? 'emperor' : xp >= 3 ? 'fluffy' : xp >= 2 ? 'chick' : xp >= 1 ? 'cracked' : 'egg'
const pick = (a) => a[Math.floor(Math.random() * a.length)]

export function createMock(mode, n, onWorld) {
  const w = { type: 'world', phase: 'lobby', endsAt: null, now: Date.now(), joinUrl: location.origin + '/', players: [], groups: [], links: [], feed: [], stats: { quests: 0, players: 0 } }
  let seq = 0, gseq = 0
  const feed = (text, kind) => { w.feed.push({ id: 'f' + seq++, at: Date.now(), text, kind }); if (w.feed.length > 30) w.feed.shift() }
  const addPlayer = (xp = 0, bot = false) => {
    const i = w.players.length
    const name = NAMES[i % NAMES.length] + (i >= NAMES.length ? ' ' + Math.floor(i / NAMES.length + 1) : '')
    w.players.push({ id: 'p' + i, name, xp, stage: stageFor(xp), color: COLORS[i % COLORS.length], accessory: ACC[i % ACC.length], groupId: null, online: true, bot, waitedAt: Date.now() })
    feed(`${name} hatched 🥚`, 'join')
  }
  const met = new Set()
  const complete = (g) => {
    const mem = g.memberIds.map(id => w.players.find(p => p.id === id))
    for (let i = 0; i < mem.length; i++) for (let j = i + 1; j < mem.length; j++) {
      const k = [mem[i].id, mem[j].id].sort().join('|')
      if (!met.has(k)) { met.add(k); w.links.push({ a: mem[i].id, b: mem[j].id, quest: g.quest, at: Date.now() }) }
    }
    feed(`${mem.map(m => m.name).join(' & ')} completed “${g.quest}”`, 'complete')
    for (const m of mem) {
      const before = m.stage
      m.xp++; m.stage = stageFor(m.xp); m.groupId = null; m.waitedAt = Date.now()
      if (m.stage !== before) feed(m.stage === 'emperor' ? `${m.name} became an Emperor 👑` : `${m.name} grew into a ${m.stage}!`, m.stage === 'emperor' ? 'emperor' : 'levelup')
    }
    w.stats.quests++
    w.groups = w.groups.filter(x => x !== g)
  }
  const tick = () => {
    const now = Date.now()
    if (w.phase === 'lobby' && mode === 'lobby' && w.players.length < n && Math.random() < 0.5) addPlayer()
    if (w.phase === 'quests') {
      for (const g of [...w.groups]) if (now > g.doneAt) complete(g)
      const waiting = w.players.filter(p => !p.groupId && now - p.waitedAt > 2500)
      const usedC = new Set(w.groups.map(g => g.color))
      while (waiting.length >= 2 && Math.random() < 0.7) {
        const a = waiting.splice(Math.floor(Math.random() * waiting.length), 1)[0]
        const b = waiting.splice(Math.floor(Math.random() * waiting.length), 1)[0]
        const ids = [a, b]
        if (waiting.length && Math.random() < 0.15) ids.push(waiting.shift())
        const ci = GCOL.findIndex(c => !usedC.has(c))
        const color = ci >= 0 ? GCOL[ci] : pick(GCOL); usedC.add(color)
        const g = { id: 'g' + gseq++, memberIds: ids.map(p => p.id), quest: pick(QUESTS), tier: 1, color, emoji: GEMO[(ci >= 0 ? ci : gseq) % GEMO.length], createdAt: now, doneAt: now + 3000 + Math.random() * 7000 }
        ids.forEach(p => p.groupId = g.id)
        w.groups.push(g)
      }
      if (w.endsAt && now > w.endsAt) host('end')
      if (Math.random() < 0.01 && w.players.length < n + 10) addPlayer()
    }
    w.now = now
    w.stats.players = w.players.length
    onWorld(JSON.parse(JSON.stringify(w)))
  }
  function host(action, count = 40) {
    if (action === 'start' && w.phase === 'lobby') { w.phase = 'quests'; w.endsAt = Date.now() + 180000; w.players.forEach(p => p.waitedAt = Date.now()) }
    else if (action === 'end' && w.phase === 'quests') { w.phase = 'finale'; w.endsAt = null; w.groups = []; w.players.forEach(p => p.groupId = null) }
    else if (action === 'reset') { w.phase = 'lobby'; w.endsAt = null; w.groups = []; w.links = []; met.clear(); w.stats.quests = 0; w.players.forEach(p => { p.xp = 0; p.stage = 'egg'; p.groupId = null }) }
    else if (action === 'bots') for (let i = 0; i < count; i++) addPlayer(0, true)
    tick()
  }
  if (mode !== 'lobby') {
    for (let i = 0; i < n; i++) addPlayer(mode === 'finale' ? Math.floor(Math.random() * 6) : Math.floor(Math.random() * 3))
    if (mode === 'finale') {
      w.players[3].xp = 9; w.players[3].stage = 'emperor'; w.players[11].xp = 8; w.players[11].stage = 'emperor'; w.players[20].xp = 7; w.players[20].stage = 'emperor'
      for (let i = 0; i < n * 2.3; i++) {
        const a = pick(w.players), b = pick(w.players)
        const k = [a.id, b.id].sort().join('|')
        if (a !== b && !met.has(k)) { met.add(k); w.links.push({ a: a.id, b: b.id, quest: 'x', at: 0 }) }
      }
      w.stats.quests = w.links.length
    }
    w.phase = 'lobby'
  } else {
    for (let i = 0; i < 4; i++) addPlayer()
  }
  tick()
  if (mode === 'quests') setTimeout(() => host('start'), 300)
  if (mode === 'finale') setTimeout(() => { w.phase = 'quests'; w.endsAt = Date.now() + 1000; tick() }, 50)
  setInterval(tick, 200)
  return { host }
}
