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
  await page.getByRole('button', { name: 'Explore overview' }).click()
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
  await page.getByRole('button', { name: 'Explore overview' }).click()

  await expect(page.locator('.tabbar')).toHaveCSS('bottom', '3.5px')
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
  await page.getByRole('button', { name: 'Explore overview' }).click()

  await expect(page.locator('.tabbar')).toHaveCSS('bottom', '7px')
})

test('removes the gray shadow below the mobile tabbar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()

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
  await page.getByRole('button', { name: 'Explore overview' }).click()

  const indicator = page.locator('.tabbar-indicator')
  const initialX = await indicator.evaluate((element) => element.getBoundingClientRect().x)
  await page.getByRole('link', { name: 'Assets', exact: true }).click()
  await expect(page.locator('.tab.is-active')).toContainText('Assets')
  await expect
    .poll(() => indicator.evaluate((element) => element.getBoundingClientRect().x))
    .toBeGreaterThan(initialX + 20)
})

test('stacks asset actions in mobile view and uses a row when there is room', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()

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

  await page.getByRole('link', { name: 'Assets', exact: true }).click()

  const actions = page.locator('.page-actions.assets-page-actions')
  const refresh = page.getByRole('button', { name: 'Refresh prices' })
  const add = page.getByRole('button', { name: 'Add asset' }).first()
  const refreshBox = await refresh.boundingBox()
  const addBox = await add.boundingBox()
  expect(refreshBox).not.toBeNull()
  expect(addBox).not.toBeNull()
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
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio concentration and stress test/ }).click()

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

  await expect(page.getByRole('heading', { name: 'Your net worth, in one quiet place.' })).toBeVisible()
  await page.getByRole('button', { name: 'Add my first asset' }).click()

  await expect(page).toHaveURL(/#\/assets$/)
  await expect(page.getByRole('heading', { name: 'Assets' })).toBeVisible()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Salary account')
  await page.getByLabel('Value', { exact: true }).fill('150000000')
  await page.getByRole('button', { name: 'Save asset' }).click()

  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('Salary account')).toBeVisible()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Reserve account')
  await page.getByLabel('Value', { exact: true }).fill('75000000')
  await page.getByRole('button', { name: 'Save asset' }).click()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Index fund')
  await page.getByLabel('Group').selectOption('stocks')
  await page.getByLabel('Quantity', { exact: true }).fill('10')
  await page.getByLabel('Current price', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Save asset' }).click()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Gold reserve')
  await page.getByLabel('Group').selectOption('gold')
  await page.getByLabel('Quantity', { exact: true }).fill('5')
  await page.getByLabel('Unit', { exact: true }).fill('chỉ')
  await page.getByLabel('Total amount paid').fill('50000000')
  await page.getByLabel('Current price', { exact: true }).fill('12000000')
  await page.getByRole('button', { name: 'Save asset' }).click()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Apartment')
  await page.getByLabel('Group').selectOption('realEstate')
  await page.getByLabel('Value', { exact: true }).fill('200000000')
  await page.getByRole('button', { name: 'Save asset' }).click()

  await page.getByRole('link', { name: 'Overview' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText(/150,000,000/).first()).toBeVisible()

  const balanceSheet = page.locator('.balance-sheet')
  const balanceGroups = balanceSheet.locator('.balance-group')
  await expect(balanceGroups).toHaveCount(2)
  const investmentGroup = balanceGroups.nth(1)
  await expect(investmentGroup.locator('.balance-subgroup-head')).toHaveText([
    /Stocks/,
    /Gold/,
    /Real estate/,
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
  await expect(page.getByText(/150,000,000/).first()).toBeVisible()

  const captureSnapshot = async (date?: string) => {
    await page.getByRole('button', { name: 'Capture by date' }).click()
    const dateInput = page.getByLabel('Snapshot date')
    const selectedDate = date ?? (await dateInput.getAttribute('max'))
    expect(selectedDate).not.toBeNull()
    await dateInput.fill(selectedDate!)
    await page.getByRole('button', { name: 'Save snapshot' }).click()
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

  await page.getByRole('button', { name: 'Hide amounts' }).click()
  await expect(page.getByRole('button', { name: 'Show amounts' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.hero-value')).toHaveText('***')
  await expect(page.locator('.delta-amount')).toHaveText('***')
  await expect(page.locator('.balance-summary')).toContainText('***')
  await expect(page.locator('.balance-column-head').nth(1)).toContainText('***')
  await expect(page.locator('.alloc-chart')).toContainText('***')
  await expect(page.locator('.group-grid')).toContainText('***')

  await page.getByRole('link', { name: 'Assets', exact: true }).click()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Show amounts' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.hero-value')).toHaveText('***')

  await page.getByRole('button', { name: 'Show amounts' }).click()
  await expect(page.locator('.hero-value')).not.toHaveText('***')

  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Portfolio concentration and stress test/ }).click()
  await page.locator('#portfolio-price-change').press('ArrowLeft')
  await expect(
    page.locator('.portfolio-risk-summary .tool-metric-value.gain-down'),
  ).toHaveCount(2)
})

test('shows investment price details per unit and spaces the data retention note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Add my first asset' }).click()

  const addAsset = async () => {
    await page.getByRole('button', { name: 'Add asset' }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
  }

  await addAsset()
  await page.getByLabel('Name', { exact: true }).fill('Test stock')
  await page.getByLabel('Group').selectOption('stocks')
  await page.getByLabel('Quantity', { exact: true }).fill('10')
  await page.getByLabel('Current price', { exact: true }).fill('5000000')
  await page.getByLabel('Buy price', { exact: true }).fill('4000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await addAsset()
  await page.getByLabel('Name', { exact: true }).fill('Test gold')
  await page.getByLabel('Group').selectOption('gold')
  await page.getByLabel('Quantity', { exact: true }).fill('5')
  await page.getByLabel('Unit', { exact: true }).fill('chỉ')
  await page.getByLabel('Total amount paid').fill('50000000')
  await page.getByLabel('Current price', { exact: true }).fill('12000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await expect(page.locator('.assets-card .group-title .legend-dot')).toHaveCount(2)
  await expect(page.locator('.asset-ident .legend-dot')).toHaveCount(0)

  const stockRow = page.locator('.asset-row').filter({ hasText: 'Test stock' })
  await stockRow.getByRole('button', { name: 'Show price details for Test stock' }).click()
  const stockDetails = stockRow.locator('.asset-price-details')
  await expect(stockDetails).toBeVisible()
  await expect(stockDetails).toContainText('Buy price / share')
  await expect(stockDetails).toContainText('4,000,000')
  await expect(stockDetails).toContainText('Market price / share')
  await expect(stockDetails).toContainText('5,000,000')

  const goldRow = page.locator('.asset-row').filter({ hasText: 'Test gold' })
  await goldRow.getByRole('button', { name: 'Show price details for Test gold' }).click()
  const goldDetails = goldRow.locator('.asset-price-details')
  await expect(goldDetails).toBeVisible()
  await expect(goldDetails).toContainText('Buy price / chỉ')
  await expect(goldDetails).toContainText('10,000,000')
  await expect(goldDetails).toContainText('Market price / chỉ')
  await expect(goldDetails).toContainText('12,000,000')

  await page.getByRole('link', { name: 'Settings', exact: true }).first().click()
  const retentionNote = page.locator('.data-retention-note')
  await expect(retentionNote).toBeVisible()
  const marginTop = await retentionNote.evaluate(
    (element) => Number.parseFloat(getComputedStyle(element).marginTop),
  )
  expect(marginTop).toBeGreaterThanOrEqual(10)
})

test('colours balance-sheet holdings by gain and loss', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add my first asset' }).click()

  const addStock = async (name: string, price: string) => {
    await page.getByRole('button', { name: 'Add asset' }).first().click()
    await page.getByLabel('Name', { exact: true }).fill(name)
    await page.getByLabel('Group').selectOption('stocks')
    await page.getByLabel('Quantity', { exact: true }).fill('100')
    await page.getByLabel('Current price', { exact: true }).fill(price)
    await page.getByLabel('Buy price', { exact: true }).fill('30000')
    await page.getByRole('button', { name: 'Save asset' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }

  await addStock('Gainer', '40000')
  await addStock('Loser', '20000')

  await page.getByRole('link', { name: 'Overview' }).click()
  const sheet = page.locator('.balance-sheet')
  const winner = sheet.locator('.balance-item', { hasText: 'Gainer' })
  const loser = sheet.locator('.balance-item', { hasText: 'Loser' })

  await expect(winner.locator('.balance-delta.is-up')).toHaveCount(1)
  await expect(loser.locator('.balance-delta.is-down')).toHaveCount(1)
  await expect(winner.locator('.balance-delta')).toContainText('33.3%')
  await expect(loser.locator('.balance-delta')).toContainText('33.3%')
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
  await page.getByRole('button', { name: 'Add my first asset' }).click()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Wallet')
  await page.getByLabel('Value', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('button', { name: 'Delete Wallet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('Past snapshots and journal entries are kept.')
  await dialog.getByRole('button', { name: 'Delete' }).click()

  await expect(page.locator('.asset-row')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Add your first asset' })).toBeVisible()
  await expect(page.getByText('Asset deleted')).toBeVisible()
})

test('switches to Vietnamese and remembers the choice', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('button', { name: 'Vietnamese' }).click()
  await expect(
    page.getByRole('heading', {
      name: 'Quản lý tài sản ròng của bạn, dữ liệu chỉ lưu trên thiết bị của bạn.',
    }),
  ).toBeVisible()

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
  await page.getByRole('button', { name: 'Explore overview' }).click()

  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await page.getByRole('link', { name: 'Add asset' }).first().click()
  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Wallet')
  await page.getByLabel('Value', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('link', { name: 'Activity' }).click()
  await page.getByRole('button', { name: 'Add activity' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByLabel('Amount', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Save activity' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Reports' }).click()
  await expect(page.getByRole('heading', { name: 'Reports' })).toBeVisible()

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

  await page.getByRole('button', { name: 'Capture current quarter' }).first().click()
  const periodPicker = page.getByRole('combobox', { name: 'Period' })
  await expect(periodPicker).toHaveValue(/^\d{4}-Q\d$/)
  const capturedPeriod = await periodPicker.inputValue()
  const periodLabel = page.locator('label[for="report-period"]')
  const bridgeTitle = page.getByRole('heading', { name: 'Net worth bridge' })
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
    await page.getByRole('button', { name: 'Add past period' }).click()
    await page.getByLabel('Year').selectOption(String(previousYear))
    await page.getByLabel('Quarter').selectOption(String(quarter))
    await page.getByLabel('Cash', { exact: true }).fill(String(quarter * 10000000))
    await page.getByRole('button', { name: 'Save snapshot' }).click()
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
  const historyTitle = historyCard.getByRole('heading', { name: 'All snapshots' })
  const [historyCardBox, historyTitleBox] = await Promise.all([
    historyCard.boundingBox(),
    historyTitle.boundingBox(),
  ])
  if (!historyCardBox || !historyTitleBox) throw new Error('Snapshot history title is not visible')
  expect(historyTitleBox.x - historyCardBox.x).toBeGreaterThan(10)
  expect(historyTitleBox.y - historyCardBox.y).toBeGreaterThan(10)

  const axisLabels = page.locator('.trend-chart .chart-x-label')
  await expect(axisLabels).toHaveCount(4)
  await expect(axisLabels.nth(2)).toHaveText(`Q3 ${previousYear}`)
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
  await expect(trendTooltip).toContainText(`Q3 ${previousYear}`)
  await expect(trendTooltip).toContainText('Total assets')
  await expect(trendTooltip).toContainText('Cash')
  await expect(trendTooltip).toContainText('Change')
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
  await expect(trendTooltip).toContainText(`Q3 ${previousYear}`)
})

test('opens the pre-earnings simulator from Tools', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tools' })).toBeVisible()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()
  await expect(page.getByRole('heading', { name: 'Pre-earnings simulator' })).toBeVisible()
  await expect(page.getByText(/3,000 shares/).first()).toBeVisible()
  const expectedTrimPrice = page.getByLabel('Expected trim price')
  await expect(expectedTrimPrice).toBeVisible()
  const fieldCardTitle = await expectedTrimPrice.evaluate(
    (input) => input.closest('section.card')?.querySelector('.card-title')?.textContent,
  )
  expect(fieldCardTitle).toBe('2. Trim plan')
  await expect(page.locator('#pe-cash-rate, #pe-cash-days')).toHaveCount(0)
  await expect(page.getByText(/cash interest/i)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Break-even' })).toBeVisible()
})

test('keeps post-earnings result values on one line', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

  const values = page.locator('.pre-earnings-page .tool-tiles .tool-tile .v')
  await expect(page.getByRole('heading', { name: 'Post-earnings result' })).toBeVisible()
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
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

  const journal = page.locator('#pre-earnings-journal')
  await journal.scrollIntoViewIfNeeded()
  await expect(journal.locator('#pre-earnings-journal-ticker')).toHaveAttribute(
    'placeholder',
    'e.g. FPT',
  )
  await expect(journal.locator('#pre-earnings-journal-note')).toHaveAttribute(
    'placeholder',
    'e.g. post-earnings reaction',
  )

  const dateInput = journal.locator('#pre-earnings-journal-date')
  const dateBox = await dateInput.boundingBox()
  expect(dateBox?.width).toBeGreaterThanOrEqual(170)
})

test('allows replacing a cleared number in the pre-earnings simulator', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

  const sharesInput = page.getByLabel('Shares held')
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
  await page.getByRole('button', { name: 'Explore overview' }).click()

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#/tools/pre-earnings')
    await page.waitForLoadState('networkidle')

    const documentWidth = await page.locator('html').evaluate((element) => element.scrollWidth)
    expect(documentWidth).toBeLessThanOrEqual(width)
  }
})

test('uses one-column mobile layout and 44px touch targets', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.locator('.mobile-settings').click()
  await page.locator('.settings-row').first().waitFor()

  const touchTargets = await page.evaluate(() =>
    ['.mobile-settings', '.segment', '.btn', '.input'].map((selector) => {
      const element = document.querySelector(selector)
      if (!element) return null
      const rect = element.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    }),
  )
  for (const target of touchTargets) {
    expect(target).not.toBeNull()
    expect(target?.width ?? 0).toBeGreaterThanOrEqual(43.99)
    expect(target?.height ?? 0).toBeGreaterThanOrEqual(43.99)
  }

  for (const width of [768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await page.locator('.mobile-settings').click()
    await page.locator('.settings-row').first().waitFor()

    const settingsDirection = await page.locator('.settings-row').first().evaluate(
      (element) => getComputedStyle(element).flexDirection,
    )
    expect(settingsDirection).toBe('column')

    await page.locator('.tabbar').getByRole('link', { name: 'Overview', exact: true }).click()
    await page.locator('.page-actions').waitFor()
    const actionColumns = await page.locator('.page-actions').evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns,
    )
    expect(actionColumns.split(' ').length).toBe(1)
  }
})

test('does not clip Vietnamese navigation labels at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await page.addInitScript(() => {
    window.localStorage.setItem('asset-app.locale', 'vi')
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  const clippedLabels = await page.locator('.tab span').evaluateAll((elements) =>
    elements.filter((element) => element.scrollWidth > element.clientWidth).map(
      (element) => element.textContent,
    ),
  )
  expect(clippedLabels).toEqual([])
})

test('shows the normal semantic app version', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.locator('.mobile-settings').click()

  await expect(page.locator('.about-list dd').first()).toHaveText(/^1\.\d+\.\d+$/)
})

test('keeps the overview privacy toggle circular', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()

  const toggle = page.locator('.overview-privacy-toggle')
  const box = await toggle.boundingBox()
  expect(box).not.toBeNull()
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(41.99)
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(41.99)
  expect(Math.abs((box?.width ?? 0) - (box?.height ?? 0))).toBeLessThanOrEqual(0.01)
  await expect(toggle).toHaveCSS('border-radius', '50%')
})

