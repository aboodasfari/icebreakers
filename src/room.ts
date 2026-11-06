import { Game } from './game'

type Role = 'player' | 'screen'
interface Conn { ws: WebSocket; role: Role; id: string | null }

const TICK_MS = 500
const WORLD_MIN_MS = 200
const PHOTO_MAX_BYTES = 150 * 1024
const PHOTO_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/

export class Room implements DurableObject {
  private game = new Game()
  private conns = new Set<Conn>()
  private joinUrl = ''
  private interval: ReturnType<typeof setInterval> | null = null
  private lastWorld = 0
  private worldTimer: ReturnType<typeof setTimeout> | null = null
  private photos = new Map<string, { bytes: Uint8Array; type: string }>()
  private photoSeq = 0

  constructor(_state: DurableObjectState, _env: unknown) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/photo/')) return this.servePhoto(url)
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('Expected websocket', { status: 426 })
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
      else if (msg.type === 'photo') this.onPhoto(conn.id, msg.data)
      else if (msg.type === 'skip') this.game.skip(conn.id)
    } else if (conn.role === 'screen' && msg.type === 'host') {
      this.game.host(msg.action, msg.count)
      if (msg.action === 'reset') this.onReset()
      this.game.tick()
    }
    this.flush()
  }

  private onPhoto(id: string, data: unknown) {
    if (!this.game.inActiveGroup(id)) { this.game.photo(id, ''); return }
    const m = typeof data === 'string' ? PHOTO_RE.exec(data) : null
    if (!m || m[2].length > Math.ceil(PHOTO_MAX_BYTES / 3) * 4 + 4) return this.sendError(id, 'That photo is too big or not an image')
    let bytes: Uint8Array
    try { bytes = Uint8Array.from(atob(m[2]), c => c.charCodeAt(0)) } catch { return this.sendError(id, 'Could not read that photo') }
    if (bytes.length > PHOTO_MAX_BYTES) return this.sendError(id, 'That photo is too big')
    const photoId = `p${++this.photoSeq}${Math.random().toString(36).slice(2, 8)}`
    this.photos.set(photoId, { bytes, type: m[1] })
    this.game.photo(id, `/photo/${photoId}?room=main`)
  }

  private sendError(id: string, message: string) {
    for (const ws of this.socketsFor(id)) this.send(ws, this.game.youFor(id, { kind: 'error', message }))
  }

  private onReset() {
    this.photos.clear()
    for (const c of this.conns) {
      if (c.role !== 'player' || !c.id) continue
      this.send(c.ws, { type: 'reset' })
      this.send(c.ws, this.game.youFor(c.id))
    }
  }

  private servePhoto(url: URL): Response {
    const photo = this.photos.get(url.pathname.slice('/photo/'.length))
    if (!photo) return new Response('Not found', { status: 404 })
    return new Response(photo.bytes, {
      headers: { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=3600' },
    })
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
