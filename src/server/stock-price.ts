const DNSE_CHART_URL = 'https://api.dnse.com.vn/chart-api/v2/ohlcs/stock'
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

async function fetchDnse(url: string, fetcher: typeof fetch): Promise<Response> {
  let lastError: unknown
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
      lastError = new Error(`dnse-${response.status}`)
      if (response.status !== 429 && response.status < 500) return response
    } catch (error) {
      lastError = error
    }
    if (attempt < ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  throw lastError ?? new Error('dnse-network')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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
    upstream = await fetchDnse(url, fetcher)
  } catch (error) {
    console.error(`stock-price: DNSE network error for ${symbol}`, error)
    return json(502, { error: 'dnse-network', symbol })
  }

  if (!upstream.ok) {
    console.error(`stock-price: DNSE returned ${upstream.status} for ${symbol}`)
    return json(502, { error: 'dnse-upstream', status: upstream.status, symbol })
  }

  let payload: unknown
  try {
    payload = await upstream.json()
  } catch {
    console.error(`stock-price: DNSE returned invalid JSON for ${symbol}`)
    return json(502, { error: 'dnse-invalid', symbol })
  }

  const closes = isRecord(payload) && Array.isArray(payload.c) ? payload.c : []
  const times = isRecord(payload) && Array.isArray(payload.t) ? payload.t : []
  const close = closes.at(-1)
  const time = times.at(-1)

  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
    console.error(`stock-price: no price for ${symbol}`, payload)
    return json(502, { error: 'dnse-no-price', symbol })
  }

  return json(200, {
    symbol,
    price: Math.round(close * 1000),
    time: typeof time === 'number' ? time : null,
    source: 'dnse',
  })
}