test('places the maximum-loss input beside the current ticker on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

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
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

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
  await portfolio.getByRole('button', { name: 'Add holding' }).click()
  const holdingRow = portfolio.locator('table').first().locator('tbody tr').first()
  const holdingShares = holdingRow.getByLabel('shares')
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
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()

  await page.getByLabel('Plan name').fill('Fallback plan')
  await page.getByRole('button', { name: 'Save current plan' }).click()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toBeVisible()

  await page.getByRole('button', { name: 'Add holding' }).click()
  const holdingRow = page.locator('#pre-earnings-portfolio table').first().locator('tbody tr').first()
  await holdingRow.getByLabel('Ticker').fill('XYZ')
  await holdingRow.getByLabel('shares').fill('100')
  await holdingRow.getByLabel('cost').fill('10000')
  await holdingRow.getByLabel('price').fill('12000')
  await expect(page.locator('#pre-earnings-portfolio').getByRole('cell', { name: 'XYZ' }).last()).toBeVisible()

  await page.getByLabel('Actual post-earnings price').fill('16000')
  await page.locator('#pre-earnings-journal').getByLabel('Ticker').fill('ABC')
  await page.getByRole('button', { name: 'Log current outcome' }).click()
  await expect(page.getByRole('cell', { name: 'ABC' })).toBeVisible()

  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Back up JSON' }).click(),
  ])
  const backupPath = await backup.path()
  expect(backupPath).not.toBeNull()

  await page.locator('#pre-earnings-plans').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toHaveCount(0)
  await page.locator('input[type="file"]').setInputFiles(backupPath!)
  await expect(page.getByText('Backup restored successfully.')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Fallback plan' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'ABC' })).toBeVisible()
  await expect(page.locator('#pre-earnings-portfolio').getByRole('cell', { name: 'XYZ' }).last()).toBeVisible()
})

