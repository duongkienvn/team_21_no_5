import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { startRegistrationFixture } from './employee-registration-harness.mjs'
import { createServer as createVite } from '../final-frontend/node_modules/vite/dist/node/index.js'

const require = createRequire(import.meta.url)
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || '../final-frontend/node_modules/playwright',
)
const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const port = reservation.address().port
await new Promise((done) => reservation.close(done))
const web = `http://127.0.0.1:${port}`
const fixture = await startRegistrationFixture(web)
let vite, browser
try {
  process.env.VITE_API_BASE_URL = fixture.base
  vite = await createVite({
    root: resolve('final-frontend'),
    configLoader: 'native',
    server: { host: '127.0.0.1', port, strictPort: true },
  })
  await vite.listen()
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH })
  const png = execFileSync(process.env.PHP_BIN || 'php', [
    '-r',
    'imagepng(imagecreatetruecolor(2, 2));',
  ])
  const today = fixture.inspect().today
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const field = (name) => page.locator('#registration-' + name)
    const email = `browser-${width}@example.test`
    await page.goto(web + '/hr/company')
    await page.locator('#login-username').fill('hr@technova.test')
    await page.locator('#login-password').fill('Demo@123')
    await button('Đăng nhập').click()
    const leave = page.locator('#company-annual_leave_days')
    const quota = width === 1440 ? '15.5' : '16.5'
    await leave.fill(quota)
    assert.equal(await page.locator('#company-code').getAttribute('readonly'), '')
    await button('Xác nhận').press('Enter')
    await page.getByRole('heading', { name: 'Xác nhận thông tin' }).waitFor()
    await button('Sửa lại').press('Enter')
    assert.equal(await leave.inputValue(), quota)
    await button('Xác nhận').press('Enter')
    await button('Cập nhật').press('Enter')
    await page.getByText('Bạn đã cập nhật thành công cấu hình công ty.').waitFor()
    await page.reload()
    await leave.waitFor()
    assert.equal(await leave.inputValue(), quota)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

    await page.goto(web + '/hr/employees')
    await page.getByRole('link', { name: 'Đăng ký nhân viên', exact: true }).click()
    await field('department_id').waitFor()
    assert.equal(await field('leave_days_per_year').inputValue(), quota)
    await button('Xác nhận').click()
    await page.getByText('Hãy nhập họ và tên.').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'registration-name')
    await field('name').fill('Nguyễn Thị Ánh')
    await field('email').fill(email)
    await field('gender-1').check()
    await field('department_id').selectOption({ index: 1 })
    await field('job_title').selectOption('1')
    await field('level').selectOption('2')
    await field('contract_type').selectOption('2')
    await field('join_date').fill(today)
    await field('skills-0').check()
    await field('avatar').setInputFiles({ name: 'no9.png', mimeType: 'image/png', buffer: png })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await button('Xác nhận').click()
    await page.getByText('Tự sinh khi lưu').waitFor()
    assert.equal(fixture.messages.length, width === 1440 ? 0 : 1)
    await button('Sửa lại').click()
    assert.equal(await field('name').inputValue(), 'Nguyễn Thị Ánh')
    assert.equal(await field('avatar').evaluate((input) => input.files[0]?.name), 'no9.png')
    assert.equal(await field('skills-0').isChecked(), true)
    await button('Xác nhận').click()
    const receipt = page.waitForResponse(
      (response) =>
        new URL(response.url()).searchParams.get('route') === 'employees' &&
        response.request().method() === 'POST',
    )
    await button('Đăng ký').click()
    assert.equal((await receipt).status(), 201)
    await page.getByText(/Máy chủ thư đã nhận email mời/).waitFor()
    const mail = fixture.messages.find((record) => record.recipient === email && record.accepted)
    assert.ok(mail)
    const decoded = [
      ...mail.raw.matchAll(
        /Content-Transfer-Encoding: base64\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)(?=\r\n--)/gi,
      ),
    ].map(([, data]) => Buffer.from(data, 'base64').toString())
    const link = decoded[0].match(
      /http:\/\/127\.0\.0\.1:\d+\/employee\/password\?token=[a-f0-9]{64}/,
    )?.[0]
    assert.ok(link, 'controlled message includes the No13 URL')
    const employee = await browser.newPage({ viewport: { width, height: 900 } })
    employee.on('pageerror', (error) => errors.push(error.message))
    await employee.goto(link)
    await employee.locator('#setup-password').fill('Browser46@123')
    await employee.locator('#setup-password_confirmation').fill('Browser46@123')
    await employee.locator('form button[type="submit"]').click()
    await employee.getByText(/Đặt mật khẩu thành công/).waitFor()
    await employee.goto(link)
    await employee.getByText(/Liên kết không hợp lệ hoặc đã hết hạn/).waitFor()
    await employee.goto(web + '/login')
    await employee.locator('#login-company_code').fill('technova')
    await employee.locator('#login-username').fill(email)
    await employee.locator('#login-password').fill('Browser46@123')
    await employee.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
    await employee.waitForURL('**/employee/home')
    const avatar = employee.locator('[data-account-trigger] img')
    await avatar.waitFor()
    assert.match(await avatar.getAttribute('src'), /\/avatar\/employee\/[a-f0-9]{32}\.png$/)
    await employee.waitForFunction(
      () => document.querySelector('[data-account-trigger] img')?.naturalWidth === 2,
    )
    await employee.locator('[data-account-trigger]').press('ArrowDown')
    await employee.keyboard.press('Enter')
    await employee.waitForURL('**/employee/profile')
    await employee.locator('dd').getByText(email, { exact: true }).waitFor()
    // The fixture renames its first employee to LEGACY9999 and preserves their attendance.
    await page.goto(web + '/hr/employees')
    const search = async (value) => {
      await page.locator('#employee-keyword').fill(value)
      await button('Tìm kiếm').press('Enter')
    }
    await search('LEGACY9999')
    const protectedRow = page.getByRole('row').filter({ hasText: 'LEGACY9999' })
    const remove = (row) => row.getByRole('button', { name: /^Xóa nhân viên/ })
    const dialog = page.getByRole('dialog', { name: 'Xóa nhân viên' })
    await remove(protectedRow).press('Enter')
    await dialog.getByRole('button', { name: 'Xóa', exact: true }).press('Enter')
    await page.getByText(/Nhân viên đã có dữ liệu chấm công/).waitFor()
    await protectedRow.waitFor()

    await search(email)
    const newRow = page.getByRole('row').filter({ hasText: 'Nguyễn Thị Ánh' })
    const nameLink = newRow.getByRole('link', { name: 'Nguyễn Thị Ánh', exact: true })
    await nameLink.press('Enter')
    await page.waitForURL(/\/hr\/employees\/\d+\/edit$/)
    await field('email').waitFor()
    assert.equal(await field('email').inputValue(), email)
    await page.goto(web + '/hr/employees')
    await search(email)
    await remove(newRow).press('Enter')
    await dialog.waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await remove(newRow).evaluate((trigger) => trigger === document.activeElement))

    await remove(newRow).press('Enter')
    await dialog.getByRole('button', { name: 'Xóa', exact: true }).press('Enter')
    await page.getByText('Không tìm thấy nhân viên').waitFor()
    assert.equal(await page.locator('#employee-keyword').inputValue(), email)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await employee.reload()
    await employee.waitForURL((url) => url.pathname === '/login')
    assert.deepEqual(errors, [])
    await employee.close()
    await page.close()
    console.log(
      `Company settings → registration → loopback SMTP → No13 → employee login → directory deletion passed at ${width}px`,
    )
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
