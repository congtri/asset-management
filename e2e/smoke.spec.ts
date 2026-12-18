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
})

test('keeps page zoom available in mobile browser and disables it only in standalone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')

  const viewport = page.locator('meta[name="viewport"]')
  await expect(viewport).not.toHaveAttribute('content', /maximum-scale|user-scalable/)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(viewport).not.toHaveAttribute('content', /maximum-scale|user-scalable/)

  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(viewport).not.toHaveAttribute('content', /maximum-scale|user-scalable/)

  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window)
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) =>
        query === '(display-mode: standalone)'
          ? { matches: true }
          : originalMatchMedia(query),
    })
  })
  await page.reload()

  await expect(viewport).toHaveAttribute('content', /maximum-scale=1\.0/)
  await expect(viewport).toHaveAttribute('content', /user-scalable=no/)
})

test('reduces the tabbar bottom gap only in standalone mode', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  const tabbar = page.locator('.tabbar')

  await expect(tabbar).toHaveCSS('bottom', '10px')

  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window)
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) =>
        query === '(display-mode: standalone)'
          ? { matches: true }
          : originalMatchMedia(query),
    })
  })
  await page.reload()

  await expect(tabbar).toHaveCSS('bottom', '7px')
})

test('reduces the tabbar bottom gap by 50% for iOS standalone mode', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window)
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) =>
        query === '(display-mode: standalone)'
          ? { matches: true }
          : originalMatchMedia(query),
    })
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await expect(page.locator('.tabbar')).toHaveCSS('bottom', '3.5px')
})

test('keeps the mobile header fixed while scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()
  await page.locator('.settings-row').first().waitFor()

  const header = page.locator('.mobile-top')
  for (const width of [320, 390, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(header).toHaveCSS('position', 'fixed')

    const box = await header.boundingBox()
    expect(box).not.toBeNull()
    expect(Math.abs(box?.y ?? 1)).toBeLessThan(1)

    const contentTop = await page.locator('.page').evaluate((element) => {
      const first = element.firstElementChild
      return first ? first.getBoundingClientRect().top : 0
    })
    expect(contentTop).toBeGreaterThanOrEqual((box?.height ?? 0) - 1)

    await page.evaluate(() => window.scrollTo(0, 1200))
    await page.waitForTimeout(120)
    const scrolled = await header.boundingBox()
    expect(Math.abs(scrolled?.y ?? 1)).toBeLessThan(1)
  }
})

test('keeps the existing gap for narrower iOS standalone devices', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window)
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) =>
        query === '(display-mode: standalone)'
          ? { matches: true }
          : originalMatchMedia(query),
    })
    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await expect(page.locator('.tabbar')).toHaveCSS('bottom', '7px')
})

test('removes the gray shadow below the mobile tabbar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const boxShadow = await page.locator('.tabbar').evaluate((element) =>
    getComputedStyle(element).boxShadow,
  )
  expect(boxShadow).toContain('inset')
  expect(boxShadow).not.toContain('10px 28px')
})

test('disables the context menu on all elements', async ({ page }) => {
  await page.goto('/')
  await page.locator('.welcome-actions').waitFor()

  await expect
    .poll(() =>
      page.evaluate(() => {
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
        document.body.dispatchEvent(event)
        return event.defaultPrevented
      }),
    )
    .toBe(true)

  const contextMenuResults = await page.evaluate(() =>
    ['div', 'button', 'a', 'input', 'textarea', 'select', 'img'].map((tagName) => {
      const element = document.createElement(tagName)
      document.body.append(element)
      const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      element.dispatchEvent(event)
      const result = {
        defaultPrevented: event.defaultPrevented,
        touchCallout: getComputedStyle(element).getPropertyValue('-webkit-touch-callout'),
      }
      element.remove()
      return result
    }),
  )
  expect(contextMenuResults.every(({ defaultPrevented }) => defaultPrevented)).toBe(true)

  const supportsTouchCallout = await page.evaluate(() =>
    CSS.supports('-webkit-touch-callout', 'none'),
  )
  if (supportsTouchCallout) {
    expect(contextMenuResults.every(({ touchCallout }) => touchCallout === 'none')).toBe(true)
  }
})

test('slides the mobile menu indicator to the selected item', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const indicator = page.locator('.tabbar-indicator')
  const initialX = await indicator.evaluate((element) => element.getBoundingClientRect().x)
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await expect(page.locator('.tab.is-active')).toContainText('Tài sản')
  await expect
    .poll(() => indicator.evaluate((element) => element.getBoundingClientRect().x))
    .toBeGreaterThan(initialX + 20)
})

test('stacks asset actions in mobile view and uses a row when there is room', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const overviewActions = page.locator('.page-actions > .btn')
  await expect(overviewActions).toHaveCount(2)
  const overviewButtons = await overviewActions.evaluateAll((buttons) =>
    buttons.map((button) => {
      const { x, y, width } = button.getBoundingClientRect()
      return { x: Math.round(x), y: Math.round(y), width: Math.round(width) }
    }),
  )
  expect(new Set(overviewButtons.map(({ y }) => y)).size).toBe(1)
  expect(new Set(overviewButtons.map(({ width }) => width)).size).toBe(1)

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()

  const actions = page.locator('.page-actions.assets-page-actions')
  const refresh = page.getByRole('button', { name: 'Cập nhật giá' })
  const add = page.getByRole('button', { name: 'Thêm tài sản' }).first()
  const tabs = await page
    .getByRole('group', { name: 'Tài sản và nợ phải trả' })
    .boundingBox()
  const refreshBox = await refresh.boundingBox()
  const addBox = await add.boundingBox()
  expect(tabs).not.toBeNull()
  expect(refreshBox).not.toBeNull()
  expect(addBox).not.toBeNull()
  expect(refreshBox!.y).toBeGreaterThanOrEqual(tabs!.y + tabs!.height - 1)
  expect(addBox!.y).toBeGreaterThanOrEqual(tabs!.y + tabs!.height - 1)
  expect(Math.abs(refreshBox!.y - addBox!.y)).toBeLessThan(2)
  expect(addBox!.x).toBeGreaterThan(refreshBox!.x)
  await expect(actions.locator(':scope > .btn')).toHaveCount(2)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(async () => {
      const currentRefreshBox = await refresh.boundingBox()
      const currentAddBox = await add.boundingBox()
      return currentRefreshBox !== null && currentAddBox !== null &&
        currentAddBox.y > currentRefreshBox.y
    })
    .toBe(true)
})

