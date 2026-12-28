import { test, expect } from '@playwright/test'
test('dashboard, demo, live isolation, OBS reload, designer, history', async ({
  page,
  context,
  request,
}) => {
  const errors: string[] = []
  const obs = await context.newPage()
  for (const tab of [page, obs]) {
    tab.on('pageerror', (e) => errors.push(e.message))
    tab.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text())
    })
  }
  await page.goto('/dashboard')
  await expect(page.getByText('Kirim kode verifikasi')).toBeVisible()
  await page.waitForTimeout(700)
  await page.screenshot({ path: 'test-results/dashboard.png', fullPage: true })
  await obs.setViewportSize({ width: 640, height: 340 })
  await obs.goto('/overlay/demo')
  await expect(obs.getByText('DEMO')).toBeVisible()
  await page.getByText('Demo Lab', { exact: true }).click()
  await page.getByRole('button', { name: 'Mulai sesi' }).click()
  await page.getByText('+5', { exact: true }).click()
  await expect(obs.getByText('DOMINATING')).toBeVisible()
  await obs.waitForTimeout(880)
  await obs.screenshot({
    path: 'test-results/effect.png',
    omitBackground: true,
  })
  await obs.reload()
  await expect(obs.locator('.hud')).toHaveAttribute('data-aura', 'fire_border')
  await expect(obs.locator('.scene')).toHaveCount(0)
  await obs.waitForTimeout(600)
  await obs.screenshot({ path: 'test-results/obs.png', omitBackground: true })
  await page.getByText('Proteksi ★').click()
  await expect(obs.getByText('STREAK BROKEN')).toBeVisible()
  await expect(obs.locator('.losses b')).toHaveText('1')
  await expect(obs.locator('.stars span')).toHaveText('83')
  expect(
    (await (await request.get('/api/overlay/snapshot')).json()).player,
  ).toBeNull()
  expect(
    (await request.post('/api/session/start', { data: {} })).status(),
  ).toBe(403)
  await page.getByText('Designer', { exact: true }).click()
  await page.getByText('Cyber Neon').click()
  await page.getByLabel('Layout').selectOption('vertical')
  await page.getByText('Simpan ke OBS').click()
  await obs.setViewportSize({ width: 360, height: 520 })
  await expect(obs.locator('.vertical')).toHaveCount(1)
  await obs.reload()
  await expect(obs.locator('.vertical')).toBeVisible()
  await obs.waitForTimeout(800)
  await obs.screenshot({
    path: 'test-results/vertical.png',
    omitBackground: true,
  })
  await page.getByText('Putar', { exact: true }).click()
  await expect(page.locator('.scene')).toHaveCount(1)
  await expect(obs.locator('.scene')).toHaveCount(0)
  await page.locator('nav').getByText('Riwayat').click()
  await expect(page.locator('details')).toHaveCount(6)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('nav').getByText('Ringkasan').click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/mobile.png', fullPage: true })
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390)
  expect(errors).toEqual([])
})
