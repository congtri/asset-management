import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequestGet } from '../functions/api/stock'
import { handler as netlifyHandler } from '../netlify/functions/stock-price'
import { handleStockPrice } from '../src/server/stock-price'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('handleStockPrice', () => {
  it('normalizes the DNSE quote and queries the requested symbol', async () => {
    let requestedUrl = ''
    const fetcher: typeof fetch = async (input) => {
      requestedUrl = String(input)
      return new Response(JSON.stringify({ c: [19.1], t: [1_795_744_800] }), {
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const response = await handleStockPrice(' asp ', fetcher)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      symbol: 'ASP',
      price: 19_100,
      time: 1_795_744_800,
      source: 'dnse',
    })
    const requested = new URL(requestedUrl)
    expect(requested.searchParams.get('symbol')).toBe('ASP')
    expect(requested.searchParams.get('resolution')).toBe('1D')
  })

  it('rejects invalid symbols without calling DNSE', async () => {
    let requested = false
    const response = await handleStockPrice('A B', async () => {
      requested = true
      return new Response()
    })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'invalid-symbol' })
    expect(requested).toBe(false)
  })
})

describe('platform stock handlers', () => {
  it('returns the same response from Cloudflare Pages and Netlify', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ c: [24.5], t: [1_795_744_800] }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    )

    const cloudflareResponse = await onRequestGet({
      request: new Request('https://example.pages.dev/api/stock?symbol=fpt'),
    })
    const netlifyResponse = await netlifyHandler({
      queryStringParameters: { symbol: 'fpt' },
    })

    expect(cloudflareResponse.status).toBe(netlifyResponse.statusCode)
    expect(await cloudflareResponse.json()).toEqual(JSON.parse(netlifyResponse.body))
    expect(JSON.parse(netlifyResponse.body)).toMatchObject({
      symbol: 'FPT',
      price: 24_500,
      source: 'dnse',
    })
  })
})
