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
      name: 'Tiền mặt',
      group: 'cash',
      value: 100_000_000,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    assets.put({
      id: 'stocks-1',
      name: 'Cổ phiếu',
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
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await seedAssets(page)
  await page.reload()

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Kế hoạch mới' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên kế hoạch').fill('Retirement')
  await dialog.getByLabel('Tài sản ròng mục tiêu').fill('2000000000')
  await dialog.getByLabel('Ngày mục tiêu').fill('2036-01-01')
  await dialog.getByLabel('Khoản góp hằng tháng').fill('10000000')
  await expect(
    dialog.getByText('Tăng trưởng cân bằng với cổ phiếu Việt Nam, vàng và tiền gửi.'),
  ).toBeVisible()
  await expect(dialog.getByText('Rủi ro có thể xảy ra')).toBeVisible()
  await dialog.getByRole('button', { name: 'Tạo kế hoạch' }).click()

  await expect(page.getByText('Retirement')).toBeVisible()
  const baselineCard = page
    .locator('.planner-action-card')
    .filter({ hasText: 'Phân loại tài sản tại mốc cơ sở' })
  const baselineRows = baselineCard.locator('tbody tr')
  await expect(baselineRows.filter({ hasText: 'Bất động sản' })).toHaveCount(1)
  await expect(baselineRows.filter({ hasText: 'Cổ phiếu' })).toHaveCount(1)
  await expect(baselineCard.getByText('Apartment')).toHaveCount(0)
  await expect(baselineCard.getByText('FPT')).toHaveCount(0)
  await expect(baselineRows.first().locator('td').first()).toHaveCSS('white-space', 'nowrap')
  const assumptionsCard = page
    .locator('.card')
    .filter({ hasText: 'Giả định theo nhóm tài sản' })
  await expect(assumptionsCard.locator('tbody td').first()).toHaveCSS('white-space', 'nowrap')
  await expect(
    assumptionsCard.getByLabel('Lợi nhuận kỳ vọng cho Tiền mặt'),
  ).toHaveCSS('width', '50px')
  await expect(
    assumptionsCard.getByRole('columnheader', { name: 'Lợi nhuận kỳ vọng (%)' }),
  ).toHaveCSS('white-space', 'normal')
  await expect(page.getByText('Gói gợi ý', { exact: true })).toBeVisible()

  const controlHeights = await page.evaluate(() => {
    const selector =
      '.btn, .segment, input.input:not([type="checkbox"]):not([type="radio"]), select.input'
    return [
      ...new Set(
        [...document.querySelectorAll<HTMLElement>(selector)]
          .filter((element) => element.checkVisibility())
          .map((element) => Math.round(element.getBoundingClientRect().height * 100) / 100),
      ),
    ]
  })
  expect(controlHeights).toEqual([38])

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0)
    await expect(baselineRows.first()).toBeVisible()
  }
  await page.setViewportSize({ width: 390, height: 844 })

  await expect(baselineCard.locator('.card-head')).toHaveCSS('flex-wrap', 'wrap')
  const headWidth = await baselineCard
    .locator('.card-head')
    .evaluate((element) => element.getBoundingClientRect().width)
  const actionsWidth = await baselineCard
    .locator('.card-actions')
    .evaluate((element) => element.getBoundingClientRect().width)
  expect(Math.abs(headWidth - actionsWidth)).toBeLessThan(2)

  await page.getByLabel('Lợi nhuận kỳ vọng cho Tiền mặt').fill('3')
  await page.getByLabel('Độ biến động cho Tiền mặt').fill('2')
  await page.getByLabel('Lợi nhuận kỳ vọng cho Cổ phiếu').fill('10')
  await page.getByLabel('Độ biến động cho Cổ phiếu').fill('20')

  for (const [market, cash, stocks] of [
    ['Tăng', '8', '15'],
    ['Cơ sở', '5', '8'],
    ['Giảm', '2', '-10'],
  ] as const) {
    await page.getByLabel(`Lợi nhuận ${market} cho Tiền mặt`).fill(cash)
    await page.getByLabel(`Lợi nhuận ${market} cho Cổ phiếu`).fill(stocks)
  }

  await page.getByRole('button', { name: 'Áp dụng bộ tham số minh họa' }).click()
  await page.getByRole('button', { name: 'Lưu thông số thiết lập' }).click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Xem kết quả' }).click()
  await expect(
    page.getByText('Dự phóng Tăng, Cơ sở và Giảm', { exact: true }),
  ).toBeVisible()
  await expect(page.locator('.planner-series')).toHaveCount(3)
  await expect(page.getByText('Giải thích kế hoạch', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Quay lại kế hoạch' }).click()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Phân bổ', exact: true }).click()
  const allocationCard = page.locator('.card').filter({ hasText: 'Tỷ trọng mục tiêu' })
  await expect(allocationCard.locator('tbody td').first()).toHaveCSS('white-space', 'nowrap')
  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1)
    await expect(allocationCard.locator('tbody td').first()).toHaveCSS('white-space', 'nowrap')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  for (const group of ['Tiết kiệm', 'Vàng', 'Khác']) {
    await page.getByLabel(`Tỷ trọng mục tiêu cho ${group}`).fill('0')
  }
  await page.getByLabel('Tỷ trọng mục tiêu cho Tiền mặt').fill('60')
  await page.getByLabel('Tỷ trọng mục tiêu cho Cổ phiếu').fill('40')
  await page.getByRole('button', { name: 'Lưu kịch bản' }).click()
  await page.waitForTimeout(400)

  await page.getByRole('button', { name: 'Kế hoạch hành động', exact: true }).click()
  await expect(page.getByText('Mục tiêu so với hiện tại', { exact: true })).toBeVisible()
  await expect(
    page
      .locator('.card')
      .filter({ hasText: 'Mục tiêu so với hiện tại' })
      .locator('.card-head'),
  ).toHaveCSS('padding-left', '20px')
  await expect(page.locator('.planner-control-stack')).toHaveCSS('row-gap', '10px')

  await page.getByRole('button', { name: 'Nâng cao', exact: true }).click()
  await expect(page.getByText('Xác suất đạt mục tiêu')).toBeVisible()
  await expect(page.getByText('Đóng góp rủi ro', { exact: true })).toBeVisible()
  await expect(page.getByText('Gợi ý phân bổ theo mã cổ phiếu')).toBeVisible()
  await expect(page.getByText('Backtest lịch sử')).toBeVisible()

  const backtestCard = page.locator('.card').filter({ hasText: 'Backtest lịch sử' })
  const backtestHead = await backtestCard.locator('.card-head').boundingBox()
  const addYear = await backtestCard.getByRole('button', { name: 'Thêm năm' }).boundingBox()
  const saveBacktest = await backtestCard
    .getByRole('button', { name: 'Lưu dữ liệu backtest' })
    .boundingBox()
  expect(backtestHead).not.toBeNull()
  expect(addYear).not.toBeNull()
  expect(saveBacktest).not.toBeNull()
  if (backtestHead && addYear && saveBacktest) {
    expect(addYear.y).toBeGreaterThanOrEqual(backtestHead.y + backtestHead.height - 1)
    expect(saveBacktest.y).toBeGreaterThanOrEqual(backtestHead.y + backtestHead.height - 1)
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 900 })
    const rowOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(rowOverflow).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục', exact: true })).toBeVisible()
  await expect(page.getByText('Retirement')).toBeVisible()

  await page.getByRole('button', { name: 'Tất cả kế hoạch' }).click()
  const openPlan = page.getByRole('button', { name: 'Mở kế hoạch' })
  await expect(openPlan).toBeVisible()
  const openPlanHeight = await openPlan.boundingBox()
  expect(Math.round((openPlanHeight?.height ?? 0) * 100) / 100).toBe(38)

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
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()
  await page.getByRole('button', { name: 'Kế hoạch mới' }).click()

  const overflow = await page
    .locator('.modal-body')
    .evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)

  const date = await page.getByLabel('Ngày mục tiêu').boundingBox()
  const body = await page.locator('.modal-body').boundingBox()
  expect(date).not.toBeNull()
  expect(body).not.toBeNull()
  if (date && body) {
    expect(date.x + date.width).toBeLessThanOrEqual(body.x + body.width + 1)
  }
})

