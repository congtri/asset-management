const DNSE_CHART_URL = 'https://api.dnse.com.vn/chart-api/v2/ohlcs/stock'
const SYMBOL_PATTERN = /^[A-Z0-9]{2,10}$/
const LOOKBACK_SECONDS = 7 * 24 * 60 * 60
const ATTEMPTS = 2
const TIMEOUT_MS = 4000

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      // Never cache an error: a transient DNSE failure must not stick around.
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  }
}

async function fetchDnse(url) {
  let lastError
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'asset-ledger/1.0',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (response.ok) return response
      lastError = new Error(`dnse-${response.status}`)
      // Retry rate limits and server errors; fail fast on other 4xx.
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

export const handler = async (event) => {
  const symbol = String(event.queryStringParameters?.symbol ?? '')
    .trim()
    .toUpperCase()

  if (!SYMBOL_PATTERN.test(symbol)) {
    return json(400, { error: 'invalid-symbol' })
  }

  const now = Math.floor(Date.now() / 1000)
  const url =
    `${DNSE_CHART_URL}?from=${now - LOOKBACK_SECONDS}&to=${now}` +
    `&symbol=${encodeURIComponent(symbol)}&resolution=1D`

  let upstream
  try {
    upstream = await fetchDnse(url)
  } catch (error) {
    console.error(`stock-price: DNSE network error for ${symbol}`, error)
    return json(502, { error: 'dnse-network', symbol })
  }

  if (!upstream.ok) {
    console.error(`stock-price: DNSE returned ${upstream.status} for ${symbol}`)
    return json(502, { error: 'dnse-upstream', status: upstream.status, symbol })
  }

  let payload
  try {
    payload = await upstream.json()
  } catch {
    console.error(`stock-price: DNSE returned invalid JSON for ${symbol}`)
    return json(502, { error: 'dnse-invalid', symbol })
  }

  const closes = Array.isArray(payload?.c) ? payload.c : []
  const times = Array.isArray(payload?.t) ? payload.t : []
  const close = closes.at(-1)
  const time = times.at(-1)

  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) {
    console.error(`stock-price: no price for ${symbol}`, payload)
    return json(502, { error: 'dnse-no-price', symbol })
  }

  return json(200, {
    symbol,
    // DNSE quotes in thousands of VND (19.1 -> 19,100 VND).
    price: Math.round(close * 1000),
    time: typeof time === 'number' ? time : null,
    source: 'dnse',
  })
}
