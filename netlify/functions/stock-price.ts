import { handleStockPrice } from '../../src/server/stock-price'

interface NetlifyEvent {
  queryStringParameters?: {
    symbol?: string | null
  } | null
}

export async function handler(event: NetlifyEvent) {
  const response = await handleStockPrice(event.queryStringParameters?.symbol)
  return {
    statusCode: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    body: await response.text(),
  }
}
