import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { passwordChangeHarness } from './hr-password-change-harness.mjs'
import { profileDeadline } from './hr-profile-harness.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const port = 5199, origin = `http://127.0.0.1:${port}`
const h = await passwordChangeHarness(origin)
const run = (mode, input = {}) => execFileSync(process.env.PHP_BIN || 'php', ['tests/hr-password-change-fixture.php', mode], {
  env: h.env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 15000, windowsHide: true,
})
run('seed', { password: 'Temporary9' })
const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: resolve('final-frontend'), env: { ...process.env, VITE_API_BASE_URL: h.base }, windowsHide: true, stdio: 'ignore',
})
const closed = once(frontend, 'close'); closed.catch(() => {})
let browser
const checks = []
function check(condition, label) { assert.ok(condition, label); checks.push(label) }
try {
  const deadline = performance.now() + 10000
  let ready = false
  while (performance.now() < deadline) {
    try { if ((await fetch(origin)).ok) { ready = true; break } } catch {}
    await delay(40)
  }
  assert.ok(ready, 'Private password frontend ready')
  browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_PATH && { executablePath: process.env.BROWSER_PATH }) })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage(), pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  let mutations = 0, profileMutations = 0
  page.on('request', (request) => {
    if (request.url().includes('route=hr-password-change') && request.method() === 'POST') mutations++
    if (request.url().includes('route=hr-profile-update') && request.method() === 'POST') profileMutations++
  })
  const login = async (password) => {
    await page.goto(origin + '/login'); await page.locator('#login-username').fill('hr@technova.test')
    await page.locator('#login-password').fill(password); await page.locator('button[type=submit]').click()
  }
  const profile = async () => {
    await page.goto(origin + '/hr/profile'); await page.locator('#profile-name').waitFor()
  }
  const fill = async (current, password) => {
    await page.locator('#hr-current_password').fill(current)
    await page.locator('#hr-new_password').fill(password)
    await page.locator('#hr-confirm_password').fill(password)
  }
  const submit = () => page.getByRole('button', { name: 'Đổi mật khẩu', exact: true })
  const cookie = async () => (await context.cookies()).find(({ name }) => name === 'hrm_session')?.value
  const emptySecrets = async () => page.locator('input[autocomplete$="password"]').evaluateAll((inputs) => inputs.every((el) => !el.value))
  await login('Temporary9'); await page.waitForURL('**/hr/home')
  await page.locator('[data-account-trigger]').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter')
  await page.waitForURL('**/hr/profile'); await page.locator('#profile-name').waitFor()
  check(await page.locator('form').count() === 2, 'Profile and password use independent forms')
  check(await page.locator('#hr-current_password').getAttribute('autocomplete') === 'current-password', 'Current credential autocomplete')
  check(await page.locator('#hr-new_password').getAttribute('autocomplete') === 'new-password', 'New credential autocomplete')
  await submit().click(); await page.getByText('Hãy nhập mật khẩu hiện tại.', { exact: true }).waitFor()
  check(await page.locator('#hr-current_password').evaluate((el) => el === document.activeElement), 'Required error focuses current password')
  check(mutations === 0, 'Client validation sends no mutation')
  await fill('WrongCurrent9', 'BrowserChanged9'); await submit().click()
  await page.getByText('Mật khẩu hiện tại không đúng.', { exact: true }).waitFor()
  check(JSON.parse(run('inspect', { password: 'Temporary9' }))[0].matches, 'Wrong current credential leaves hash unchanged')
  await page.locator('#profile-name').fill('')
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(4, 4));'])
  await page.locator('#profile-avatar').setInputFiles({ name: 'independent.png', mimeType: 'image/png', buffer: png })
  const preview = await page.locator('.profile-avatar-row img').getAttribute('src')
  await fill('Temporary9', 'BrowserChanged9')
  await page.getByRole('button', { name: 'Hiện mật khẩu', exact: true }).focus(); await page.keyboard.press('Enter')
  check(await page.locator('#hr-current_password').getAttribute('type') === 'text', 'Visibility control works by keyboard')
  await page.getByRole('button', { name: 'Ẩn mật khẩu', exact: true }).click()
  const oldId = await cookie()
  await submit().click(); await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor()
  check(await emptySecrets(), 'Success clears all sensitive fields')
  check(await cookie() !== oldId, 'Successful password change rotates browser session ID')
  check(await page.locator('#profile-name').inputValue() === '', 'Password save preserves invalid dirty profile name')
  check(await page.locator('.profile-avatar-row img').getAttribute('src') === preview, 'Password save preserves selected avatar preview')
  check(profileMutations === 0, 'Password save never submits the profile form')
  await page.locator('#profile-name').fill('HR password browser')
  await page.getByRole('button', { name: 'Cập nhật', exact: true }).click()
  await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor()
  check(profileMutations === 1, 'CSRF-protected profile save works with regenerated session')
  check(await emptySecrets(), 'Profile save does not fill or submit password inputs')
  mkdirSync('.local/password-change-review', { recursive: true })
  await page.screenshot({ path: '.local/password-change-review/desktop.png', fullPage: true })
  await page.locator('[data-account-trigger]').click(); await page.locator('[data-logout]').click(); await page.waitForURL('**/login')
  await login('Temporary9'); await page.getByText('Tài khoản hoặc mật khẩu không đúng.', { exact: true }).waitFor()
  check(page.url().includes('/login'), 'Old password is rejected at real Login')
  await login('BrowserChanged9'); await page.waitForURL('**/hr/home'); await profile()
  check(await emptySecrets(), 'Logout/login does not restore password fields')
  await page.setViewportSize({ width: 390, height: 844 })
  await fill('BrowserChanged9', 'MobileChanged9')
  let release
  const gate = new Promise((r) => { release = r })
  await page.route('**/index.php?route=hr-password-change', async (route) => { await gate; await route.continue() }, { times: 1 })
  await submit().click(); await page.getByRole('button', { name: 'Đang đổi mật khẩu…' }).waitFor()
  check(await page.getByRole('button', { name: 'Đang đổi mật khẩu…' }).isDisabled(), 'Pending password update blocks double submission')
  check(await page.getByRole('button', { name: 'Cập nhật', exact: true }).isEnabled(), 'Profile has independent loading state')
  release(); await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor()
  check(await emptySecrets(), 'Mobile password save succeeds and clears fields')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390px layout has no body overflow')
  await page.screenshot({ path: '.local/password-change-review/mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Password section supports 200% zoom')
  await page.evaluate(() => { document.documentElement.style.zoom = '' })
  const beforeUnknown = mutations
  await page.route('**/index.php?route=hr-password-change', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ status: 200, headers: response.headers(), body: '{"success":' })
  }, { times: 1 })
  await fill('MobileChanged9', 'UncertainChanged9'); await submit().click()
  await page.getByRole('button', { name: 'Đăng nhập lại', exact: true }).waitFor()
  check(await emptySecrets(), 'Malformed 200 acknowledgement clears secrets')
  check(await submit().count() === 0, 'Unknown outcome blocks blind retry')
  check(mutations === beforeUnknown + 1, 'Unknown outcome never replays the mutation')
  check(JSON.parse(run('inspect', { password: 'UncertainChanged9' }))[0].matches, 'Malformed acknowledgement may follow a committed change')
  await page.getByRole('button', { name: 'Đăng nhập lại', exact: true }).click(); await page.waitForURL('**/login')
  await login('UncertainChanged9'); await page.waitForURL('**/hr/home'); await profile()
  writeFileSync(join(h.directory, 'session-fault'), 'session-write')
  await fill('UncertainChanged9', 'AfterSessionFailure9'); await submit().click()
  await page.waitForURL('**/login*')
  await page.locator('#login-username').waitFor()
  await page.getByText('Mật khẩu đã đổi nhưng không thể duy trì phiên. Vui lòng đăng nhập lại bằng mật khẩu mới.', { exact: true }).waitFor()
  check(await page.getByText('Mật khẩu đã đổi nhưng không thể duy trì phiên. Vui lòng đăng nhập lại bằng mật khẩu mới.', { exact: true }).isVisible(), 'Post-commit session failure explains reauthentication')
  unlinkSync(join(h.directory, 'session-fault'))
  await login('AfterSessionFailure9'); await page.waitForURL('**/hr/home')
  check(await page.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0), 'Credentials never enter Web Storage')
  check(await page.evaluate(() => {
    const auth = document.getElementById('app').__vue_app__.config.globalProperties.$pinia._s.get('auth')
    return !['Temporary9', 'BrowserChanged9', 'MobileChanged9', 'UncertainChanged9', 'AfterSessionFailure9'].some((secret) => JSON.stringify(auth.$state).includes(secret))
  }), 'Credentials never enter Pinia state')
  check(pageErrors.length === 0, 'No browser page errors')
  console.log(JSON.stringify({ passed: checks.length, failed: 0, skipped: 0, checks }, null, 2))
} finally {
  try { await browser?.close() }
  finally { try { frontend.kill(); await profileDeadline(closed) } finally { await h.cleanup() } }
}
