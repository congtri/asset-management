import { readFileSync } from 'node:fs'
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

test('exports trade journal fills to CSV from above the history table', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: 'Nhật ký giao dịch cổ phiếu' }).click()
  await expect(
    page.getByRole('heading', { name: 'Nhật ký giao dịch cổ phiếu' }),
  ).toBeVisible()

  const exportButton = page.getByRole('button', { name: 'Xuất CSV' })
  await expect(exportButton).toBeDisabled()
  await expect(exportButton).toHaveAttribute(
    'title',
    'Chưa có khớp lệnh nào được ghi lại.',
  )

  await page.locator('#trade-date').fill('2026-01-02')
  await page.getByLabel('Mã').fill('FPT')
  await page.getByLabel('Số lượng (cổ phiếu)').fill('10')
  await page.getByLabel('Giá khớp').fill('100000')
  await page
    .getByLabel('Luận điểm / ghi chú')
    .fill('Giữ dài hạn, "kiểm tra"')
  await page.getByRole('button', { name: 'Lưu khớp lệnh' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Xác nhận & lưu' })
    .click()
  await expect(page.getByText('Đã lưu khớp lệnh và cập nhật cổ phiếu nắm giữ.')).toBeVisible()

  await expect(exportButton).toBeEnabled()
  const row = page.locator('.trade-history-table tbody tr').first()
  await expect(row.locator('td').nth(7)).toContainText('100.000')
  await expect(row.locator('td').nth(11)).toContainText('-1.500')
  const buttonBox = await exportButton.boundingBox()
  const tableBox = await page.locator('.trade-history-table').boundingBox()
  expect(buttonBox).not.toBeNull()
  expect(tableBox).not.toBeNull()
  expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(tableBox!.y)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exportButton.click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^trade-journal-\d{4}-\d{2}-\d{2}\.csv$/)
  const path = await download.path()
  expect(path).not.toBeNull()
  const content = readFileSync(path!, 'utf8')
  expect(content.charCodeAt(0)).toBe(0xfeff)
  expect(content.slice(1).split('\r\n')).toEqual([
    '"Ngày";"Mã";"Ngành";"Giao dịch";"Số lượng";"Giá khớp";"Giá dự kiến";"Giá thị trường hôm nay";"Phí";"Thuế";"Lãi/lỗ đã thực hiện";"Lãi/lỗ tạm tính";"Luận điểm / ghi chú"',
    '"2026-01-02";"FPT";;"Mua";10;100000;;100000;1500;0;;-1500;"Giữ dài hạn, ""kiểm tra"""',
  ])

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(1)
    await expect(exportButton).toBeVisible()
    const mobileButtonBox = await exportButton.boundingBox()
    const mobileTableBox = await page.locator('.trade-history-table').boundingBox()
    expect(mobileButtonBox).not.toBeNull()
    expect(mobileTableBox).not.toBeNull()
    expect(mobileButtonBox!.y + mobileButtonBox!.height).toBeLessThanOrEqual(
      mobileTableBox!.y,
    )
  }

  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(exportButton).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1)

  await page.getByRole('link', { name: 'Tài sản', exact: true }).click()
  await page.getByRole('button', { name: 'Sửa FPT' }).click()
  await page.locator('#asset-price').fill('120000')
  await page.getByRole('button', { name: 'Lưu tài sản' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: 'Nhật ký giao dịch cổ phiếu' }).click()
  const updatedRow = page.locator('.trade-history-table tbody tr').first()
  await expect(updatedRow.locator('td').nth(7)).toContainText('120.000')
  await expect(updatedRow.locator('td').nth(11)).toContainText('198.500')
  await expect(updatedRow.locator('td').nth(11)).toHaveClass(/gain-up/)
})

test('remembers trade fee and tax percentages between visits', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Công cụ', exact: true }).click()
  await page.getByRole('link', { name: 'Nhật ký giao dịch cổ phiếu' }).click()

  const fee = page.locator('#trade-fees')
  const tax = page.locator('#trade-taxes')
  await expect(fee).toHaveValue('0.15')
  await expect(tax).toHaveValue('0.1')

  await fee.fill('0.03')
  await page.getByRole('button', { name: 'Bán', exact: true }).click()
  await tax.fill('0.05')

  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Nhật ký giao dịch cổ phiếu' }),
  ).toBeVisible()
  await expect(fee).toHaveValue('0.03')
  await expect(tax).toHaveValue('0.05')
})
