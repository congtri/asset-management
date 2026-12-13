const DNSE_CHART_URL = 'https://api.dnse.com.vn/chart-api/v2/ohlcs/stock'
const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart'
const CAFEF_PRICE_URL = 'https://cafef.vn/du-lieu/Ajax/PageNew/DataHistory/PriceHistory.ashx'
const SYMBOL_PATTERN = /^[A-Z0-9]{2,10}$/
const LOOKBACK_SECONDS = 7 * 24 * 60 * 60
const ATTEMPTS = 2
const TIMEOUT_MS = 4000

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  })
}

async function fetchWithRetry(url: string, fetcher: typeof fetch): Promise<Response> {
  let lastError: unknown
  let lastResponse: Response | null = null
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetcher(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'asset-ledger/1.0',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) return response
      lastResponse = response
      lastError = new Error(`upstream-${response.status}`)
      if (response.status !== 429 && response.status < 500) return response
    } catch (error) {
      lastError = error
    }
    if (attempt < ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  if (lastResponse) return lastResponse
  throw lastError ?? new Error('dnse-network')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseYahooPrice(payload: unknown): { price: number; time: number | null } | null {
  if (!isRecord(payload) || !isRecord(payload.chart)) return null
  const result = payload.chart.result
  if (!Array.isArray(result) || !isRecord(result[0])) return null
  const meta = result[0].meta
  if (!isRecord(meta)) return null

  const price = meta.regularMarketPrice
  const time = meta.regularMarketTime
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null

  return {
    price: Math.round(price),
    time: typeof time === 'number' && Number.isFinite(time) ? time : null,
  }
}

function parseCafeFPrice(payload: unknown): { price: number; time: number | null } | null {
  if (!isRecord(payload) || !isRecord(payload.Data)) return null
  const rows = payload.Data.Data
  if (!Array.isArray(rows) || !isRecord(rows[0])) return null

  const price = rows[0].GiaDongCua
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null

  return { price: Math.round(price * 1000), time: null }
}

export async function handleStockPrice(
  rawSymbol: unknown,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const symbol = String(rawSymbol ?? '')
    .trim()
    .toUpperCase()

  if (!SYMBOL_PATTERN.test(symbol)) {
    return json(400, { error: 'invalid-symbol' })
  }

  const now = Math.floor(Date.now() / 1000)
  const url =
    `${DNSE_CHART_URL}?from=${now - LOOKBACK_SECONDS}&to=${now}` +
    `&symbol=${encodeURIComponent(symbol)}&resolution=1D`

  let upstream: Response
  try {
    upstream = await fetchWithRetry(url, fetcher)
  } catch (error) {
    console.error(`stock-price: DNSE network error for ${symbol}`, error)
    upstream = new Response(null, { status: 502 })
  }

  if (upstream.ok) {
    let payload: unknown
    try {
      payload = await upstream.json()
    } catch {
      console.error(`stock-price: DNSE returned invalid JSON for ${symbol}`)
    }

    const closes = isRecord(payload) && Array.isArray(payload.c) ? payload.c : []
    const times = isRecord(payload) && Array.isArray(payload.t) ? payload.t : []
    const close = closes.at(-1)
    const time = times.at(-1)

    if (typeof close === 'number' && Number.isFinite(close) && close > 0) {
      return json(200, {
        symbol,
        price: Math.round(close * 1000),
        time: typeof time === 'number' ? time : null,
        source: 'dnse',
      })
    }

    console.error(`stock-price: no price for ${symbol}`, payload)
  } else {
    console.error(`stock-price: DNSE returned ${upstream.status} for ${symbol}`)
  }

  const yahooUrl =
    `${YAHOO_CHART_URL}/${encodeURIComponent(symbol)}.VN` +
    '?interval=1d&range=5d'
  try {
    const yahooResponse = await fetchWithRetry(yahooUrl, fetcher)
    if (yahooResponse.ok) {
      const yahoo = parseYahooPrice(await yahooResponse.json())
      if (yahoo) {
        return json(200, { symbol, ...yahoo, source: 'yahoo' })
      }
    }
  } catch (error) {
    console.error(`stock-price: Yahoo network error for ${symbol}`, error)
  }

  const cafefUrl =
    `${CAFEF_PRICE_URL}?Symbol=${encodeURIComponent(symbol)}` +
    '&StartDate=&EndDate=&PageIndex=1&PageSize=1'
  try {
    const cafefResponse = await fetchWithRetry(cafefUrl, fetcher)
    if (cafefResponse.ok) {
      const cafef = parseCafeFPrice(await cafefResponse.json())
      if (cafef) {
        return json(200, { symbol, ...cafef, source: 'cafef' })
      }
    }
  } catch (error) {
    console.error(`stock-price: CafeF network error for ${symbol}`, error)
  }

  return json(502, { error: 'stock-unavailable', symbol })
}
