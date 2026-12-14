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

test('allocation sliders drag independently and stop at 100%', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm tài sản' }).first().click()
  await page.getByLabel('Tên', { exact: true }).fill('Salary account')
  await page.getByLabel('Giá trị', { exact: true }).fill('150000000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: /Kế hoạch danh mục/ }).click()

  const cash = page.locator('#planner-share-cash')
  const stocks = page.locator('#planner-share-stocks')
  const other = page.locator('#planner-share-other')
  const valueOf = async (locator: Locator) => Number(await locator.inputValue())

  /** Presses the track at its left end, then drags the thumb to `ratio`. */
  const dragThumb = async (locator: Locator, ratio: number) => {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    expect(box).not.toBeNull()
    const y = box!.y + box!.height / 2
    await page.mouse.move(box!.x + 1, y)
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width * ratio, y, { steps: 12 })
    await page.mouse.up()
  }

  // Cash owns 100%, so dragging stocks right cannot take any share from it.
  await dragThumb(stocks, 0.9)
  await expect(stocks).toHaveValue('0')
  await expect(cash).toHaveValue('100')
  await expect(other).toHaveValue('0')

  // Free part of cash, then let stocks fill the remaining headroom.
  await dragThumb(cash, 0.45)
  const cashValue = await valueOf(cash)
  expect(cashValue).toBeGreaterThan(0)
  expect(cashValue).toBeLessThan(100)
  await expect(stocks).toHaveValue('0')

  await dragThumb(stocks, 0.99)
  await expect(stocks).toHaveValue(String(100 - cashValue))
  await expect(cash).toHaveValue(String(cashValue))
  await expect(other).toHaveValue('0')

  // The total is 100%, so a further upward drag snaps back and explains why.
  await dragThumb(stocks, 0.99)
  await expect(stocks).toHaveValue(String(100 - cashValue))
  await expect(cash).toHaveValue(String(cashValue))
  await expect(
    page.getByText('Đã đạt 100% phân bổ. Hãy giảm một nhóm khác trước khi tăng Cổ phiếu.'),
  ).toBeVisible()

  // Raising another group also stops at 100% instead of shifting a sibling.
  await dragThumb(other, 0.99)
  await expect(other).toHaveValue('0')
  await expect(cash).toHaveValue(String(cashValue))
  await expect(stocks).toHaveValue(String(100 - cashValue))
})
