import { expect, test } from '@playwright/test'

test('first run, add an asset, and see it on the overview', async ({ page }) => {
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

  await page.getByRole('link', { name: 'Overview' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText(/150,000,000/).first()).toBeVisible()

  await page.reload()
  await expect(page.getByText(/150,000,000/).first()).toBeVisible()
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
  await page.getByRole('button', { name: 'Capture current quarter' }).first().click()
  await expect(page.getByText(/Q\d \d{4}/).first()).toBeVisible()
})

test('opens the pre-earnings simulator from Tools', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore overview' }).click()
  await page.getByRole('link', { name: 'Tools', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tools' })).toBeVisible()
  await page.getByRole('link', { name: /Pre-earnings simulator/ }).click()
  await expect(page.getByRole('heading', { name: 'Pre-earnings simulator' })).toBeVisible()
  await expect(page.getByText(/3,000 shares/).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Break-even' })).toBeVisible()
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