test('reports missing assumptions instead of inventing an allocation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()

  await page.getByRole('button', { name: 'Kế hoạch mới' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Tên kế hoạch').fill('No assumptions')
  await dialog.getByLabel('Tài sản ròng mục tiêu').fill('1000000000')
  await dialog.getByLabel('Ngày mục tiêu').fill('2036-01-01')
  await dialog.getByRole('button', { name: 'Tạo kế hoạch' }).click()

  await page.getByRole('button', { name: 'Phân bổ', exact: true }).click()
  await page.getByRole('button', { name: 'Tạo phân bổ' }).click()
  await expect(
    page.getByText(
      'Mốc cơ sở chưa có tài sản nào được đánh dấu có thể đầu tư. Hãy phân loại một tài sản trước.',
    ),
  ).toBeVisible()
})

test('shows an honest empty state when no plans exist', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()
  await expect(page.getByText('Chưa có kế hoạch danh mục')).toBeVisible()
})

test('opens the planner guide and returns to the plan', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()

  const guideLink = page.getByRole('link', { name: 'Hướng dẫn' })
  await expect(guideLink).toBeVisible()
  await expect(page.locator('.page-title-row > h1 + .planner-guide-link')).toBeVisible()
  await expect(guideLink).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await guideLink.click()

  await expect(page).toHaveURL(/#\/tools\/portfolio-planner\/guide$/)
  await expect(
    page.getByRole('heading', { name: 'Hướng dẫn Kế hoạch danh mục' }),
  ).toBeVisible()
  await expect(page.getByText('Ý nghĩa các thông số đầu vào')).toBeVisible()
  await expect(page.getByText('Ý nghĩa các kết quả')).toBeVisible()
  await expect(page.getByText('Quy trình thiết lập')).toBeVisible()

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => window.scrollTo(0, 0))
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  }

  await page.getByRole('link', { name: 'Quay lại kế hoạch' }).first().click()
  await expect(
    page.getByRole('heading', { name: 'Kế hoạch danh mục', exact: true }),
  ).toBeVisible()
})
