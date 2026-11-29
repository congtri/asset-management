import { handleStockPrice } from '../../src/server/stock-price'

export function onRequestGet({ request }: { request: Request }): Promise<Response> {
  const symbol = new URL(request.url).searchParams.get('symbol')
  return handleStockPrice(symbol)
}