test('uses a centered +/-300% slider for stock price scenarios', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Phân tích tỷ trọng và kiểm tra sức chịu đựng danh mục/ }).click()

  const slider = page.locator('#portfolio-price-change')
  await expect(slider).toHaveAttribute('type', 'range')
  await expect(slider).toHaveAttribute('min', '-300')
  await expect(slider).toHaveAttribute('max', '300')
  await expect(slider).toHaveAttribute('step', '10')
  await expect(slider).toHaveValue('0')
  await expect(page.locator('.portfolio-presets')).toHaveCount(0)
  await expect(page.locator('.portfolio-slider-scale')).toHaveText('-300%0%+300%')

  const changeLabel = page.locator('.tool-range-label b')
  await slider.press('ArrowLeft')
  await expect(slider).toHaveValue('-10')
  await expect(changeLabel).toHaveClass(/is-negative/)
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('0')
  await expect(changeLabel).not.toHaveClass(/is-negative/)

  await slider.press('Home')
  await expect(slider).toHaveValue('-300')
  await slider.press('End')
  await expect(slider).toHaveValue('300')
})

test('first run, add assets, and see the balance sheet hierarchy on overview', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Quản lý tài sản ròng của bạn, dữ liệu chỉ lưu trên thiết bị của bạn.' })).toBeVisible()
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()

  await expect(page).toHaveURL(/#\/assets$/)
  await expect(page.getByRole('heading', { name: 'Tài sản', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('Tên', { exact: true }).fill('Salary account')
  await page.getByLabel('Giá trị', { exact: true }).fill('150000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('Salary account')).toBeVisible()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Reserve account')
  await page.getByLabel('Giá trị', { exact: true }).fill('75000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Index fund')
  await page.getByLabel('Nhóm').selectOption('stocks')
  await page.getByLabel('Số lượng', { exact: true }).fill('10')
  await page.getByLabel('Giá hiện tại', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Gold reserve')
  await page.getByLabel('Nhóm').selectOption('gold')
  await page.getByLabel('Số lượng', { exact: true }).fill('5')
  await page.getByLabel('Đơn vị', { exact: true }).fill('chỉ')
  await page.getByLabel('Tổng số tiền đã trả').fill('50000000')
  await page.getByLabel('Giá hiện tại', { exact: true }).fill('12000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Apartment')
  await page.getByLabel('Nhóm').selectOption('realEstate')
  await page.getByLabel('Giá trị', { exact: true }).fill('200000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  await expect(page.getByText(/150.000.000/).first()).toBeVisible()

  const balanceSheet = page.locator('.balance-sheet')
  const balanceGroups = balanceSheet.locator('.balance-group')
  await expect(balanceGroups).toHaveCount(2)
  const investmentGroup = balanceGroups.nth(1)
  await expect(investmentGroup.locator('.balance-subgroup-head')).toHaveText([
    /Cổ phiếu/,
    /Vàng/,
    /Bất động sản/,
  ])
  await expect(
    investmentGroup.locator('.balance-subgroup-head .legend-dot'),
  ).toHaveCount(3)
  await expect(investmentGroup).toContainText('Apartment')
  await expect(balanceSheet).not.toContainText('Property and other')
  const groupTitleSize = await balanceGroups.first()
    .locator('.balance-group-head')
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
  const detailTitleSize = await balanceGroups.first()
    .locator('.balance-item-main > strong')
    .first()
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
  expect(groupTitleSize).toBeGreaterThan(detailTitleSize)
  await expect
    .poll(() =>
      balanceGroups.first()
        .locator('.balance-item')
        .first()
        .evaluate((element) => getComputedStyle(element).borderBottomStyle),
    )
    .toBe('dotted')
  await expect
    .poll(() =>
      balanceGroups.nth(1)
        .evaluate((element) => getComputedStyle(element).borderTopStyle),
    )
    .toBe('solid')

  await page.reload()
  await expect(page.getByText(/150.000.000/).first()).toBeVisible()

  const captureSnapshot = async (date?: string) => {
    await page.getByRole('button', { name: 'Chốt theo ngày' }).click()
    const dateInput = page.getByLabel('Ngày ghi nhận')
    const selectedDate = date ?? (await dateInput.getAttribute('max'))
    expect(selectedDate).not.toBeNull()
    await dateInput.fill(selectedDate!)
    await page.getByRole('button', { name: 'Lưu kỳ' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await captureSnapshot('2020-01-01')
  await captureSnapshot()

  const delta = page.locator('.delta')
  await expect(delta).toBeVisible()
  const deltaAmount = delta.locator('.delta-amount')
  const deltaLabel = delta.locator('.delta-label')
  const deltaFontSize = await deltaAmount.evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).fontSize),
  )
  expect(deltaFontSize).toBe(14)
  await expect(delta.locator('.delta-percent')).toHaveCSS('font-size', '14px')
  const deltaAmountBox = await deltaAmount.boundingBox()
  const deltaLabelBox = await deltaLabel.boundingBox()
  expect(deltaAmountBox).not.toBeNull()
  expect(deltaLabelBox).not.toBeNull()
  expect(deltaLabelBox!.y).toBeGreaterThan(deltaAmountBox!.y)

  await expect(
    page.locator('.balance-item', { hasText: 'Index fund' }).locator('small'),
  ).toContainText('10')
  await expect(
    page.locator('.balance-item', { hasText: 'Gold reserve' }).locator('small'),
  ).toContainText('5')

  await page.getByRole('button', { name: 'Ẩn số tiền' }).click()
  await expect(page.getByRole('button', { name: 'Hiện số tiền' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.hero-value')).toHaveText('***')
  await expect(page.locator('.delta-amount')).toHaveText('***')
  await expect(page.locator('.balance-summary')).toContainText('***')
  await expect(page.locator('.balance-column-head').nth(1)).toContainText('***')
  await expect(page.locator('.alloc-chart')).toContainText('***')
  await expect(page.getByRole('heading', { name: 'Theo nhóm' })).toHaveCount(0)
  await expect(
    page.locator('.balance-item', { hasText: 'Index fund' }).locator('small'),
  ).toHaveText('***')
  await expect(
    page.locator('.balance-item', { hasText: 'Gold reserve' }).locator('small'),
  ).toHaveText('***')
  await expect(
    page
      .locator('.balance-item', { hasText: 'Index fund' })
      .getByLabel('Số lượng đã được ẩn'),
  ).toHaveCount(1)

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Hiện số tiền' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.hero-value')).toHaveText('***')

  await page.getByRole('button', { name: 'Hiện số tiền' }).click()
  await expect(page.locator('.hero-value')).not.toHaveText('***')
  await expect(
    page.locator('.balance-item', { hasText: 'Index fund' }).locator('small'),
  ).toContainText('10')

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Phân tích tỷ trọng và kiểm tra sức chịu đựng danh mục/ }).click()
  await page.locator('#portfolio-price-change').press('ArrowLeft')
  await expect(
    page.locator('.portfolio-risk-summary .tool-metric-value.gain-down'),
  ).toHaveCount(2)
})

test('shows investment price details per unit and spaces the data retention note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()

  const addAsset = async () => {
    await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
  }

  await addAsset()
  await page.getByLabel('Tên', { exact: true }).fill('Test stock')
  await page.getByLabel('Nhóm').selectOption('stocks')
  await page.getByLabel('Số lượng', { exact: true }).fill('10')
  await page.getByLabel('Giá hiện tại', { exact: true }).fill('5000000')
  await page.getByLabel('Giá mua', { exact: true }).fill('4000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await addAsset()
  await page.getByLabel('Tên', { exact: true }).fill('Test gold')
  await page.getByLabel('Nhóm').selectOption('gold')
  await page.getByLabel('Số lượng', { exact: true }).fill('5')
  await page.getByLabel('Đơn vị', { exact: true }).fill('chỉ')
  await page.getByLabel('Tổng số tiền đã trả').fill('50000000')
  await page.getByLabel('Giá hiện tại', { exact: true }).fill('12000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await expect(page.locator('.assets-card .group-title .legend-dot')).toHaveCount(2)
  await expect(page.locator('.asset-ident .legend-dot')).toHaveCount(0)

  const stockRow = page.locator('.asset-row').filter({ hasText: 'Test stock' })
  await stockRow.getByRole('button', { name: 'Xem chi tiết giá của Test stock' }).click()
  const stockDetails = stockRow.locator('.asset-price-details')
  await expect(stockDetails).toBeVisible()
  await expect(stockDetails).toContainText('Giá mua / cổ phần')
  await expect(stockDetails).toContainText('4.000.000')
  await expect(stockDetails).toContainText('Giá thị trường / cổ phần')
  await expect(stockDetails).toContainText('5.000.000')

  const goldRow = page.locator('.asset-row').filter({ hasText: 'Test gold' })
  await goldRow.getByRole('button', { name: 'Xem chi tiết giá của Test gold' }).click()
  const goldDetails = goldRow.locator('.asset-price-details')
  await expect(goldDetails).toBeVisible()
  await expect(goldDetails).toContainText('Giá mua / chỉ')
  await expect(goldDetails).toContainText('10.000.000')
  await expect(goldDetails).toContainText('Giá thị trường / chỉ')
  await expect(goldDetails).toContainText('12.000.000')

  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()
  const retentionNote = page.locator('.data-retention-note')
  await expect(retentionNote).toBeVisible()
  const marginTop = await retentionNote.evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).marginTop),
  )
  expect(marginTop).toBeGreaterThanOrEqual(10)
})

test('always values gold at the shop buy-in price', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await page.evaluate(async () => {
    const request = indexedDB.open('asset-ledger')
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const now = new Date().toISOString()
    const transaction = database.transaction(['assets', 'settings'], 'readwrite')
    transaction.objectStore('assets').put({
      id: 'legacy-gold',
      name: 'Legacy gold',
      group: 'gold',
      priceKind: 'gold',
      quantity: 1,
      unit: 'chỉ',
      shopBuyPrice: 10_000_000,
      shopSellPrice: 12_000_000,
      value: 10_000_000,
      archived: false,
      createdAt: now,
      updatedAt: now,
    })
    const settingsStore = transaction.objectStore('settings')
    const get = settingsStore.get('app')
    const settings = await new Promise<{ goldBasis: string }>((resolve, reject) => {
      get.onsuccess = () => resolve(get.result as { goldBasis: string })
      get.onerror = () => reject(get.error)
    })
    settingsStore.put({ ...settings, goldBasis: 'market' })
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
    database.close()
  })

  await page.reload()
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()

  const goldRow = page.locator('.asset-row').filter({ hasText: 'Legacy gold' })
  await goldRow.getByRole('button', { name: 'Xem chi tiết giá của Legacy gold' }).click()
  const marketRow = goldRow
    .locator('.asset-price-details div')
    .filter({ hasText: 'Giá thị trường / chỉ' })
  await expect(marketRow.locator('dd')).toContainText('10.000.000')

  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()
  await expect(page.getByText('Cách định giá vàng')).toHaveCount(0)
  await expect(page.getByText('Giá cửa hàng mua vào')).toHaveCount(0)
})

test('colours balance-sheet holdings by gain and loss', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()

  const addStock = async (name: string, price: string) => {
    await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
    await page.getByLabel('Tên', { exact: true }).fill(name)
    await page.getByLabel('Nhóm').selectOption('stocks')
    await page.getByLabel('Số lượng', { exact: true }).fill('100')
    await page.getByLabel('Giá hiện tại', { exact: true }).fill(price)
    await page.getByLabel('Giá mua', { exact: true }).fill('30000')
    await page.getByRole('button', { name: 'Lưu tài sản' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }

  await addStock('Gainer', '40000')
  await addStock('Loser', '20000')

  await page.getByRole('link', { name: 'Tổng quan' }).click()
  const sheet = page.locator('.balance-sheet')
  const winner = sheet.locator('.balance-item', { hasText: 'Gainer' })
  const loser = sheet.locator('.balance-item', { hasText: 'Loser' })

  await expect(winner.locator('.balance-delta.is-up')).toHaveCount(1)
  await expect(loser.locator('.balance-delta.is-down')).toHaveCount(1)
  await expect(winner.locator('.balance-delta')).toContainText('33,3%')
  await expect(loser.locator('.balance-delta')).toContainText('33,3%')
  await expect(sheet.locator('.balance-group-values .balance-delta')).toHaveCount(2)
  await expect(sheet.locator('.balance-trend')).toHaveCount(0)

  const deltaLayouts = await sheet.locator('.balance-delta').evaluateAll((deltas) =>
    deltas.map((delta) => {
      const value = delta.parentElement?.querySelector<HTMLElement>(':scope > .num')
      if (!value) throw new Error('Gain/loss amount has no associated value')
      const valueBox = value.getBoundingClientRect()
      const deltaBox = delta.getBoundingClientRect()
      const valueFontSize = Number.parseFloat(getComputedStyle(value).fontSize)
      const deltaFontSize = Number.parseFloat(getComputedStyle(delta).fontSize)
      return {
        isBelow: deltaBox.top >= valueBox.bottom,
        fontRatio: deltaFontSize / valueFontSize,
      }
    }),
  )
  expect(deltaLayouts.length).toBeGreaterThan(0)
  expect(deltaLayouts.every(({ isBelow, fontRatio }) => isBelow && fontRatio < 0.8)).toBe(true)

  const [upColor, downColor] = await Promise.all([
    winner.locator('.balance-delta').evaluate((element) => getComputedStyle(element).color),
    loser.locator('.balance-delta').evaluate((element) => getComputedStyle(element).color),
  ])
  expect(upColor).not.toBe(downColor)
})

test('deletes an asset after confirmation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('button', { name: 'Xóa Wallet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Các kỳ số liệu và nhật ký giao dịch trước đó vẫn được giữ lại.')
  await dialog.getByRole('button', { name: 'Xóa' }).click()

  await expect(page.locator('.asset-row')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Thêm tài sản đầu tiên' })).toBeVisible()
  await expect(page.getByText('Đã xóa tài sản')).toBeVisible()
})

test('shows the Vietnamese interface without a language switch', async ({ page }) => {
  await page.goto('/')

  await expect(
    page.getByRole('heading', {
      name: 'Quản lý tài sản ròng của bạn, dữ liệu chỉ lưu trên thiết bị của bạn.',
    }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tiếng Anh' })).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')

  await page.reload()
  await expect(
    page.getByRole('heading', {
      name: 'Quản lý tài sản ròng của bạn, dữ liệu chỉ lưu trên thiết bị của bạn.',
    }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm tài sản đầu tiên' })).toBeVisible()
})

test('records income and captures a quarterly snapshot', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  await page.getByRole('link', { name: 'Thêm tài sản' }).first().click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('link', { name: 'Hoạt động' }).click()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('Số tiền', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Lưu hoạt động' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Báo cáo' }).click()
  await expect(page.getByRole('heading', { name: 'Báo cáo' })).toBeVisible()

  const headerActions = page.locator('.report-header-actions > .btn')
  const emptyActions = page.locator('.report-empty-actions > .btn')
  await expect(headerActions).toHaveCount(4)
  await expect(emptyActions).toHaveCount(3)
  const headerWidths = await headerActions.evaluateAll((buttons) =>
    buttons.map((button) => Math.round(button.getBoundingClientRect().width)),
  )
  const emptyWidths = await emptyActions.evaluateAll((buttons) =>
    buttons.map((button) => Math.round(button.getBoundingClientRect().width)),
  )
  expect(new Set(headerWidths).size).toBe(1)
  expect(new Set(emptyWidths).size).toBe(1)

  if ((await page.evaluate(() => window.innerWidth)) > 700) {
    const headerRows = await headerActions.evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    )
    const emptyRows = await emptyActions.evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
    )
    expect(new Set(headerRows).size).toBe(1)
    expect(new Set(emptyRows).size).toBe(1)
  }

  await page.getByRole('button', { name: 'Chốt quý hiện tại' }).first().click()
  const periodPicker = page.getByRole('combobox', { name: 'Kỳ' })
  await expect(periodPicker).toHaveValue(/^\d{4}-Q\d$/)
  const capturedPeriod = await periodPicker.inputValue()
  const periodLabel = page.locator('label[for="report-period"]')
  const bridgeTitle = page.getByRole('heading', { name: 'Các yếu tố làm thay đổi tài sản ròng' })
  const [periodLabelFont, bridgeTitleFont] = await Promise.all([
    periodLabel.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.fontFamily, style.fontSize, style.fontWeight, style.letterSpacing]
    }),
    bridgeTitle.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.fontFamily, style.fontSize, style.fontWeight, style.letterSpacing]
    }),
  ])
  expect(periodLabelFont).toEqual(bridgeTitleFont)
  const [periodLabelCenter, periodPickerCenter] = await Promise.all([
    periodLabel.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return rect.top + rect.height / 2
    }),
    periodPicker.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return rect.top + rect.height / 2
    }),
  ])
  expect(Math.abs(periodLabelCenter - periodPickerCenter)).toBeLessThan(1)

  const previousYear = Number(capturedPeriod.slice(0, 4)) - 1
  for (const quarter of [1, 2, 3]) {
    await page.getByRole('button', { name: 'Thêm kỳ trước' }).click()
    await page.getByLabel('Năm', { exact: true }).selectOption(String(previousYear))
    await page.getByLabel('Quý', { exact: true }).selectOption(String(quarter))
    await page.getByLabel('Tiền mặt', { exact: true }).fill(String(quarter * 10000000))
    await page.getByRole('button', { name: 'Lưu kỳ' }).click()
    await expect(periodPicker.locator('option')).toHaveCount(quarter + 1)
  }

  await expect(periodPicker).toHaveValue(`${previousYear}-Q3`)
  const capturedLabel = await periodPicker
    .locator(`option[value="${capturedPeriod}"]`)
    .textContent()
  if (capturedLabel === null) throw new Error('Captured period option is missing')
  await periodPicker.selectOption(capturedPeriod)
  await expect(page.locator('.report-total .eyebrow')).toHaveText(capturedLabel.trim())
  const historyCard = page.locator('.report-snapshots')
  const historyTitle = historyCard.getByRole('heading', { name: 'Tất cả kỳ' })
  const [historyCardBox, historyTitleBox] = await Promise.all([
    historyCard.boundingBox(),
    historyTitle.boundingBox(),
  ])
  if (!historyCardBox || !historyTitleBox) throw new Error('Snapshot history title is not visible')
  expect(historyTitleBox.x - historyCardBox.x).toBeGreaterThan(10)
  expect(historyTitleBox.y - historyCardBox.y).toBeGreaterThan(10)

  const axisLabels = page.locator('.trend-chart .chart-x-label')
  await expect(axisLabels).toHaveCount(4)
  await expect(axisLabels.nth(2)).toHaveText(`Quý 3/${previousYear}`)
  await expect(page.locator('.trend-chart .chart-axis-x')).toHaveCount(1)
  const valueAxisLabels = page.locator('.trend-chart .chart-y-label')
  await expect(valueAxisLabels).toHaveCount(3)
  await expect(valueAxisLabels.first()).toHaveAttribute('text-anchor', 'end')
  await expect(valueAxisLabels.last()).toHaveAttribute('text-anchor', 'end')
  const xAxisStart = Number(
    await page.locator('.trend-chart .chart-axis-x').getAttribute('x1'),
  )
  const valueLabelPosition = Number(await valueAxisLabels.first().getAttribute('x'))
  expect(valueLabelPosition).toBeLessThan(xAxisStart)
  const [bottomValueLabelRight, finalDateLabelLeft] = await Promise.all([
    valueAxisLabels.first().evaluate((element) => element.getBoundingClientRect().right),
    axisLabels.last().evaluate((element) => element.getBoundingClientRect().left),
  ])
  expect(bottomValueLabelRight).toBeLessThan(finalDateLabelLeft)

  const [fromDateBox, toDateBox] = await Promise.all([
    page.locator('#trend-from-date').boundingBox(),
    page.locator('#trend-to-date').boundingBox(),
  ])
  if (!fromDateBox || !toDateBox) throw new Error('Trend date range is not visible')
  expect(fromDateBox.x + fromDateBox.width).toBeLessThanOrEqual(toDateBox.x)
  const viewport = page.viewportSize()
  if (viewport) {
    expect(fromDateBox.x).toBeGreaterThanOrEqual(0)
    expect(toDateBox.x + toDateBox.width).toBeLessThanOrEqual(viewport.width)
  }

  const dateLabelSize = await axisLabels.first().evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).fontSize),
  )
  const valueLabelSize = await page
    .locator('.trend-chart .chart-label:not(.chart-x-label)')
    .first()
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
  expect(dateLabelSize).toBe(valueLabelSize)
  expect(dateLabelSize).toBeLessThan(9)

  const thirdColumn = page.locator('.trend-chart .trend-chart-column').nth(2)
  const thirdPeriodPoint = thirdColumn.locator('.trend-chart-segment').first()
  await thirdPeriodPoint.click()
  await expect(thirdPeriodPoint).toHaveAttribute('aria-pressed', 'true')
  const pointFocusStyle = await thirdPeriodPoint.evaluate((element) => {
    const style = getComputedStyle(element)
    return { outline: style.outlineStyle, stroke: style.stroke }
  })
  expect(pointFocusStyle).toEqual({ outline: 'none', stroke: 'none' })
  const trendTooltip = page.locator('.trend-tooltip')
  await expect(trendTooltip).toBeVisible()
  await expect(trendTooltip).toContainText(`Quý 3/${previousYear}`)
  await expect(trendTooltip).toContainText('Tổng tài sản')
  await expect(trendTooltip).toContainText('Tiền mặt')
  await expect(trendTooltip).toContainText('Thay đổi')
  const [chartBox, summaryBox] = await Promise.all([
    page.locator('.trend-chart svg').boundingBox(),
    trendTooltip.boundingBox(),
  ])
  if (!chartBox || !summaryBox) throw new Error('Trend chart summary is not visible')
  if ((await page.evaluate(() => window.innerWidth)) > 700) {
    expect(summaryBox.x).toBeGreaterThanOrEqual(chartBox.x + chartBox.width)
  } else {
    expect(summaryBox.y).toBeGreaterThanOrEqual(chartBox.y + chartBox.height)
  }
  await page.mouse.move(0, 0)
  await expect(trendTooltip).toContainText(`Quý 3/${previousYear}`)
})

