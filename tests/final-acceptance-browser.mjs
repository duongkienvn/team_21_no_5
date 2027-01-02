import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { createServer as createVite } from '../final-frontend/node_modules/vite/dist/node/index.js'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

import { mailbox, token } from './final-acceptance-mail.mjs'

const require = createRequire(new URL('../final-frontend/package.json', import.meta.url))
const { chromium } = require('playwright')
const axe = require.resolve('axe-core/axe.min.js')
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const { port } = reservation.address()
await new Promise((done) => reservation.close(done))
const origin = 'http://127.0.0.1:' + port
const fixture = await startRegistrationFixture(origin)
const problems = new Set()
let browser,
  vite,
  scans = 0

const mail = mailbox(fixture.messages)

async function accountJourney(start, width) {
  const page = await start()
  const email = 'acceptance' + width + '@example.test'
  await page.goto(origin + '/register')
  const fields = {
    company_name: 'Test Browser',
    company_code: 'browser' + width,
    email,
    name: 'Quản lý',
    password: 'Register80',
    password_confirmation: 'Register80',
  }
  for (const [key, value] of Object.entries(fields)) await page.fill('#register-' + key, value)
  await page.setInputFiles('#register-avatar', {
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: execFileSync(process.env.PHP_BIN || 'php', [
      '-r',
      'imagepng(imagecreatetruecolor(160, 120));',
    ]),
  })
  const press = (name) => page.getByRole('button', { name, exact: true }).press('Enter')
  await press('Xác nhận')
  await press('Sửa lại')
  assert.equal(await page.inputValue('#register-email'), email)
  await press('Xác nhận')
  await press('Đăng ký')
  await page.getByText('Kiểm tra hộp thư để kích hoạt tài khoản.').waitFor()
  const activation = token(mail(email, '24 giờ'), origin, '/activate')
  await page.goto(origin + '/activate?token=' + activation)
  await page.locator('.activation-status .alert--success').waitFor()
  await page.goto(origin + '/forgot-password')
  await page.fill('#forgot-email', email)
  await page.press('#forgot-email', 'Enter')
  await page.getByText(/Đã ghi nhận yêu cầu/).waitFor()

  const admin = await start()
  await admin.fill('#login-username', 'admin')
  await admin.fill('#login-password', 'Demo@123')
  await admin.press('#login-password', 'Enter')
  await admin.waitForURL('**/admin/home')
  await admin.goto(origin + '/admin/accounts')
  await admin.fill('#accounts-keyword', email)
  await admin.press('#accounts-keyword', 'Enter')
  const avatar = admin.getByRole('row').filter({ hasText: email }).locator('.avatar')
  await avatar.locator('img').waitFor()
  assert.equal(await avatar.evaluate((el) => el.tagName), 'BUTTON')
  const src = await avatar.locator('img').getAttribute('src')
  const dialog = admin.getByRole('dialog', { name: 'Xem ảnh gốc' })
  for (const close of ['Escape', 'footer', 'cross', 'backdrop']) {
    await avatar.press('Enter')
    const original = dialog.locator('img')
    await original.waitFor()
    assert.equal(await original.getAttribute('src'), src)
    assert.equal(
      await original.evaluate(async (img) => {
        await img.decode()
        return img.naturalWidth
      }),
      160,
    )
    if (close === 'Escape') await admin.keyboard.press('Escape')
    if (close === 'footer') await dialog.locator('.modal-actions button').click()
    if (close === 'cross') await dialog.locator('.card-heading button').click()
    if (close === 'backdrop') await admin.mouse.click(2, 2)
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await avatar.evaluate((el) => document.activeElement === el))
    assert.equal(await admin.inputValue('#accounts-keyword'), email)
  }
  const act = async (label) => {
    await admin
      .getByRole('button', { name: label + ' tài khoản ' + email, exact: true })
      .press('Enter')
    await admin.press('[data-account-confirm]', 'Enter')
    await admin.locator('dialog[open]').waitFor({ state: 'hidden' })
  }
  await act('Khóa')
  await act('Mở khóa')
  await act('Reset mật khẩu')
  await admin.getByText('Đã gửi mật khẩu mới tới ' + email + '.').waitFor()
  const password = mail(email, 'Mật khẩu mới').match(/Mật khẩu mới: (\S+)/)?.[1]
  assert.ok(password)
  await page.goto(origin + '/login')
  await page.fill('#login-username', email)
  await page.fill('#login-password', password)
  await page.press('#login-password', 'Enter')
  await page.waitForURL('**/hr/home')
  await act('Xóa')
  await admin.getByText('Đã xóa tài khoản công ty.').waitFor()
  await admin.close()
  await page.close()
  console.log(width, 'registration, activation, HR recovery and Admin actions passed')
}

