import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { createServer as createVite } from '../final-frontend/node_modules/vite/dist/node/index.js'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const { port } = reservation.address()
await new Promise((done) => reservation.close(done))
const web = `http://127.0.0.1:${port}`
const fixture = await startRegistrationFixture(web)
let vite, browser
try {
  fixture.run('employee-password-resend-fixture', 'seed')
  const row = (id) => JSON.parse(fixture.run('employee-password-resend-fixture', 'inspect'))[id]
  process.env.VITE_API_BASE_URL = fixture.base
  vite = await createVite({ root: resolve('final-frontend'), server: { host: '127.0.0.1', port, strictPort: true } })
  await vite.listen()
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {})
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const action = (url) => url.searchParams.get('route') === 'employee-password-resend'
  const signIn = async (page, email, password, company = '') => {
    await page.goto(web + '/login')
    if (company) await page.locator('#login-company_code').fill(company)
    await page.locator('#login-username').fill(email)
    await page.locator('#login-password').fill(password)
    await button(page, 'Đăng nhập').click()
  }
  const newPassword = 'NewBrowser55@123'

  for (const [width, id] of [[1440, 2], [390, 3]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const errors = []
    page.setDefaultTimeout(8000)
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'warning' && message.text().includes('[Vue warn]')) errors.push(message.text())
    })
    const before = row(id)
    let sends = 0
    page.on('request', (request) => {
      if (request.method() === 'POST' && action(new URL(request.url()))) sends++
    })
    await signIn(page, 'hr@technova.test', 'Demo@123')
    await page.waitForURL('**/hr/home')
    await page.goto(web + '/hr/employees')
    await page.locator('#employee-keyword').fill(`NV000${id}`)
    await button(page, 'Tìm kiếm').click()
    await page.getByRole('link', { name: new RegExp(`^Sửa nhân viên .*\\(NV000${id}\\)$`) }).click()
    const name = id === 2 ? 'Gửi lại email mời' : 'Gửi email đặt lại mật khẩu'
    const trigger = button(page, name)
    await trigger.waitFor()
    const email = page.locator('#registration-email')
    await email.fill('unsaved@example.test')
    assert.equal(await trigger.isDisabled(), true)
    await page.getByText('Hãy lưu hồ sơ hoặc khôi phục email và trạng thái đã lưu trước khi gửi.').waitFor()
    await email.fill(before.email)
    await page.locator('#registration-status-1').check()
    assert.equal(await trigger.isDisabled(), true)
    await page.locator('#registration-status-0').check()
    await trigger.click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await dialog.getByText(before.email, { exact: false }).waitFor()
    assert.equal(await dialog.getByText('Mật khẩu hiện tại vẫn dùng được', { exact: false }).count(), id === 3 ? 1 : 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.keyboard.press('Shift+Tab')
    assert.equal(await button(page, 'Gửi email').evaluate((element) => document.activeElement === element), true)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.waitForFunction((text) => document.activeElement.textContent.trim() === text, name)
    assert.equal(sends, 0)

    const messageCount = fixture.messages.length
    const intercepted = Promise.withResolvers()
    const releaseResponse = Promise.withResolvers()
    await page.route(action, async (route) => {
      try {
        const response = await route.fetch({ timeout: 6000 })
        intercepted.resolve(response)
        await releaseResponse.promise
        await route.fulfill({ response })
      } catch (error) {
        intercepted.reject(error)
        throw error
      }
    }, { times: 1 })
    await trigger.click()
    await button(page, 'Gửi email').click()
    try {
      await button(page, 'Hủy').waitFor()
      assert.equal(await button(page, 'Hủy').isDisabled(), true)
      assert.equal(await button(page, 'Gửi email').isDisabled(), true)
      await page.keyboard.press('Escape')
      assert.equal(await dialog.isVisible(), true)
      assert.equal((await intercepted.promise).status(), 200)
    } finally {
      releaseResponse.resolve()
    }
    await page.getByText(`Đã gửi email tới ${before.email}.`, { exact: false }).waitFor()
    assert.equal(sends, 1)
    assert.equal(fixture.messages.length, messageCount + 1)
    const message = fixture.messages.at(-1)
    assert.equal(message.recipient, before.email)
    const mime = [...message.raw.matchAll(/Content-Transfer-Encoding: base64\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)(?=\r\n--)/gi)]
      .map(([, encoded]) => Buffer.from(encoded, 'base64').toString())
    const link = `${web}/employee/password?token=${row(id).token}`
    assert.ok(mime.some((part) => part.includes(link)))

    if (id === 3) {
      const employee = await browser.newPage()
      await signIn(employee, before.email, 'Demo@123', 'technova')
      await employee.waitForURL('**/employee/home')
      await employee.close()
    }
    const setup = await browser.newPage({ viewport: { width, height: 900 } })
    setup.setDefaultTimeout(8000)
    await setup.goto(`${web}/employee/password?token=${before.token}`)
    await setup.getByText('Liên kết không hợp lệ', { exact: true }).waitFor()
    await setup.goto(link)
    await setup.locator('#setup-password').fill(newPassword)
    await setup.locator('#setup-password_confirmation').fill(newPassword)
    await button(setup, 'Lưu mật khẩu').click()
    await setup.getByText('Đặt mật khẩu thành công.', { exact: false }).waitFor()
    if (id === 3) {
      await signIn(setup, before.email, 'Demo@123', 'technova')
      await setup.locator('.login-error').waitFor()
    }
    await signIn(setup, before.email, newPassword, 'technova')
    await setup.waitForURL('**/employee/home')
    await setup.close()

    if (id === 2) {
      // The edit page still has the invite metadata. Consumption must force a fresh confirmation.
      await trigger.click()
      await button(page, 'Gửi email').click()
      const reset = button(page, 'Gửi email đặt lại mật khẩu')
      await reset.waitFor()
      assert.equal(await reset.isEnabled(), true)
      assert.equal(fixture.messages.length, messageCount + 1)
      fixture.reject()
      await reset.click()
      await button(page, 'Gửi email').click()
      await page.getByText('Không gửi được email.', { exact: false }).waitFor()
      fixture.acceptMail()
      await page.route(action, async (route) => {
        assert.equal((await route.fetch()).status(), 200)
        await route.abort('failed')
      }, { times: 1 })
      await reset.click()
      await button(page, 'Gửi email').click()
      await page.getByText('Chưa xác định được kết quả yêu cầu.', { exact: false }).waitFor()
      assert.equal(sends, 4)
      assert.equal(fixture.messages.length, messageCount + 3)
    } else {
      await page.goto(web + '/hr/employees/4/edit')
      await email.waitFor()
      fixture.run('employee-password-resend-fixture', 'resign')
      await button(page, name).click()
      await button(page, 'Gửi email').click()
      await page.getByText('Chỉ có thể gửi email cho nhân viên đang làm.').waitFor()
      await button(page, name).waitFor({ state: 'hidden' })
      await page.reload()
      await email.waitFor()
      assert.equal(await button(page, name).count(), 0)
    }
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`Employee password resend passed at ${width}px`)
  }
} finally {
  try {
    await browser?.close()
  } finally {
    try {
      await vite?.close()
    } finally {
      await fixture.close()
    }
  }
}