test('colours the net-worth bridge and shows QoQ/YoY per asset category in reports', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Báo cáo', exact: true }).click()

  const addSnapshot = async (
    year: number,
    quarter: number,
    cash: string,
    stocks: string,
  ) => {
    await page.getByRole('button', { name: 'Thêm kỳ trước' }).first().click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('Năm', { exact: true }).selectOption(String(year))
    await dialog.getByLabel('Quý', { exact: true }).selectOption(String(quarter))
    await dialog.getByLabel('Tiền mặt', { exact: true }).fill(cash)
    await dialog.getByLabel('Cổ phiếu', { exact: true }).fill(stocks)
    await dialog.getByRole('button', { name: 'Lưu kỳ' }).click()
    await expect(dialog).toBeHidden()
  }

  await addSnapshot(2025, 1, '100000000', '50000000')
  await addSnapshot(2025, 4, '200000000', '100000000')
  await addSnapshot(2026, 1, '120000000', '150000000')

  const sheet = page.locator('.balance-sheet')
  const cashRow = sheet.locator('.balance-category-item', { hasText: 'Tiền mặt' })
  const stockRow = sheet.locator('.balance-category-item', { hasText: 'Cổ phiếu' })
  await expect(cashRow.locator('.balance-comparison')).toContainText('QoQ')
  await expect(cashRow.locator('.balance-comparison')).toContainText('−40%')
  await expect(cashRow.locator('.balance-comparison')).toContainText('YoY')
  await expect(cashRow.locator('.balance-comparison')).toContainText('+20%')
  await expect(cashRow.locator('.balance-comparison-value.neg')).toHaveCount(1)
  await expect(stockRow.locator('.balance-comparison')).toContainText('+50%')
  await expect(stockRow.locator('.balance-comparison')).toContainText('+200%')
  await expect(stockRow.locator('.balance-comparison-value.pos')).toHaveCount(2)

  const investmentGroup = sheet.locator('.balance-group').nth(1)
  await expect(investmentGroup.locator('.balance-subgroup')).toHaveCount(0)
  await expect(investmentGroup.locator('.balance-category-item')).toHaveCount(1)

  const changeRow = page.locator('.bridge-row', { hasText: 'Thay đổi tài sản ròng' })
  await expect(changeRow.locator('.num')).toHaveClass(/neg/)

  await page.getByRole('combobox', { name: 'Kỳ' }).selectOption('2025-Q4')
  await expect(changeRow.locator('.num')).toHaveClass(/pos/)

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  }
})

