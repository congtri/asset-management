import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequestGet } from '../functions/api/stock'
import { handler as netlifyHandler } from '../netlify/functions/stock-price'
import { handleStockPrice } from '../src/server/stock-price'
import cloudflareWorker from '../src/worker'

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
  it('serves DNSE quotes from the Workers API and delegates non-API paths to assets', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ c: [24.5], t: [1_795_744_800] }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    const assetResponse = new Response('app asset')
    const fetchAsset = vi.fn(async () => assetResponse)
    const env = { ASSETS: { fetch: fetchAsset } }

    const apiResponse = await cloudflareWorker.fetch(
      new Request('https://asset-ledger.workers.dev/api/stock?symbol=fpt'),
      env,
    )
    const pageResponse = await cloudflareWorker.fetch(
      new Request('https://asset-ledger.workers.dev/'),
      env,
    )

    expect(apiResponse.status).toBe(200)
    expect(await apiResponse.json()).toMatchObject({
      symbol: 'FPT',
      price: 24_500,
      source: 'dnse',
    })
    expect(pageResponse).toBe(assetResponse)
    expect(fetchAsset).toHaveBeenCalledOnce()
  })

  it('returns JSON for unknown API paths instead of the SPA fallback', async () => {
    const fetchAsset = vi.fn(async () => new Response('app asset'))
    const response = await cloudflareWorker.fetch(
      new Request('https://asset-ledger.workers.dev/api/unknown'),
      { ASSETS: { fetch: fetchAsset } },
    )

    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not-found' })
    expect(fetchAsset).not.toHaveBeenCalled()
  })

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
