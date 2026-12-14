import { expect, test, type Locator } from '@playwright/test'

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

async function setRange(locator: Locator, value: number) {
  await locator.evaluate((element, next) => {
    const input = element as HTMLInputElement
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set
    setter?.call(input, String(next))
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, value)
}

test('plans toward a target without changing ledger data', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Salary account')
  await page.getByLabel('Giá trị', { exact: true }).fill('150000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByText('Salary account')).toBeVisible()

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục' })).toBeVisible()

  await expect(page.locator('#planner-current-nav')).toHaveValue('150.000.000')
  await expect(page.locator('#planner-target-nav')).toHaveValue('5.000.000.000')
  await expect(page.locator('.planner-target-summary')).toContainText('6.381.407.813')

  const cash = page.locator('#planner-share-cash')
  const stocks = page.locator('#planner-share-stocks')
  const other = page.locator('#planner-share-other')
  const reached = page.getByText('Đã đạt 100% phân bổ.')

  await expect(cash).toHaveValue('100')
  await expect(other).toHaveValue('0')
  await expect(reached).toBeVisible()

  // Every allocation slider owns a fixed 0-100 track so the groups stay
  // independent: moving one group never rescales the others.
  for (const group of ['gold', 'cash', 'savings', 'stocks', 'realEstate', 'other']) {
    const slider = page.locator(`#planner-share-${group}`)
    await expect(slider).toHaveAttribute('min', '0')
    await expect(slider).toHaveAttribute('max', '100')
  }

  // The return slider shares the row with the allocation slider at 1/3 length.
  const cashReturn = page.locator('#planner-return-cash')
  await expect(cashReturn).toHaveAttribute('max', '100')
  const cashBox = await cash.boundingBox()
  const cashReturnBox = await cashReturn.boundingBox()
  expect(cashBox).not.toBeNull()
  expect(cashReturnBox).not.toBeNull()
  expect(Math.abs(cashBox!.y - cashReturnBox!.y)).toBeLessThan(2)
  expect(cashReturnBox!.width / cashBox!.width).toBeCloseTo(1 / 3, 2)
  await expect(page.locator('.planner-slider-row').nth(1)).toHaveCSS(
    'border-top-width',
    '1px',
  )

  await page.getByRole('button', { name: 'Giải thích Tiền mặt' }).click()
  await expect(
    page.getByText(
      'Tiền mặt và tiền gửi không kỳ hạn gần như không sinh lời và bị lạm phát làm giảm sức mua.',
    ),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Giải thích Tiền mặt' }).click()

  await setRange(cash, 60)
  await expect(
    page.getByText('Còn 40% chưa được phân bổ và được tính như tiền mặt.'),
  ).toBeVisible()
  await setRange(stocks, 40)
  await expect(stocks).toHaveValue('40')
  await expect(other).toHaveValue('0')
  await expect(reached).toBeVisible()

  // At 100%, a slider cannot grow until another group is reduced. The blocked
  // drag snaps back and leaves every other group untouched.
  await setRange(stocks, 60)
  await expect(stocks).toHaveValue('40')
  await expect(cash).toHaveValue('60')
  await expect(other).toHaveValue('0')
  await expect(
    page.getByText(
      'Đã đạt 100% phân bổ. Hãy giảm một nhóm khác trước khi tăng Cổ phiếu.',
    ),
  ).toBeVisible()
  await expect(reached).toBeVisible()

  await page.getByRole('button', { name: 'Đặt lại theo sổ tài sản' }).click()
  await expect(cash).toHaveValue('100')
  await expect(stocks).toHaveValue('0')
  await expect(other).toHaveValue('0')
  await expect(reached).toBeVisible()

  await setRange(stocks, 40)
  await expect(stocks).toHaveValue('0')
  await expect(reached).toBeVisible()

  await setRange(cash, 50)
  await expect(
    page.getByText('Còn 50% chưa được phân bổ và được tính như tiền mặt.'),
  ).toBeVisible()
  await setRange(stocks, 40)
  await expect(stocks).toHaveValue('40')
  await expect(
    page.getByText('Còn 10% chưa được phân bổ và được tính như tiền mặt.'),
  ).toBeVisible()

  const expectedMetric = page
    .locator('.planner-metric')
    .filter({ hasText: 'Lợi nhuận kỳ vọng của phân bổ' })
  await expect(expectedMetric.locator('strong')).toHaveText('3,6%')

  await setRange(other, 10)
  await expect(reached).toBeVisible()
  await expect(expectedMetric.locator('strong')).toHaveText('4,1%')

  // Each group has its own expected return slider that drives the projection.
  const stocksReturn = page.locator('#planner-return-stocks')
  await expect(stocksReturn).toHaveValue('9')
  await setRange(stocksReturn, 20)
  await expect(expectedMetric.locator('strong')).toHaveText('8,5%')
  await setRange(stocksReturn, 9)
  await expect(expectedMetric.locator('strong')).toHaveText('4,1%')

  const riskMetric = page.locator('.planner-metric').filter({ hasText: 'Hồ sơ rủi ro' })
  const expectedInput = page.locator('#planner-expected-return')
  await expectedInput.fill('12')
  await expect(riskMetric.locator('strong')).toHaveText('Rủi ro')
  await expectedInput.fill('4')
  await expect(riskMetric.locator('strong')).toHaveText('Trung tính')

  // The scenario buttons were removed; the chart shows one expected projection.
  await expect(page.getByRole('button', { name: 'Giảm', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cơ sở', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tăng', exact: true })).toHaveCount(0)
  await setRange(stocksReturn, 12)
  await expect(expectedMetric.locator('strong')).toHaveText('5,3%')
  await expect(cash).toHaveValue('50')
  await expect(stocks).toHaveValue('40')
  await expect(other).toHaveValue('10')
  await expect(page.locator('.planner-chart-series')).toHaveCount(1)
  await expect(page.locator('.planner-chart-series.is-expected')).toHaveCount(1)
  await expect(page.getByText('Giả định nâng cao')).toHaveCount(0)

  await page.waitForTimeout(400)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục' })).toBeVisible()
  await expect(page.locator('#planner-share-cash')).toHaveValue('50')
  await expect(page.locator('#planner-share-stocks')).toHaveValue('40')
  await expect(page.locator('#planner-share-other')).toHaveValue('10')
  await expect(page.locator('#planner-return-stocks')).toHaveValue('12')
  await expect(page.locator('#planner-expected-return')).toHaveValue('4')
  await expect(expectedMetric.locator('strong')).toHaveText('5,3%')
  await expect(riskMetric.locator('strong')).toHaveText('Trung tính')

  await page.locator('#planner-current-nav').fill('200000000')
  await page.getByRole('button', { name: 'Đặt lại theo hiện tại' }).click()
  await expect(page.locator('#planner-current-nav')).toHaveValue('150.000.000')

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await expect(page.getByText('Salary account')).toBeVisible()
  await expect(page.getByText(/150\.000\.000/).first()).toBeVisible()
})