test('opens the pre-earnings simulator from Tools', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Công cụ' })).toBeVisible()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()
  await expect(page.getByRole('heading', { name: 'Mô phỏng trước BCTC' })).toBeVisible()
  await expect(page.getByText(/3\.000 cp/).first()).toBeVisible()
  const expectedTrimPrice = page.getByLabel('Giá bán khi hạ tỷ trọng')
  await expect(expectedTrimPrice).toBeVisible()
  const fieldCardTitle = await expectedTrimPrice.evaluate(
    (input) => input.closest('section.card')?.querySelector('.card-title')?.textContent,
  )
  expect(fieldCardTitle).toBe('2. Kế hoạch hạ tỷ trọng')
  await expect(page.locator('#pe-cash-rate, #pe-cash-days')).toHaveCount(0)
  await expect(page.getByText(/lãi tiền mặt/i)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Hòa vốn' })).toBeVisible()
})

test('removes the open-tool label from the tools page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Công cụ' })).toBeVisible()

  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.getByText('Mở công cụ')).toHaveCount(0)
    await expect(page.locator('.tool-card-open')).toHaveCount(0)
  }
})

test('keeps post-earnings result values on one line', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  const values = page.locator('.pre-earnings-page .tool-tiles .tool-tile .v')
  await expect(page.getByRole('heading', { name: 'Kết quả sau BCTC', exact: true })).toBeVisible()
  await expect(values).not.toHaveCount(0)
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 })
    const lineMetrics = await values.evaluateAll((elements) =>
      elements.map((element) => ({
        whiteSpace: getComputedStyle(element).whiteSpace,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      })),
    )

    expect(lineMetrics.length).toBeGreaterThan(0)
    for (const metric of lineMetrics) {
      expect(metric.whiteSpace).toBe('nowrap')
      expect(metric.scrollHeight).toBeLessThanOrEqual(metric.clientHeight + 1)
      expect(metric.scrollWidth).toBeLessThanOrEqual(metric.clientWidth + 1)
    }
  }
})