async function scan(page, path) {
  await page.goto(origin + path, { waitUntil: 'networkidle' })
  assert.equal(new URL(page.url()).pathname, path)
  await page.addScriptTag({ path: axe })
  const result = await page.evaluate(async () => {
    const { violations } = await window.axe.run({
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      findings: violations.map((v) => [
        v.id,
        v.nodes[0].target.join(' '),
        v.nodes[0].failureSummary,
      ]),
    }
  })
  scans++
  if (result.overflow) problems.add(path + ' document overflow')
  for (const issue of result.findings) problems.add(path + ' ' + issue.join(' '))
}

try {
  process.env.VITE_API_BASE_URL = fixture.base
  vite = await createVite({
    root: resolve('final-frontend'),
    configLoader: 'native',
    server: { host: '127.0.0.1', port, strictPort: true },
  })
  await vite.listen()
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH })
  console.log(browser.version())
  for (const width of [1440, 390]) {
    const viewport = { width, height: 900 }
    const start = async () => {
      const page = await browser.newPage({ viewport })
      page.setDefaultTimeout(12000)
      page.on('pageerror', (error) =>
        problems.add(error.name + ' on ' + new URL(page.url()).pathname),
      )
      await page.goto(origin + '/login')
      await page.waitForSelector('#login-username')
      return page
    }
    await accountJourney(start, width)
    const guest = await start()
    const counts = await guest.evaluate(async () => [
      (await (await import('/src/layouts/layouts.browser.test.js')).runLayoutTests()).length,
      (await (await import('/src/layouts/workspace.browser.test.js')).runWorkspaceComponentTests())
        .length,
    ])
    for (const path of [
      '/login',
      '/register',
      '/forgot-password',
      '/activate',
      '/employee/password',
    ]) {
      await scan(guest, path)
    }
    await guest.goto(origin + '/login')
    await guest.waitForSelector('#login-username')
    const logins = await guest.evaluate(
      readFileSync('tests/login-browser.js', 'utf8') + '\nloginBrowserTest()',
    )
    console.log(width, 'layout, workspace, login checks', ...counts, logins.length)
    await guest.close()
    for (const [role, username, routes] of [
      ['admin', 'admin', ['accounts']],
      [
        'hr',
        'hr@technova.test',
        ['company', 'departments', 'employees', 'employees/new', 'attendance', 'leave', 'profile'],
      ],
      ['employee', 'employee01@example.test', ['attendance', 'leave', 'leave/new', 'profile']],
    ]) {
      const page = await start()
      if (role === 'employee') await page.fill('#login-company_code', 'technova')
      await page.fill('#login-username', username)
      await page.fill('#login-password', 'Demo@123')
      await page.press('#login-password', 'Enter')
      await page.waitForURL(origin + '/' + role + '/home')
      for (const route of ['home', ...routes]) await scan(page, '/' + role + '/' + route)
      await page.close()
    }
  }
  console.log(scans, 'route checks')
  assert.deepEqual([...problems], [])
} finally {
  await browser?.close()
  await vite?.close()
  await fixture.close()
}
