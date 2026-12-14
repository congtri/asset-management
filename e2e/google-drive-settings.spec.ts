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

test('shows the Google Drive cloud backup section without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()

  await expect(page.getByRole('heading', { name: 'Sao lưu đám mây' })).toBeVisible()
  await expect(page.getByText('Chưa kết nối').first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Kết nối Google Drive' }),
  ).toBeVisible()

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      )
      .toBeLessThanOrEqual(1)
  }
})

test('shows the connected cloud backup layout without page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Khám phá tổng quan' }).click()

  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('asset-ledger')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('integrations', 'readwrite')
      const now = new Date().toISOString()
      transaction.objectStore('integrations').put({
        id: 'google-drive',
        provider: 'google-drive',
        connected: true,
        accountEmail: 'user@gmail.com',
        rootFolderName: 'Asset Ledger',
        rootFolderId: 'root-1',
        backupFolderId: 'backups-1',
        exportFolderId: 'exports-1',
        retentionLimit: 10,
        lastBackupAt: now,
        lastSyncAt: now,
        connectedAt: now,
        updatedAt: now,
      })
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
    })
    database.close()
  })

  await page.reload()
  await page.getByRole('link', { name: 'Cài đặt', exact: true }).first().click()

  await expect(page.getByText('user@gmail.com').first()).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Sao lưu lên Google Drive' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xem bản sao lưu' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ngắt kết nối' })).toBeVisible()

  for (const width of [320, 390, 430, 768, 900]) {
    await page.setViewportSize({ width, height: 844 })
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      )
      .toBeLessThanOrEqual(1)
  }
})