test('adds journal input hints and widens the date field', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  const journal = page.locator('#pre-earnings-journal')
  await journal.scrollIntoViewIfNeeded()
  await expect(journal.locator('#pre-earnings-journal-ticker')).toHaveAttribute(
    'placeholder',
    'VD: FPT',
  )
  await expect(journal.locator('#pre-earnings-journal-note')).toHaveAttribute(
    'placeholder',
    'VD: phản ứng sau BCTC',
  )

  const dateInput = journal.locator('#pre-earnings-journal-date')
  const dateBox = await dateInput.boundingBox()
  expect(dateBox?.width).toBeGreaterThanOrEqual(170)
})

test('allows replacing a cleared number in the pre-earnings simulator', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  const sharesInput = page.getByLabel('Số cổ phiếu đang nắm giữ')
  await sharesInput.click()
  await sharesInput.press('End')
  for (let index = 0; index < 10; index += 1) {
    await sharesInput.press('Backspace')
  }
  await expect(sharesInput).toHaveValue('')
  await sharesInput.press('Tab')
  await expect(sharesInput).toHaveValue('')
  await sharesInput.focus()
  await sharesInput.pressSequentially('12345')

  await expect(sharesInput).toHaveValue('12345')
  await sharesInput.press('Tab')
  await expect(sharesInput).toHaveValue('12.345')
})

