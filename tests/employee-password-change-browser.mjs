import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { profileDeadline, profileHarness } from './hr-profile-harness.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const origin = 'http://127.0.0.1:5268'
const h = await profileHarness(origin)
const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5268', '--strictPort'], {
  cwd: resolve('final-frontend'), env: { ...process.env, VITE_API_BASE_URL: h.base }, windowsHide: true, stdio: 'inherit',
})
const closed = once(frontend, 'close')
closed.catch(() => {})
let browser
const checks = []
const record = (label, condition) => { assert.ok(condition, label); checks.push(label) }

try {
  for (let tries = 0; ; tries++) {
    if (await fetch(origin).then((r) => r.ok, () => false)) break
    if (tries === 100 || frontend.exitCode !== null) throw new Error('Private Vite server did not start')
    await delay(100)
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH })
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.name))
  const route = '**/index.php?route=employee-password-change'
  const menu = page.locator('[data-account-trigger]')
  const phone = page.getByLabel('Số điện thoại')
  const picker = page.locator('#employee-profile-avatar')
  const profileSave = page.getByRole('button', { name: 'Cập nhật', exact: true })
  const current = page.getByLabel(/^Mật khẩu hiện tại/)
  const next = page.getByLabel(/^Mật khẩu mới/)
  const confirm = page.getByLabel(/^Nhập lại mật khẩu mới/)
  const submit = page.getByRole('button', { name: 'Đổi mật khẩu', exact: true })
  const activeId = async () => (await context.cookies(h.base)).find(({ name }) => name === 'hrm_session')?.value
  const status = async (id) => (await fetch(h.base + '/index.php?route=employee-profile', {
    headers: { Cookie: 'hrm_session=' + id },
  })).status
  const logout = async () => {
    await menu.click()
    await page.locator('[data-logout]').click()
    await page.waitForURL('**/login')
  }
  const login = async (password, code) => {
    await page.locator('#login-username').fill('employee01@example.test')
    await page.locator('#login-company_code').fill('technova')
    await page.locator('#login-password').fill(password)
    const response = page.waitForResponse('**/index.php?route=login')
    await page.locator('button[type="submit"]').click()
    record('Login HTTP ' + code, (await response).status() === code)
    if (code === 200) await page.waitForURL('**/employee/home')
  }
  const openProfile = async () => {
    await menu.focus()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForURL('**/employee/profile')
    await current.waitFor()
  }
  const fill = async (oldPassword, newPassword, confirmation = newPassword) => {
    await current.fill(oldPassword)
    await next.fill(newPassword)
    await confirm.fill(confirmation)
  }
  const blankFields = async () => !(await current.inputValue()) && !(await next.inputValue()) && !(await confirm.inputValue())

  await page.goto(origin + '/employee/profile')
  await page.waitForURL((url) => url.pathname === '/login')
  await page.goto(origin + '/login')
  await login('Demo@123', 200)
  await openProfile()
  record('Desktop form has labeled password inputs and password-manager autocomplete',
    await current.getAttribute('type') === 'password' &&
    await current.getAttribute('autocomplete') === 'current-password' &&
    await next.getAttribute('autocomplete') === 'new-password' &&
    await confirm.getAttribute('autocomplete') === 'new-password')
  await phone.fill('01234567890')
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(4, 4));'])
  await picker.setInputFiles({ name: 'draft.png', mimeType: 'image/png', buffer: png })
  const draft = await page.locator('.profile-avatar-row img').getAttribute('src')
  const assertDraft = async () => record('Password form preserves phone, file selection and preview',
    await phone.inputValue() === '01234567890' && (await picker.inputValue()).endsWith('draft.png') &&
    draft.startsWith('blob:') && await page.locator('.profile-avatar-row img').getAttribute('src') === draft)

  await fill('Demo@123', 'DesktopChanged9', 'Mismatch9')
  await confirm.press('Enter')
  await page.getByText('Mật khẩu nhập lại không khớp.').waitFor()
  await page.waitForFunction(() => document.activeElement?.id === 'employee-confirm_password')
  checks.push('Keyboard submission focuses confirmation error')
  await fill('WrongPassword9', 'DesktopChanged9')
  await submit.click()
  await page.getByText('Mật khẩu hiện tại không đúng.').waitFor()
  await assertDraft()

  const initialId = await activeId()
  let release
  let writes = 0
  const gate = new Promise((done) => { release = done })
  await page.route(route, async (request) => { writes++; await gate; await request.continue() })
  await fill('Demo@123', 'DesktopChanged9')
  await submit.click()
  try {
    await page.getByRole('button', { name: 'Đang đổi mật khẩu…' }).waitFor()
    record('Password pending prevents duplicate and overlapping profile writes', await profileSave.isDisabled() && await current.isDisabled())
    await page.getByRole('button', { name: 'Đang đổi mật khẩu…' }).dispatchEvent('click')
  } finally { release() }
  await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor()
  await page.unroute(route)
  record('One successful write clears secrets and retains the current login', writes === 1 && await blankFields())
  await assertDraft()
  record('Old cookie rejected and rotated cookie can GET profile', await activeId() !== initialId &&
    await status(initialId) === 403 && await status(await activeId()) === 200)
  await profileSave.click()
  await page.getByText('Đã cập nhật hồ sơ.', { exact: true }).waitFor()
  checks.push('Contact draft can be saved successfully after session rotation')
  await logout()
  await login('Demo@123', 401)
  await login('DesktopChanged9', 200)
  await openProfile()

  await page.setViewportSize({ width: 390, height: 844 })
  record('Password form fits 390px without horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await phone.fill('0987654321')
  await fill('DesktopChanged9', 'MobileChanged9')
  await submit.click()
  await page.getByText('Đã đổi mật khẩu.', { exact: true }).waitFor()
  record('390px password change succeeds and preserves the contact draft',
    await blankFields() && await phone.inputValue() === '0987654321')
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.evaluate(() => { document.documentElement.style.zoom = '2' })
  record('Password form fits at 200% zoom', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.evaluate(() => { document.documentElement.style.zoom = '' })
  await page.setViewportSize({ width: 390, height: 844 })
  for (const fault of ['malformed', 'lost']) {
    await page.route(route, async (request) => {
      const response = await request.fetch()
      assert.equal(response.status(), 200)
      if (fault === 'lost') await request.abort('failed')
      else await request.fulfill({ response, body: '{"success":' })
    }, { times: 1 })
    const inputPassword = fault === 'malformed' ? 'MobileChanged9' : 'MobileMalformed9'
    const outputPassword = fault === 'malformed' ? 'MobileMalformed9' : 'MobileLost9'
    await fill(inputPassword, outputPassword)
    await submit.click()
    const reauth = page.getByRole('button', { name: 'Đăng nhập lại' })
    await reauth.waitFor()
    record(fault + ' response clears secrets and blocks replay while keeping contact draft',
      await blankFields() && await submit.count() === 0 && await phone.inputValue() === '0987654321')
    if (fault === 'malformed') {
      await page.route('**/index.php?route=logout', (request) => request.abort('failed'), { times: 1 })
      await reauth.click()
      await page.getByText('Không thể đăng xuất lúc này. Hãy kiểm tra kết nối và thử lại.').waitFor()
      record('Failed logout keeps retry blocked and contact draft intact',
        await submit.count() === 0 && await blankFields() && await phone.inputValue() === '0987654321')
    }
    await reauth.click()
    await page.waitForURL('**/login')
    await login(outputPassword, 200)
    await openProfile()
    await phone.fill('0987654321')
  }
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2))
} finally {
  try { await browser?.close() }
  finally {
    try { frontend.kill(); await profileDeadline(closed) }
    finally { await h.cleanup() }
  }
}
