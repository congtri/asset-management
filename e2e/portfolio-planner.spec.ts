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
  const otherRow = page.locator('.planner-slider-row.is-auto')

  await expect(cash).toHaveValue('100')
  await expect(otherRow).toContainText('0%')

  await setRange(cash, 60)
  await expect(otherRow).toContainText('40%')
  await setRange(stocks, 40)
  await expect(stocks).toHaveValue('40')
  await expect(otherRow).toContainText('0%')

  await setRange(cash, 50)
  await expect(otherRow).toContainText('10%')

  await setRange(stocks, 60)
  await expect(stocks).toHaveValue('40')
  await expect(page.getByText('Tổng phân bổ vượt quá 100%.')).toBeVisible()

  await page.getByRole('button', { name: 'Đặt lại theo sổ tài sản' }).click()
  await expect(cash).toHaveValue('100')
  await expect(stocks).toHaveValue('0')
  await expect(otherRow).toContainText('0%')
  await setRange(cash, 50)
  await setRange(stocks, 40)
  await expect(otherRow).toContainText('10%')

  const expectedMetric = page
    .locator('.planner-metric')
    .filter({ hasText: 'Lợi nhuận kỳ vọng của phân bổ' })
  await expect(expectedMetric.locator('strong')).toHaveText('4,1%')

  await page.getByRole('button', { name: 'Tăng', exact: true }).click()
  await expect(expectedMetric.locator('strong')).toHaveText('6,3%')
  await expect(cash).toHaveValue('50')
  await expect(stocks).toHaveValue('40')
  await expect(page.locator('.planner-chart-series')).toHaveCount(3)
  await expect(page.locator('.planner-chart-series.is-selected.is-bull')).toHaveCount(1)

  await page.waitForTimeout(400)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Kế hoạch danh mục' })).toBeVisible()
  await expect(page.locator('#planner-share-cash')).toHaveValue('50')
  await expect(page.locator('#planner-share-stocks')).toHaveValue('40')
  await expect(expectedMetric.locator('strong')).toHaveText('6,3%')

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