test('keeps the pre-earnings page within every required mobile viewport', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#/tools/pre-earnings')
    await page.waitForLoadState('networkidle')

    const documentWidth = await page.locator('html').evaluate((element) => element.scrollWidth)
    expect(documentWidth).toBeLessThanOrEqual(width)
  }
})

test('uses one-column mobile layout and compact 38px form controls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.locator('.mobile-settings').click()
  await page.locator('.settings-row').first().waitFor()

  const headerTarget = await page.locator('.mobile-settings').boundingBox()
  expect(headerTarget).not.toBeNull()
  expect(headerTarget?.width ?? 0).toBeGreaterThanOrEqual(43.99)
  expect(headerTarget?.height ?? 0).toBeGreaterThanOrEqual(43.99)

  const controlHeights = await page.evaluate(() =>
    ['.segment', '.btn', '.input'].map((selector) => {
      const element = document.querySelector(selector)
      return element ? Math.round(element.getBoundingClientRect().height * 100) / 100 : null
    }),
  )
  for (const height of controlHeights) {
    expect(height).not.toBeNull()
    expect(height ?? 0).toBeGreaterThanOrEqual(37.99)
    expect(height ?? 0).toBeLessThanOrEqual(38.01)
  }

  for (const width of [768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await page.locator('.mobile-settings').click()
    await page.locator('.settings-row').first().waitFor()

    const settingsDirection = await page.locator('.settings-row').first().evaluate(
      (element) => getComputedStyle(element).flexDirection,
    )
    expect(settingsDirection).toBe('column')

    await page.locator('.tabbar').getByRole('link', { name: 'Tổng quan', exact: true }).click()
    await page.locator('.page-actions').waitFor()
    const actionColumns = await page.locator('.page-actions').evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns,
    )
    expect(actionColumns.split(' ').length).toBe(1)
  }
})

test('does not clip Vietnamese navigation labels at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const clippedLabels = await page.locator('.tab span').evaluateAll((elements) =>
    elements.filter((element) => element.scrollWidth > element.clientWidth).map(
      (element) => element.textContent,
    ),
  )
  expect(clippedLabels).toEqual([])
})

test('replaces By group with This quarter and removes recent activity on the overview', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await page.getByRole('link', { name: 'Tổng quan' }).click()
  await expect(page.getByRole('heading', { name: 'Phân bổ' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Hoạt động quý này' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Theo nhóm' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Hoạt động gần đây' })).toHaveCount(0)
  await expect(page.locator('.group-grid')).toHaveCount(0)

  for (const width of [320, 390, 430, 700, 900, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  }
})

test('shows two data counts per row on mobile settings', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await expect(page.getByRole('heading', { name: 'Tổng quan' })).toBeVisible()
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()
  await page.locator('.count-grid').waitFor()
  await expect(page.getByRole('heading', { name: 'Sao lưu đám mây' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Kết nối Google Drive' })).toHaveCount(0)

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 900 })
    const columns = await page
      .locator('.count-grid')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)
    expect(columns).toBe(2)
    const clipped = await page.locator('.count-grid > div').evaluateAll((cells) =>
      cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).length,
    )
    expect(clipped).toBe(0)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  }

  await page.setViewportSize({ width: 1280, height: 900 })
  const desktopColumns = await page
    .locator('.count-grid')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)
  expect(desktopColumns).toBe(6)
})

test('shows the normal semantic app version', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.locator('.mobile-settings').click()

  await expect(page.locator('.about-list dd').first()).toHaveText(/^1\.\d+\.\d+$/)
})

test('keeps the overview privacy toggle circular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const toggle = page.locator('.overview-privacy-toggle')
  const box = await toggle.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(26.99)
  expect(box?.width ?? 0).toBeLessThanOrEqual(27.01)
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(26.99)
  expect(box?.height ?? 0).toBeLessThanOrEqual(27.01)
  expect(Math.abs((box?.width ?? 0) - (box?.height ?? 0))).toBeLessThanOrEqual(0.01)
  await expect(toggle).toHaveCSS('border-radius', '50%')

  const assetsTracked = page
    .locator('.hero-stat')
    .filter({ hasText: 'Tài sản hiện tại' })
    .locator('strong')
  await expect(assetsTracked).toHaveText('0')
  await toggle.click()
  await expect(assetsTracked).toHaveText('***')
  await toggle.click()
  await expect(assetsTracked).toHaveText('0')

  await page.setViewportSize({ width: 1280, height: 900 })
  const desktopBox = await toggle.boundingBox()
  expect(desktopBox?.width ?? 0).toBeGreaterThanOrEqual(28.99)
  expect(desktopBox?.width ?? 0).toBeLessThanOrEqual(29.01)
  expect(desktopBox?.height ?? 0).toBeGreaterThanOrEqual(28.99)
  expect(desktopBox?.height ?? 0).toBeLessThanOrEqual(29.01)
})

test('places the maximum-loss input beside the current ticker on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  await page.locator('#pe-max-loss').scrollIntoViewIfNeeded()
  const alignment = await page.evaluate(() => {
    const ticker = document.querySelector('#pre-earnings-ticker')?.closest('.tool-extra-control')
    const maxLoss = document.querySelector('#pe-max-loss')?.closest('.field')
    const tickerInput = document.querySelector('#pre-earnings-ticker')
    const maxLossInput = document.querySelector('#pe-max-loss')
    const commonMoveInput = document.querySelector('#pre-earnings-shock')
    if (!ticker || !maxLoss || !tickerInput || !maxLossInput || !commonMoveInput) return null

    const tickerRect = ticker.getBoundingClientRect()
    const maxLossRect = maxLoss.getBoundingClientRect()
    const inputs = [tickerInput, maxLossInput, commonMoveInput].map((input) => {
      const { width, height, y } = input.getBoundingClientRect()
      return { width: Math.round(width), height: Math.round(height), y: Math.round(y) }
    })
    return {
      horizontalOrder: maxLossRect.left > tickerRect.left,
      verticalOverlap:
        Math.min(tickerRect.bottom, maxLossRect.bottom) -
        Math.max(tickerRect.top, maxLossRect.top),
      inputs,
    }
  })

  expect(alignment).not.toBeNull()
  expect(alignment?.horizontalOrder).toBe(true)
  expect(alignment?.verticalOverlap).toBeGreaterThan(0)
  expect(new Set(alignment?.inputs.map(({ width }) => width)).size).toBe(1)
  expect(new Set(alignment?.inputs.map(({ height }) => height)).size).toBe(1)
  expect(new Set(alignment?.inputs.map(({ y }) => y)).size).toBe(1)
})

