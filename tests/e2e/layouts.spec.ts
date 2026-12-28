import { test, expect } from '@playwright/test'
import { layouts, settings } from '../../shared/src/schemas'
import { readFileSync } from 'node:fs'
const tiers: { title: string }[] = JSON.parse(
  readFileSync('backend/config/streak-effects.json', 'utf8'),
).tiers
test('six layouts, opacity, nickname and all 13 milestone previews', async ({
  page,
  request,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/overlay/demo')
  await expect(page.locator('.hud')).toBeVisible()
  const headers = { origin: 'http://127.0.0.1:3198', 'x-rankcast': 'dashboard' }
  const config = settings.parse({})
  config.visible.nickname = true
  config.opacity = 80
  for (const [layout, [width, height]] of Object.entries(layouts)) {
    const res = await request.put('/api/overlay/settings?mode=DEMO', {
      data: { ...config, layout },
      headers,
    })
    expect(res.ok()).toBeTruthy()
    await page.setViewportSize({ width, height })
    await expect(page.getByText('SkyRift')).toBeVisible()
    await page.waitForTimeout(150)
    const rect = await page.locator('.hud').boundingBox()
    expect(rect!.x).toBeGreaterThanOrEqual(0)
    expect(rect!.width + rect!.x).toBeLessThanOrEqual(width)
    expect(rect!.height + rect!.y).toBeLessThanOrEqual(height)
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      ),
    ).toBe('rgba(0, 0, 0, 0)')
    expect(
      await page
        .locator('.hud')
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    ).toContain('0.8')
  }
  await page.setViewportSize({ width: 1300, height: 900 })
  await page.goto('/designer')
  await page.locator('.modes').getByText('DEMO').click()
  await expect(page.locator('.tag')).toHaveText('DEMO')
  await page.getByLabel('Layout').selectOption('full')
  for (const [index, t] of tiers.entries()) {
    await page.getByLabel('Efek').selectOption(String(index))
    await page.getByRole('button', { name: 'Putar' }).click()
    await expect(page.locator('.headline strong')).toHaveText(t.title)
    await expect(page.locator('.spark').first()).toBeAttached()
  }
  await page.getByLabel('Kurangi gerakan').check()
  await expect(page.locator('.spark')).toHaveCount(0)
  expect(errors).toEqual([])
})
