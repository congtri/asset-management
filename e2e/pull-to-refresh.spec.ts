import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const registration = {
      waiting: null,
      installing: null,
      update: async () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }

    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: async () => registration,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    })
  })
})

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function startPullDown(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const target = document.querySelector('.page-head h1') ?? document.body
    const dispatch = (type: string, y: number, active: boolean) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      const touch = [{ identifier: 1, clientX: 195, clientY: y }]
      Object.defineProperty(event, 'touches', { value: active ? touch : [] })
      Object.defineProperty(event, 'changedTouches', { value: touch })
      target.dispatchEvent(event)
      return event.defaultPrevented
    }
    dispatch('touchstart', 140, true)
    dispatch('touchmove', 160, true)
    dispatch('touchmove', 220, true)
    return dispatch('touchmove', 360, true)
  })
}

async function endPullDown(page: Page) {
  await page.evaluate(() => {
    const target = document.querySelector('.page-head h1') ?? document.body
    const event = new Event('touchend', { bubbles: true, cancelable: true })
    const touch = [{ identifier: 1, clientX: 195, clientY: 360 }]
    Object.defineProperty(event, 'touches', { value: [] })
    Object.defineProperty(event, 'changedTouches', { value: touch })
    target.dispatchEvent(event)
  })
}

test('pulls down to refresh stock prices on assets and overview', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let stockPrice = 150_000

  await page.route('**/api/stock**', async (route) => {
    const symbol = new URL(route.request().url()).searchParams.get('symbol') ?? 'FPT'
    await wait(400)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        symbol,
        price: stockPrice,
        time: Math.floor(Date.now() / 1000),
        source: 'dnse',
      }),
    })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('FPT shares')
  await page.getByLabel('Nhóm').selectOption('stocks')
  await page.getByLabel('Số lượng', { exact: true }).fill('10')
  await page.getByLabel('Giá hiện tại', { exact: true }).fill('100000')
  await page.getByLabel('Mã', { exact: true }).fill('FPT')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('.asset-row', { hasText: 'FPT shares' })).toContainText(
    '1.000.000',
  )

  const pullIndicator = page.locator('.pull-refresh')
  expect(await startPullDown(page)).toBe(true)
  await expect(pullIndicator).toBeVisible()
  await expect(pullIndicator).toContainText('Thả để cập nhật giá')
  await endPullDown(page)
  await expect(pullIndicator).toContainText('Đang cập nhật giá…')
  await expect(page.getByText('Đã cập nhật 1 giá')).toBeVisible()
  await expect(page.locator('.asset-row', { hasText: 'FPT shares' })).toContainText(
    '1.500.000',
  )

  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  stockPrice = 160_000
  expect(await startPullDown(page)).toBe(true)
  await expect(pullIndicator).toContainText('Thả để cập nhật giá')
  await endPullDown(page)
  await expect(
    page.locator('.balance-item', { hasText: 'FPT shares' }),
  ).toContainText('1.600.000')
})

test('pulls down to refresh gold prices on the gold prices page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let goldBuy = 129_500_000
  let goldSell = 136_000_000
  let goldTimestamp = 1_798_000_000

  await page.route('https://www.vang.today/api/prices', async (route) => {
    await wait(250)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        timestamp: goldTimestamp,
        prices: {
          SJL1L10: { buy: goldBuy, sell: goldSell, currency: 'VND' },
        },
      }),
    })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Giá vàng/ }).click()
  await expect(page.getByRole('heading', { name: 'Giá vàng' })).toBeVisible()
  await expect(page.locator('.gold-price-row').first()).toContainText('129.500.000')

  goldBuy = 131_000_000
  goldSell = 137_500_000
  goldTimestamp += 60
  const pullIndicator = page.locator('.pull-refresh')
  expect(await startPullDown(page)).toBe(true)
  await expect(pullIndicator).toContainText('Thả để cập nhật giá')
  await endPullDown(page)
  await expect(pullIndicator).toContainText('Đang cập nhật giá…')
  await expect(page.locator('.gold-price-row').first()).toContainText('131.000.000')
  await expect(page.locator('.gold-price-row').first()).toContainText('137.500.000')
})