test('exports a PDF report for the full history', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Add asset' }).first().click()
  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Wallet')
  await page.getByLabel('Value', { exact: true }).fill('25000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByText('Wallet')).toBeVisible()

  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('radio', { name: /Full report/ }).check()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PDF' }).click(),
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
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: /Gold prices/ }).click()
  await expect(page.getByRole('heading', { name: 'Gold prices' })).toBeVisible()
  await expect(page.locator('.gold-price-row')).toHaveCount(2)
  await expect(page.locator('.gold-price-row').first()).toContainText('129,500,000')
  await expect(page.locator('.tabbar .tab')).toHaveCount(5)
  await expect(page.locator('.mobile-settings')).toHaveAttribute('href', '#/settings')

  await page.getByRole('button', { name: 'chỉ' }).click()
  await expect(page.locator('.gold-price-row').first()).toContainText('12,950,000')
  await expect(page.locator('.gold-price-row').first()).toContainText('13,600,000')
})

test('confirms trade cash settlement and reverses it when undoing the latest fill', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Assets', exact: true }).click()

  await page.getByRole('button', { name: 'Add asset' }).first().click()
  await page.getByLabel('Name', { exact: true }).fill('Bank account')
  await page.getByLabel('Value', { exact: true }).fill('5000000')
  await page.getByRole('button', { name: 'Save asset' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await page.getByRole('link', { name: 'Stock trade journal' }).click()
  await expect(page.getByRole('heading', { name: 'Stock trade journal' })).toBeVisible()
  await expect(page.getByLabel('Fee (%)')).toHaveValue('0.15')

  await page.getByLabel('Symbol').fill('FPT')
  await page.getByLabel('Quantity (shares)').fill('10')
  await page.getByLabel('Execution price').fill('100000')
  await page.getByRole('button', { name: 'Save trade fill' }).click()

  let dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Total cost (including fees and taxes)')
  await expect(dialog).toContainText('1,001,500')
  await expect(dialog.getByText('3,998,500')).toBeVisible()
  await dialog.getByRole('button', { name: 'Confirm and save' }).click()
  await expect(page.getByText('Trade fill saved and assets updated.')).toBeVisible()

  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByLabel('Quantity (shares)').fill('10')
  await page.getByLabel('Execution price').fill('110000')
  await page.getByRole('button', { name: 'Save trade fill' }).click()

  dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Net proceeds (after fees and taxes)')
  await expect(dialog).toContainText('1,097,250')
  await expect(dialog.locator('.trade-cash-toggle input')).toBeChecked()
  await dialog.getByRole('button', { name: 'Confirm and save' }).click()

  await page.getByRole('button', { name: 'Delete trade fill' }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Undo fill' }).click()
  await expect(page.getByText('Latest trade fill deleted and holding restored.')).toBeVisible()

  await page.getByRole('link', { name: 'Assets', exact: true }).click()
  await expect(
    page.locator('.asset-row').filter({ hasText: 'Bank account' }),
  ).toContainText('3,998,500')
  await expect(
    page.locator('.asset-row').filter({ hasText: 'Tiền bán cổ phiếu' }),
  ).toContainText('0')
})

test('keeps the assets page aligned when switching between assets and liabilities', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Assets', exact: true }).click()

  const pageBounds = async () =>
    page.locator('.page').evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return { left, right }
    })

  await page.getByRole('button', { name: 'Liabilities', exact: true }).click()
  const liabilitiesBounds = await pageBounds()
  await page.getByRole('button', { name: 'Assets', exact: true }).click()
  const assetsBounds = await pageBounds()

  expect(assetsBounds).toEqual(liabilitiesBounds)
})