test('formats Pre-Earnings numbers and keeps action buttons the same size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  const sharesInput = page.locator('#pe-shares')
  await expect(sharesInput).toHaveValue('10.000')
  await sharesInput.click()
  await sharesInput.press('End')
  for (let index = 0; index < 10; index += 1) {
    await sharesInput.press('Backspace')
  }
  await expect(sharesInput).toHaveValue('')
  await sharesInput.pressSequentially('1000000')
  await sharesInput.press('Tab')
  await expect(sharesInput).toHaveValue('1.000.000')

  await sharesInput.blur()
  await sharesInput.focus()
  await expect(sharesInput).toHaveValue('1.000.000')
  await sharesInput.press('End')
  await sharesInput.pressSequentially('0')
  await expect(sharesInput).toHaveValue('10000000')
  await sharesInput.press('Tab')
  await expect(sharesInput).toHaveValue('10.000.000')

  const maxLossInput = page.locator('#pe-max-loss')
  await expect(maxLossInput).toHaveValue('10.000.000')
  await maxLossInput.click()
  await maxLossInput.evaluate((input: HTMLInputElement) => input.setSelectionRange(1, 2))
  await maxLossInput.pressSequentially('5')
  await maxLossInput.press('Tab')
  await expect(maxLossInput).toHaveValue('15.000.000')

  const pageButtonWidths = await page
    .locator('.pre-earnings-page .page-actions > .btn')
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().width)),
    )
  expect(new Set(pageButtonWidths).size).toBe(1)

  const portfolio = page.locator('#pre-earnings-portfolio')
  await portfolio.getByRole('button', { name: 'Thêm dòng' }).click()
  const holdingRow = portfolio.locator('table').first().locator('tbody tr').first()
  const holdingShares = holdingRow.getByLabel('Số CP')
  await holdingShares.click()
  await holdingShares.press('End')
  for (let index = 0; index < 10; index += 1) {
    await holdingShares.press('Backspace')
  }
  await expect(holdingShares).toHaveValue('')
  await holdingShares.pressSequentially('1000000')
  await holdingShares.press('Tab')
  await expect(holdingShares).toHaveValue('1.000.000')

  await holdingShares.click()
  await holdingShares.press('End')
  await holdingShares.pressSequentially('0')
  await holdingShares.press('Tab')
  await expect(holdingShares).toHaveValue('10.000.000')

  const holdingInputSizes = await holdingRow
    .locator('.tool-extra-input')
    .evaluateAll((inputs) =>
      inputs.map((input) => {
        const { width, height, y } = input.getBoundingClientRect()
        return {
          width: Math.round(width),
          height: Math.round(height),
          y: Math.round(y),
        }
      }),
    )
  expect(holdingInputSizes).toHaveLength(7)
  expect(new Set(holdingInputSizes.map(({ width }) => width)).size).toBe(1)
  expect(new Set(holdingInputSizes.map(({ height }) => height)).size).toBe(1)
  expect(new Set(holdingInputSizes.map(({ y }) => y)).size).toBe(1)

  const portfolioActionWidths = await portfolio
    .locator('.card-actions > .tool-extra-actions > .btn')
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().width)),
    )
  expect(new Set(portfolioActionWidths).size).toBe(1)
})

test('saves plans, records outcomes, and restores a simulator backup', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Mô phỏng trước BCTC/ }).click()

  await page.getByLabel('Tên kế hoạch').fill('Fallback plan')
  await page.getByRole('button', { name: 'Lưu kế hoạch hiện tại' }).click()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toBeVisible()

  await page.getByRole('button', { name: 'Thêm dòng' }).click()
  const holdingRow = page.locator('#pre-earnings-portfolio table').first().locator('tbody tr').first()
  await holdingRow.getByLabel('Mã').fill('XYZ')
  await holdingRow.getByLabel('Số CP').fill('100')
  await holdingRow.getByLabel('Giá vốn').fill('10000')
  await holdingRow.getByLabel('Giá hiện tại').fill('12000')
  await expect(page.locator('#pre-earnings-portfolio').getByRole('cell', { name: 'XYZ' }).last()).toBeVisible()

  await page.getByLabel('Giá thực tế sau BCTC').fill('16000')
  await page.locator('#pre-earnings-journal').getByLabel('Mã').fill('ABC')
  await page.getByRole('button', { name: 'Ghi kết quả hiện tại' }).click()
  await expect(page.getByRole('cell', { name: 'ABC' })).toBeVisible()

  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Sao lưu JSON' }).click(),
  ])
  const backupPath = await backup.path()
  expect(backupPath).not.toBeNull()

  await page.locator('#pre-earnings-plans').getByRole('button', { name: 'Xóa' }).click()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toHaveCount(0)
  await page.locator('input[type="file"]').setInputFiles(backupPath!)
  await expect(page.getByText('Đã khôi phục dữ liệu từ file.')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'ABC' })).toBeVisible()
  await expect(page.locator('#pre-earnings-portfolio').getByRole('cell', { name: 'XYZ' }).last()).toBeVisible()
})

test('exports a PDF report for the full history', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Thêm tài sản' }).first().click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('link', { name: 'Báo cáo', exact: true }).click()
  await page.getByRole('button', { name: 'Xuất PDF' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('radio', { name: /Báo cáo đầy đủ/ }).check()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Tải PDF' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^asset-report-full-\d{4}-\d{2}-\d{2}\.pdf$/)
  const path = await download.path()
  const { readFileSync } = await import('node:fs')
  expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-')
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('shows live gold prices in the selected unit and keeps mobile navigation compact', async ({
  page,
}) => {
  await page.route('https://www.vang.today/api/prices', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        timestamp: 1_798_000_000,
        prices: {
          SJL1L10: { buy: 129_500_000, sell: 136_000_000, currency: 'VND' },
          SJ9999: { buy: 130_800_000, sell: 135_800_000, currency: 'VND' },
        },
      }),
    }),
  )

  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Giá vàng/ }).click()
  await expect(page.getByRole('heading', { name: 'Giá vàng' })).toBeVisible()
  await expect(page.locator('.gold-price-row')).toHaveCount(2)
  await expect(page.locator('.gold-price-row').first()).toContainText('129.500.000')
  await expect(page.locator('.tabbar .tab')).toHaveCount(5)
  await expect(page.locator('.mobile-settings')).toHaveAttribute('href', '#/settings')

  await page.getByRole('button', { name: 'chỉ' }).click()
  await expect(page.locator('.gold-price-row').first()).toContainText('12.950.000')
  await expect(page.locator('.gold-price-row').first()).toContainText('13.600.000')
})

