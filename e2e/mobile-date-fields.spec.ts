import { expect, test, type Locator, type Page } from '@playwright/test'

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

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box).not.toBeNull()
  return box!
}

async function expectSameFieldWidth(page: Page, dateId: string, siblingId: string) {
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    const date = await boxOf(page.locator(dateId))
    const sibling = await boxOf(page.locator(siblingId))
    expect(Math.abs(date.x - sibling.x)).toBeLessThan(1)
    expect(Math.abs(date.width - sibling.width)).toBeLessThan(1.5)
    expect(Math.abs(date.x + date.width - (sibling.x + sibling.width))).toBeLessThan(1)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

async function expectDateInputContained(page: Page, id: string) {
  const result = await page.locator(id).evaluate((element) => {
    const input = element as HTMLInputElement
    const rect = input.getBoundingClientRect()
    const field = input.closest('.field')!.getBoundingClientRect()
    const style = getComputedStyle(input)
    return {
      overflow: rect.right - field.right,
      minWidth: style.minWidth,
      appearance: style.appearance,
      height: Math.round(rect.height),
    }
  })
  expect(result.overflow).toBeLessThanOrEqual(0.5)
  expect(result.minWidth).toBe('0px')
  expect(result.appearance).toBe('none')
  expect(result.height).toBe(38)
}

test('keeps the activity date field aligned with the other fields on mobile', async ({
  page,
}) => {
  await page.goto('/')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Hoạt động', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm hoạt động' }).first().click()
  await expect(page.getByRole('heading', { name: 'Thêm hoạt động' })).toBeVisible()

  await expectDateInputContained(page, '#activity-date')
  await expectSameFieldWidth(page, '#activity-date', '#activity-type')
  await expectSameFieldWidth(page, '#activity-date', '#activity-amount')
})

test('keeps the trade journal date field aligned with the other fields on mobile', async ({
  page,
}) => {
  await page.goto('/')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: 'Nhật ký giao dịch cổ phiếu' }).click()
  await expect(
    page.getByRole('heading', { name: 'Nhật ký giao dịch cổ phiếu' }),
  ).toBeVisible()

  await expectDateInputContained(page, '#trade-date')
  await expectSameFieldWidth(page, '#trade-date', '#trade-symbol')
  await expectSameFieldWidth(page, '#trade-date', '#trade-quantity')
})
