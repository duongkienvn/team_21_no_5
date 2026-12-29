import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { startRegistrationFixture } from './employee-registration-harness.mjs'
import { createServer as createVite } from '../final-frontend/node_modules/vite/dist/node/index.js'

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
  process.env.VITE_API_BASE_URL = fixture.base
  vite = await createVite({ root: resolve('final-frontend'), server: { host: '127.0.0.1', port, strictPort: true } })
  await vite.listen()
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {})
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(2, 2));'])
  fixture.run('employee-edit-fixture', 'legacy-avatar')
  writeFileSync(join(dirname(fixture.avatars), 'legacy54.png'), png)

  for (const [width, id] of [[1440, 2], [390, 3]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'warning' && message.text().includes('[Vue warn]')) errors.push(message.text())
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const field = (key) => page.locator('#registration-' + key)
    const code = `NV000${id}`
    await page.goto(web + '/hr/employees')
    await page.locator('#login-username').fill('hr@technova.test')
    await page.locator('#login-password').fill('Demo@123')
    await button('Đăng nhập').click()
    await page.locator('#employee-keyword').fill(code)
    await button('Tìm kiếm').click()
    const editRequest = (url) => url.searchParams.get('route') === 'employee-edit'
    if (width === 1440) {
      await page.route(editRequest, (route) => route.abort(), { times: 1 })
    }
    await page.getByRole('link', { name: new RegExp(`^Sửa nhân viên .*\\(${code}\\)$`) }).click()
    await page.waitForURL(`**/hr/employees/${id}/edit`)
    if (width === 1440) {
      await button('Tải lại biểu mẫu').click()
    }
    await field('name').waitFor()
    assert.equal(await field('code').inputValue(), code)
    if (width === 1440) {
      await page.waitForFunction(() => document.querySelector('img[src$="/avatar/legacy54.png"]')?.naturalWidth === 2)
    }

    await field('email').fill('employee01@example.test')
    await button('Xác nhận').click()
    await page.getByText('Email đã được dùng cho nhân viên khác.').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.id), 'registration-email')
    await field('email').fill(`edit-${width}@example.test`)
    await field('name').fill(`Nhân viên đã sửa ${width}`)
    await field('avatar').setInputFiles({ name: 'no10.png', mimeType: 'image/png', buffer: png })
    await field('skills-0').check()
    await field('status-1').check()
    const day = await field('join_date').inputValue()
    await field('resign_date').fill(day)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

    await button('Xác nhận').click()
    await button('Sửa lại').waitFor()
    assert.equal(await page.locator('.review-grid dt').count(), 16)
    assert.equal(await field('email').isVisible(), false)
    await button('Sửa lại').click()
    assert.equal(await field('email').inputValue(), `edit-${width}@example.test`)
    assert.equal(await field('avatar').evaluate((input) => input.files[0]?.name), 'no10.png')
    assert.equal(await field('skills-0').isChecked(), true)
    assert.equal(await field('resign_date').inputValue(), day)

    await button('Xác nhận').click()
    await button('Cập nhật').click()
    await page.getByText('Bạn đã cập nhật thành công nhân viên.').waitFor()
    await page.reload()
    await field('email').waitFor()
    assert.equal(await field('email').inputValue(), `edit-${width}@example.test`)
    assert.equal(await field('resign_date').inputValue(), day)
    await page.waitForFunction(() => document.querySelector('.avatar-row img')?.naturalWidth === 2)
    if (width === 1440) {
      await field('name').fill('Cập nhật khi mất phản hồi')
      await button('Xác nhận').click()
      await page.route(editRequest, async (route) => {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        await route.abort()
      }, { times: 1 })
      await button('Cập nhật').click()
      await page.getByText('Chưa xác định được kết quả cập nhật. Hãy kiểm tra lại hồ sơ nhân viên.').waitFor()
      assert.equal(await button('Cập nhật').count(), 0)
      const popupReady = page.context().waitForEvent('page', { timeout: 8000 })
      await page.getByRole('link', { name: 'Kiểm tra hồ sơ trong tab mới' }).click()
      const popup = await popupReady
      await popup.locator('#registration-name').waitFor()
      assert.equal(await popup.locator('#registration-name').inputValue(), 'Cập nhật khi mất phản hồi')
      await popup.close()
    }
    await page.getByRole('link', { name: 'Danh sách nhân viên', exact: true }).click()
    await page.locator('#employee-status-1').uncheck()
    await page.locator('#employee-keyword').fill(code)
    await button('Tìm kiếm').click()
    await page.getByRole('row', { name: new RegExp(code) }).getByText('Đã nghỉ việc', { exact: true }).waitFor()
    await page.goto(web + '/hr/employees/21/edit')
    await page.waitForURL('**/hr/employees')
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`Employee edit passed at ${width}px`)
  }
  assert.equal(fixture.messages.length, 0)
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