test('confirms trade cash settlement and reverses it when undoing the latest fill', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()

  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Bank account')
  await page.getByLabel('Giá trị', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: 'Nhật ký giao dịch cổ phiếu' }).click()
  await expect(page.getByRole('heading', { name: 'Nhật ký giao dịch cổ phiếu' })).toBeVisible()
  await expect(page.getByLabel('Phí (%)')).toHaveValue('0.15')

  await page.getByLabel('Mã').fill('FPT')
  await page.getByLabel('Số lượng (cổ phiếu)').fill('10')
  await page.getByLabel('Giá khớp').fill('100000')
  await page.getByRole('button', { name: 'Lưu khớp lệnh' }).click()

  let dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Chi ra (gồm phí và thuế)')
  await expect(dialog).toContainText('1.001.500')
  await expect(dialog.getByText('3.998.500')).toBeVisible()
  await dialog.getByRole('button', { name: 'Xác nhận & lưu' }).click()
  await expect(page.getByText('Đã lưu khớp lệnh và cập nhật tài sản.')).toBeVisible()

  await page.getByRole('button', { name: 'Bán', exact: true }).click()
  await page.getByLabel('Số lượng (cổ phiếu)').fill('10')
  await page.getByLabel('Giá khớp').fill('110000')
  await page.getByRole('button', { name: 'Lưu khớp lệnh' }).click()

  dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Thu về (sau phí và thuế)')
  await expect(dialog).toContainText('1.097.250')
  await expect(dialog.locator('.trade-cash-toggle input')).toBeChecked()
  await dialog.getByRole('button', { name: 'Xác nhận & lưu' }).click()

  await page.getByRole('button', { name: 'Xóa lần khớp lệnh' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Hoàn tác khớp lệnh' }).click()
  await expect(page.getByText('Đã xóa khớp lệnh mới nhất và khôi phục vị thế.')).toBeVisible()

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await expect(
    page.locator('.asset-row').filter({ hasText: 'Bank account' }),
  ).toContainText('3.998.500')
  await expect(
    page.locator('.asset-row').filter({ hasText: 'Tiền bán cổ phiếu' }),
  ).toContainText('0')
})

test('keeps the assets page aligned when switching between assets and liabilities', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()

  const pageBounds = async () =>
    page.locator('.page').evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return { left, right }
    })

  await page.getByRole('button', { name: 'Nợ', exact: true }).click()
  const liabilitiesBounds = await pageBounds()
  await page.getByRole('button', { name: 'Tài sản', exact: true }).click()
  const assetsBounds = await pageBounds()

  expect(assetsBounds).toEqual(liabilitiesBounds)
})

test('shows colored quarter flows, cash surplus, and equal-height overview cards', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('100000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('link', { name: 'Hoạt động', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await page.getByLabel('Loại', { exact: true }).selectOption('income')
  await page.getByLabel('Số tiền', { exact: true }).fill('10000000')
  await page.getByRole('button', { name: 'Lưu hoạt động' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await page.getByLabel('Loại', { exact: true }).selectOption('expense')
  await page.getByLabel('Số tiền', { exact: true }).fill('3000000')
  await page.getByRole('button', { name: 'Lưu hoạt động' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  const quarterCard = page.locator('.overview-quarter-card')
  const allocationCard = page.locator('.overview-top-grid > .card').first()
  const row = (label: string) =>
    quarterCard.locator('.flow-list > div').filter({ hasText: label })
  await expect(row('Thu nhập').locator('.num')).toHaveClass(/pos/)
  await expect(row('Chi tiêu').locator('.num')).toHaveClass(/neg/)
  const surplusRow = row('Thặng dư thu/chi')
  await expect(surplusRow).toBeVisible()
  await expect(surplusRow.locator('.num')).toHaveClass(/pos/)
  await expect(surplusRow).toContainText('7.000.000')

  const [allocationBox, quarterBox, surplusBox] = await Promise.all([
    allocationCard.boundingBox(),
    quarterCard.boundingBox(),
    surplusRow.boundingBox(),
  ])
  expect(allocationBox).not.toBeNull()
  expect(quarterBox).not.toBeNull()
  expect(surplusBox).not.toBeNull()
  expect(Math.abs(allocationBox!.height - quarterBox!.height)).toBeLessThanOrEqual(1)
  const bottomGap = quarterBox!.y + quarterBox!.height - (surplusBox!.y + surplusBox!.height)
  expect(bottomGap).toBeGreaterThanOrEqual(10)
  expect(bottomGap).toBeLessThanOrEqual(20)
})

test('shows monthly and period surplus on activity and persists the overview surplus switch', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Thêm tài sản đầu tiên' }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Wallet')
  await page.getByLabel('Giá trị', { exact: true }).fill('100000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('link', { name: 'Hoạt động', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await page.getByLabel('Loại', { exact: true }).selectOption('income')
  await page.getByLabel('Số tiền', { exact: true }).fill('10000000')
  await page.getByRole('button', { name: 'Lưu hoạt động' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await page.getByLabel('Loại', { exact: true }).selectOption('expense')
  await page.getByLabel('Số tiền', { exact: true }).fill('3000000')
  await page.getByRole('button', { name: 'Lưu hoạt động' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await expect(
    page.locator('.stat-chip').filter({ hasText: 'Tiết kiệm' }),
  ).toHaveCount(0)
  const monthCard = page.locator('.activity-card').first()
  const monthSummary = monthCard.locator('.activity-month-summary')
  await expect(monthSummary).toContainText('Thặng dư thu/chi')
  await expect(monthSummary.locator('.num')).toHaveClass(/pos/)
  await expect(monthSummary).toContainText('7.000.000')

  const surplusCard = page.locator('.activity-surplus-card')
  await expect(surplusCard).toContainText('Tổng thu')
  await expect(surplusCard).toContainText('Tổng chi')
  await expect(surplusCard).toContainText('7.000.000')
  await page.locator('#activity-surplus-scope').selectOption('1')
  await expect(surplusCard).toContainText('Quý 1/')
  await expect(surplusCard.locator('.activity-surplus-summary .is-strong .num')).toContainText(
    '0',
  )
  await page.locator('#activity-surplus-scope').selectOption('all')

  await page.getByRole('link', { name: 'Tổng quan', exact: true }).click()
  const toggle = page.getByRole('switch', {
    name: 'Thể hiện thặng dư thu/chi vào biến động tài sản',
  })
  await expect(toggle).toBeChecked()
  await expect(page.getByRole('heading', { name: 'Báo cáo thu chi' })).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Phân tích biến động tài sản ròng' }),
  ).toHaveCount(0)

  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(page.locator('.balance-summary')).toContainText('100.000.000')

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
  }

  await page.reload()
  await expect(
    page.getByRole('switch', {
      name: 'Thể hiện thặng dư thu/chi vào biến động tài sản',
    }),
  ).not.toBeChecked()
})
