import { Game } from './game'

type Role = 'player' | 'screen'
interface Conn { ws: WebSocket; role: Role; id: string | null }

const TICK_MS = 500
const WORLD_MIN_MS = 200

export class Room implements DurableObject {
  private game = new Game()
  private conns = new Set<Conn>()
  private joinUrl = ''
  private interval: ReturnType<typeof setInterval> | null = null
  private lastWorld = 0
  private worldTimer: ReturnType<typeof setTimeout> | null = null

  constructor(_state: DurableObjectState, _env: unknown) {}

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('Expected websocket', { status: 426 })
    const url = new URL(request.url)
    this.joinUrl = joinUrlFor(request)
    const role: Role = url.searchParams.get('role') === 'screen' ? 'screen' : 'player'
    const id = role === 'player' ? (url.searchParams.get('id') || '').slice(0, 64) || null : null
    if (role === 'player' && !id) return new Response('Missing id', { status: 400 })

    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    server.accept()
    const conn: Conn = { ws: server, role, id }
    this.conns.add(conn)
    this.ensureTicking()

    server.addEventListener('message', ev => {
      try { this.onMessage(conn, ev.data) } catch (e) { console.error('message error', e) }
    })
    const onClose = () => {
      if (!this.conns.delete(conn)) return
      if (conn.role === 'player' && conn.id && !this.socketsFor(conn.id).length) this.game.setOnline(conn.id, false)
      this.flush()
      if (!this.conns.size && this.interval) { clearInterval(this.interval); this.interval = null }
    }
    server.addEventListener('close', onClose)
    server.addEventListener('error', onClose)

    if (role === 'player' && id) {
      this.game.setOnline(id, true)
      this.send(server, this.game.youFor(id))
    } else {
      this.send(server, this.game.world(this.joinUrl))
    }
    this.flush()
    return new Response(null, { status: 101, webSocket: client })
  }

  private onMessage(conn: Conn, data: unknown) {
    if (typeof data !== 'string') return
    let msg: any
    try { msg = JSON.parse(data) } catch { return }
    if (!msg || typeof msg !== 'object') return
    if (conn.role === 'player' && conn.id) {
      if (msg.type === 'join') this.game.join(conn.id, msg.name)
      else if (msg.type === 'complete') this.game.complete(conn.id, msg.code)
      else if (msg.type === 'skip') this.game.skip(conn.id)
    } else if (conn.role === 'screen' && msg.type === 'host') {
      this.game.host(msg.action, msg.count)
      this.game.tick()
    }
    this.flush()
  }

  private ensureTicking() {
    if (this.interval) return
    this.interval = setInterval(() => {
      try { this.game.tick(); this.flush() } catch (e) { console.error('tick error', e) }
    }, TICK_MS)
  }

  private socketsFor(id: string) {
    return [...this.conns].filter(c => c.role === 'player' && c.id === id).map(c => c.ws)
  }

  private send(ws: WebSocket, msg: unknown) {
    try { ws.send(JSON.stringify(msg)) } catch { /* closed */ }
  }

  private flush() {
    const { dirty, events } = this.game.drain()
    for (const id of dirty) {
      const sockets = this.socketsFor(id)
      if (!sockets.length) continue
      const payload = JSON.stringify(this.game.youFor(id, events.get(id)))
      for (const ws of sockets) { try { ws.send(payload) } catch { /* closed */ } }
    }
    if (!this.game.worldDirty) return
    const wait = this.lastWorld + WORLD_MIN_MS - Date.now()
    if (wait > 0) {
      if (!this.worldTimer) this.worldTimer = setTimeout(() => { this.worldTimer = null; this.flush() }, wait)
      return
    }
    this.game.worldDirty = false
    this.lastWorld = Date.now()
    const screens = [...this.conns].filter(c => c.role === 'screen')
    if (!screens.length) return
    const payload = JSON.stringify(this.game.world(this.joinUrl))
    for (const c of screens) { try { c.ws.send(payload) } catch { /* closed */ } }
  }
}

export function joinUrlFor(request: Request): string {
  const url = new URL(request.url)
  const h = request.headers
  const proto = (h.get('X-Forwarded-Proto') || url.protocol.replace(':', '')).split(',')[0].trim()
  const host = (h.get('X-Forwarded-Host') || h.get('Host') || url.host).split(',')[0].trim()
  return `${proto}://${host}/`
}
