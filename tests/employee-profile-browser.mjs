import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { profileDeadline, profileHarness } from './hr-profile-harness.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const origin = 'http://127.0.0.1:5267'
const h = await profileHarness(origin)
const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5267', '--strictPort'], {
  cwd: resolve('final-frontend'), env: { ...process.env, VITE_API_BASE_URL: h.base },
  windowsHide: true, stdio: 'inherit',
})
const closed = once(frontend, 'close')
closed.catch(() => {})
let browser
const labels = []
function check(condition, label) { assert.ok(condition, label); labels.push(label) }

try {
  for (let tries = 0; ; tries++) {
    if (await fetch(origin).then((r) => r.ok, () => false)) break
    if (tries === 100 || frontend.exitCode !== null) throw new Error('Private Vite server did not start')
    await delay(100)
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const page = await context.newPage()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  const menu = page.locator('[data-account-trigger]')
  const phone = page.getByLabel('Số điện thoại')
  const picker = page.locator('#employee-profile-avatar')
  const save = page.getByRole('button', { name: 'Cập nhật', exact: true })
  const reload = page.getByRole('button', { name: 'Tải lại hồ sơ' })
  const saved = page.getByText('Đã cập nhật hồ sơ.', { exact: true })
  const avatar = page.locator('.profile-avatar-row img')
  const updateMatch = '**/index.php?route=employee-profile-update'
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(4, 4));'])
  const choose = (name, mimeType = 'image/png') => picker.setInputFiles({ name, mimeType, buffer: png })
  async function login() {
    await page.goto(origin + '/login')
    await page.locator('#login-username').fill('employee01@example.test')
    await page.locator('#login-company_code').fill('technova')
    await page.locator('#login-password').fill('Demo@123')
    await page.locator('button[type="submit"]').click()
    await page.waitForURL('**/employee/home')
  }

  await page.goto(origin + '/employee/profile')
  await page.waitForURL((url) => url.pathname === '/login')
  await login()
  await menu.focus()
  await page.keyboard.press('ArrowDown')
  const link = page.locator('[data-profile-link]')
  check(await link.getAttribute('href') === '/employee/profile', 'Profile menu points to employee route')
  await page.keyboard.press('Enter')
  await page.waitForURL('**/employee/profile')
  await phone.waitFor()
  check(await page.locator('dd').filter({ hasText: 'employee01@example.test' }).count() === 1, 'Canonical work data is read-only')
  check(await page.locator('main form').filter({ has: phone }).locator('input').count() === 2, 'Contact form only edits phone and avatar')

  await phone.fill('abc')
  await phone.press('Enter')
  await page.getByText('Số điện thoại không hợp lệ.').waitFor()
  await page.waitForFunction(() => document.activeElement?.id === 'employee-profile-phone')
  labels.push('Keyboard submit focuses invalid phone')
  await choose('invalid.gif', 'image/gif')
  await page.getByText('Ảnh phải là jpg, jpeg, png và không quá 2MB.').waitFor()
  await choose('pending.png')
  check((await avatar.getAttribute('src')).startsWith('blob:'), 'Local preview appears before save')
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  check(await phone.inputValue() === '' && await picker.inputValue() === '', 'Cancel restores canonical draft and clears file picker')

  await phone.fill('01234567890')
  await choose('saved.png')
  let release
  let writes = 0
  const gate = new Promise((resolve) => { release = resolve })
  await page.route(updateMatch, async (route) => { writes++; await gate; await route.continue() })
  await save.click()
  try {
    await page.waitForFunction(() => document.querySelector('main button[type="submit"]')?.disabled)
    await save.dispatchEvent('click')
  } finally { release() }
  await saved.waitFor()
  check(writes === 1, 'Duplicate click sends one write')
  await page.unroute(updateMatch)
  const headerAvatar = await menu.locator('img').getAttribute('src')
  check(headerAvatar.includes('/avatar/employee/') && headerAvatar === await avatar.getAttribute('src'),
    'Committed avatar replaces the preview and updates the header')
  await page.reload()
  await phone.waitFor()
  check(await phone.inputValue() === '01234567890', 'Refresh preserves leading zero and phone')
  await menu.click()
  await page.locator('[data-logout]').click()
  await page.waitForURL('**/login')
  await login()
  check(await menu.locator('img').getAttribute('src') === headerAvatar, 'Login restores the saved avatar')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(origin + '/employee/profile')
  await phone.waitFor()
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390px profile fits viewport')
  await phone.fill('0987654321')
  await page.route(updateMatch, async (route) => {
    const response = await route.fetch()
    assert.equal(response.status(), 200)
    await route.abort('failed')
  }, { times: 1 })
  await save.click()
  await reload.waitFor()
  check(await save.count() === 0 && await phone.inputValue() === '0987654321', 'Lost response preserves the draft and blocks resubmission')
  await reload.click()
  await page.getByText('Đã tải hồ sơ hiện tại.', { exact: false }).waitFor()
  check(await phone.inputValue() === '0987654321', 'Reload reads the committed phone')

  await page.route(updateMatch, (route) => route.continue({
    headers: { ...route.request().headers(), 'x-csrf-token': 'invalid-test-token' },
  }), { times: 1 })
  await phone.fill('0111111111')
  await save.click()
  await reload.waitFor()
  check(await phone.inputValue() === '0111111111', 'CSRF rejection preserves the draft until reload')
  await reload.click()
  await page.getByText('Đã tải hồ sơ hiện tại.', { exact: false }).waitFor()
  check(await phone.inputValue() === '0987654321', 'CSRF recovery reads unchanged canonical phone')

  execFileSync(process.env.PHP_BIN || 'php', ['tests/employee-profile-fixture.php', 'resign'], { env: h.env })
  await phone.fill('0111111111')
  await save.click()
  await page.waitForURL((url) => url.pathname === '/login')
  check(await phone.count() === 0, 'Expired employee authority clears the profile')
  assert.deepEqual(pageErrors, [])
  console.log(JSON.stringify({ passed: labels.length, checks: labels }, null, 2))
} finally {
  try { await browser?.close() }
  finally {
    try { frontend.kill(); await profileDeadline(closed) }
    finally { await h.cleanup() }
  }
}
