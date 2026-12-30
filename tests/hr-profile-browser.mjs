import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { profileHarness, profileDeadline } from './hr-profile-harness.mjs'

// Make Playwright available via NODE_PATH; no new application dependency is required.
const { chromium } = createRequire(import.meta.url)('playwright')
const port = 5198, origin = `http://127.0.0.1:${port}`
const h = await profileHarness(origin)
const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: resolve('final-frontend'), env: { ...process.env, VITE_API_BASE_URL: h.base }, windowsHide: true, stdio: 'ignore',
})
const closed = once(frontend, 'close'); closed.catch(() => {})
let browser
const results = []
function check(condition, label) { assert.ok(condition, label); results.push(label) }
try {
  let ready = false
  const deadline = performance.now() + 10000
  while (performance.now() < deadline) {
    try { if ((await fetch(origin)).ok) { ready = true; break } } catch {}
    await delay(40)
  }
  assert.ok(ready, 'Private Vite ready')
  browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_PATH && { executablePath: process.env.BROWSER_PATH }) })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const errors = []; page.on('pageerror', (error) => errors.push(error.message))
  async function login() {
    await page.goto(origin + '/login')
    await page.locator('#login-username').fill('hr@technova.test')
    await page.locator('#login-password').fill('Demo@123')
    await page.locator('button[type="submit"]').click()
    await page.waitForURL('**/hr/home')
  }
  const save = () => page.getByRole('button', { name: 'Cập nhật', exact: true })
  await login()
  await page.locator('[data-account-trigger]').focus()
  await page.keyboard.press('ArrowDown')
  await page.locator('[data-profile-link]').waitFor()
  check(await page.locator('[data-profile-link]').getAttribute('href') === '/hr/profile', 'Header My Profile links to protected route')
  await page.keyboard.press('Enter')
  await page.waitForURL('**/hr/profile')
  await page.locator('#profile-name').waitFor()
  check(await page.locator('#profile-email').inputValue() === 'hr@technova.test', 'Email loaded from own account')
  check(await page.locator('#profile-email').getAttribute('readonly') !== null, 'Email read-only')
  check(await page.locator('input[type=password]').count() === 3 && await page.locator('form').count() === 2, 'Independent password section accompanies the profile form')
  await page.locator('#profile-name').fill(' ')
  await save().click()
  check(await page.getByText('Hãy nhập tên hiển thị.').isVisible(), 'Required field error visible')
  check(await page.locator('#profile-name').evaluate((el) => document.activeElement === el), 'Validation focuses invalid field')
  await page.locator('#profile-name').fill('😀'.repeat(51)); await save().click()
  check(await page.getByText('Không nhập quá 50 ký tự.', { exact: true }).isVisible(), 'Unicode limit shown')
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(4, 4));'])
  await page.locator('#profile-avatar').setInputFiles({ name: 'preview.png', mimeType: 'image/png', buffer: png })
  check((await page.locator('.profile-avatar-row img').getAttribute('src')).startsWith('blob:'), 'Local avatar preview before commit')
  const name = 'HR kiểm thử hồ sơ'
  await page.locator('#profile-name').fill(name)
  h.run('trigger')
  await save().click()
  await page.getByText('Chưa thể cập nhật hồ sơ. Vui lòng thử lại.').waitFor()
  check(await page.locator('#profile-name').inputValue() === name, 'Server failure preserves draft')
  check((await page.locator('.profile-avatar-row img').getAttribute('src')).startsWith('blob:'), 'Server failure preserves selected preview')
  h.run('untrigger')
  let release
  const gate = new Promise((r) => { release = r })
  await page.route('**/index.php?route=hr-profile-update', async (route) => { await gate; await route.continue() }, { times: 1 })
  await save().click()
  await page.getByRole('button', { name: 'Đang cập nhật…' }).waitFor()
  check(await page.getByRole('button', { name: 'Đang cập nhật…' }).isDisabled(), 'Pending save disables double submission')
  release()
  await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor()
  check((await page.locator('[data-account-trigger]').innerText()).includes(name), 'Header name updates immediately')
  check((await page.locator('[data-account-trigger] img').getAttribute('src')).includes('/avatar/'), 'Header avatar updates immediately')
  check(!(await page.locator('.profile-avatar-row img').getAttribute('src')).startsWith('blob:'), 'Success replaces local preview with saved image')
  mkdirSync('.local/hr-profile-review', { recursive: true })
  await page.screenshot({ path: '.local/hr-profile-review/desktop.png', fullPage: true })
  await page.reload(); await page.locator('#profile-name').waitFor()
  check(await page.locator('#profile-name').inputValue() === name, 'Reload reads committed name')
  await page.locator('[data-account-trigger]').click(); await page.locator('[data-logout]').click()
  await page.waitForURL('**/login')
  await login()
  await page.goto(origin + '/hr/profile'); await page.locator('#profile-name').waitFor()
  check(await page.locator('#profile-name').inputValue() === name, 'Logout/login preserves saved profile')
  await page.setViewportSize({ width: 390, height: 844 })
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390px layout has no horizontal body overflow')
  check(await page.locator('#profile-avatar').isVisible(), 'Mobile avatar picker visible')
  await page.locator('#profile-name').fill('HR mobile verified')
  await page.locator('#profile-avatar').setInputFiles({ name: 'mobile.png', mimeType: 'image/png', buffer: png })
  await save().click(); await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor()
  check((await page.locator('[data-account-trigger]').innerText()).includes('HR mobile verified'), 'Mobile save updates header')
  await page.screenshot({ path: '.local/hr-profile-review/mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '200% zoom has no horizontal body overflow')
  await page.evaluate(() => { document.documentElement.style.zoom = '' })
  let mutations = 0
  await page.route('**/index.php?route=hr-profile-update', async (route) => {
    mutations++; await route.fetch(); await route.abort('failed')
  }, { times: 1 })
  await page.locator('#profile-name').fill('Lưu nhưng mất phản hồi'); await save().click()
  await page.getByRole('button', { name: 'Tải lại hồ sơ', exact: true }).waitFor()
  check(await save().count() === 0, 'Lost response blocks retry until reconciliation')
  check(mutations === 1, 'Lost response sends one mutation only')
  await page.getByRole('button', { name: 'Tải lại hồ sơ', exact: true }).click()
  await page.getByText('Đã tải thông tin hiện có. Hãy kiểm tra trước khi cập nhật tiếp.').waitFor()
  check(await page.locator('#profile-name').inputValue() === 'Lưu nhưng mất phản hồi', 'Explicit read-back confirms saved value')
  await page.route('**/index.php?route=hr-profile', (route) => route.abort('failed'), { times: 1 })
  await page.reload(); await page.getByRole('button', { name: 'Tải lại hồ sơ', exact: true }).waitFor()
  check(await page.locator('#profile-name').count() === 0, 'Initial load failure does not show fake profile')
  await page.getByRole('button', { name: 'Tải lại hồ sơ', exact: true }).click(); await page.locator('#profile-name').waitFor()
  check(await page.locator('#profile-name').inputValue() === 'Lưu nhưng mất phản hồi', 'Initial load retry succeeds')
  check(await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0), 'Identity and files never enter Web Storage')
  check(errors.length === 0, 'No browser page errors')
  const homeChecks = await page.evaluate(readFileSync('tests/home-browser.js', 'utf8') + '\nhomeBrowserTest()')
  console.log(JSON.stringify({ passed: results.length, homeRegressionPassed: homeChecks.length,
    failed: 0, skipped: 0, checks: results }, null, 2))
} finally {
  try { await browser?.close() }
  finally {
    try { frontend.kill(); await profileDeadline(closed) }
    finally { await h.cleanup() }
  }
}
