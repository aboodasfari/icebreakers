export { Room } from './room'

interface Env {
  ROOM: DurableObjectNamespace
  ASSETS: Fetcher
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/photo/')) {
      const room = (url.searchParams.get('room') || 'main').slice(0, 32)
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request)
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
        return new Response('Expected websocket', { status: 426 })
      const room = (url.searchParams.get('room') || 'main').slice(0, 32)
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request)
    }
    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
