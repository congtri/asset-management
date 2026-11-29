import { handleStockPrice } from './server/stock-price'

interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>
  }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url)

    if (pathname === '/api/stock') {
      if (request.method !== 'GET') {
        return json(405, { error: 'method-not-allowed' })
      }
      return handleStockPrice(searchParams.get('symbol'))
    }

    if (pathname.startsWith('/api/')) {
      return json(404, { error: 'not-found' })
    }

    return env.ASSETS.fetch(request)
  },
}
