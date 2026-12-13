import { expect, test } from '@playwright/test'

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
  await page.setViewportSize({ width: 390, height: 844 })
})

async function seedAssets(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    const request = indexedDB.open('asset-ledger')
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const now = new Date().toISOString()
    const transaction = database.transaction(['assets', 'liabilities'], 'readwrite')
    const assets = transaction.objectStore('assets')
    assets.put({
      id: 'cash-1',
      name: 'Cash',
      group: 'cash',
      value: 100_000_000,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    assets.put({
      id: 'stocks-1',
      name: 'Stocks',
      group: 'stocks',
      value: 50_000_000,
      symbol: 'FPT',
      sector: 'Technology',
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    assets.put({
      id: 'property-1',
      name: 'Apartment',
      group: 'realEstate',
      value: 1_000_000_000,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    transaction.objectStore('liabilities').put({
      id: 'loan-1',
      name: 'Mortgage',
      term: 'longTerm',
      amount: 100_000_000,
      createdAt: now,
      updatedAt: now,
    })
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
    database.close()
  })
}

async function readAssetValue(page: import('@playwright/test').Page, id: string) {
  return page.evaluate(async (assetId) => {
    const request = indexedDB.open('asset-ledger')
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction('assets', 'readonly')
    const asset = await new Promise<{ value: number } | undefined>((resolve, reject) => {
      const get = transaction.objectStore('assets').get(assetId)
      get.onsuccess = () => resolve(get.result as { value: number } | undefined)
      get.onerror = () => reject(get.error)
    })
    database.close()
    return asset?.value
  }, id)
}

test('creates a plan, saves a manual scenario and projects it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await seedAssets(page)
  await page.reload()

  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio planner/ }).click()
  await expect(page.getByRole('heading', { name: 'Portfolio planner' })).toBeVisible()

  await page.getByRole('button', { name: 'New plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Plan name').fill('Retirement')
  await dialog.getByLabel('Target net worth').fill('2000000000')
  await dialog.getByLabel('Target date').fill('2036-01-01')
  await dialog.getByLabel('Monthly contribution').fill('10000000')
  await expect(
    dialog.getByText('Balanced growth with Vietnamese equities, gold and deposits.'),
  ).toBeVisible()
  await expect(dialog.getByText('Possible risks')).toBeVisible()
  await dialog.getByRole('button', { name: 'Create plan' }).click()

  await expect(page.getByText('Retirement')).toBeVisible()
  await expect(page.getByText('Apartment')).toBeVisible()
  await expect(page.getByText('Suggested package', { exact: true })).toBeVisible()

  const baselineCard = page
    .locator('.planner-action-card')
    .filter({ hasText: 'Baseline asset classification' })
  await expect(baselineCard.locator('.card-head')).toHaveCSS('flex-wrap', 'wrap')
  const headWidth = await baselineCard
    .locator('.card-head')
    .evaluate((element) => element.getBoundingClientRect().width)
  const actionsWidth = await baselineCard
    .locator('.card-actions')
    .evaluate((element) => element.getBoundingClientRect().width)
  expect(Math.abs(headWidth - actionsWidth)).toBeLessThan(2)

  await page.getByLabel('Expected return for Cash').fill('3')
  await page.getByLabel('Volatility for Cash').fill('2')
  await page.getByLabel('Expected return for Stocks').fill('10')
  await page.getByLabel('Volatility for Stocks').fill('20')

  for (const [market, cash, stocks] of [
    ['Bull', '8', '15'],
    ['Base', '5', '8'],
    ['Bear', '2', '-10'],
  ] as const) {
    await page.getByLabel(`${market} return for Cash`).fill(cash)
    await page.getByLabel(`${market} return for Stocks`).fill(stocks)
  }

  await page.getByRole('button', { name: 'Apply illustrative preset' }).click()
  await page.getByRole('button', { name: 'Save setup inputs' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'View results' }).click()
  await expect(
    page.getByText('Bull, Base and Bear projection', { exact: true }),
  ).toBeVisible()
  await expect(page.locator('.planner-series')).toHaveCount(3)
  await expect(page.getByText('Plan explanation', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Back to plan' }).click()
  await expect(page.getByRole('heading', { name: 'Portfolio planner' })).toBeVisible()

  await page.getByRole('button', { name: 'Allocation', exact: true }).click()
  for (const group of ['Savings', 'Gold', 'Other']) {
    await page.getByLabel(`Target weight for ${group}`).fill('0')
  }
  await page.getByLabel('Target weight for Cash').fill('60')
  await page.getByLabel('Target weight for Stocks').fill('40')
  await page.getByRole('button', { name: 'Save scenario' }).click()
  await page.waitForTimeout(400)

  await page.getByRole('button', { name: 'Action plan', exact: true }).click()
  await expect(page.getByText('Target versus current', { exact: true })).toBeVisible()
  await expect(
    page
      .locator('.card')
      .filter({ hasText: 'Target versus current' })
      .locator('.card-head'),
  ).toHaveCSS('padding-left', '20px')
  await expect(page.locator('.planner-control-stack')).toHaveCSS('row-gap', '14px')

  await page.getByRole('button', { name: 'Advanced', exact: true }).click()
  await expect(page.getByText('Probability of reaching the goal')).toBeVisible()
  await expect(page.getByText('Risk contribution', { exact: true })).toBeVisible()
  await expect(page.getByText('Stock-level allocation guidance')).toBeVisible()
  await expect(page.getByText('Historical backtest')).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Portfolio planner' })).toBeVisible()
  await expect(page.getByText('Retirement')).toBeVisible()

  expect(await readAssetValue(page, 'cash-1')).toBe(100_000_000)

  await page.setViewportSize({ width: 320, height: 800 })
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(narrowOverflow).toBeLessThanOrEqual(1)
})

test('keeps the new plan dialog inside a 320px viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio planner/ }).click()
  await page.getByRole('button', { name: 'New plan' }).click()

  const overflow = await page
    .locator('.modal-body')
    .evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  const date = await page.getByLabel('Target date').boundingBox()
  const body = await page.locator('.modal-body').boundingBox()
  expect(date).not.toBeNull()
  expect(body).not.toBeNull()
  if (date && body) {
    expect(date.x + date.width).toBeLessThanOrEqual(body.x + body.width + 1)
  }
})

test('reports missing assumptions instead of inventing an allocation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio planner/ }).click()

  await page.getByRole('button', { name: 'New plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Plan name').fill('No assumptions')
  await dialog.getByLabel('Target net worth').fill('1000000000')
  await dialog.getByLabel('Target date').fill('2036-01-01')
  await dialog.getByRole('button', { name: 'Create plan' }).click()

  await page.getByRole('button', { name: 'Allocation', exact: true }).click()
  await page.getByRole('button', { name: 'Generate allocation' }).click()
  await expect(
    page.getByText(
      'The baseline has no investable holdings yet. Classify a holding as investable first.',
    ),
  ).toBeVisible()
})

test('shows an honest empty state when no plans exist', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio planner/ }).click()
  await expect(page.getByText('No portfolio plans yet')).toBeVisible()
})
