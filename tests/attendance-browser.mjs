import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright')
const php = process.env.PHP_BIN || 'php'
const env = {
  ...process.env,
  DB_NAME: 'hrm_employee_attendance_test_' + randomBytes(6).toString('hex'),
  SMTP_HOST: '',
  CORS_ORIGINS: 'http://127.0.0.1:5196',
  VITE_API_BASE_URL: 'http://127.0.0.1:8196',
}
const fixture = (operation) =>
  execFileSync(php, ['tests/employee-attendance-fixture.php', operation], { env, timeout: 20000 })
const dir = mkdtempSync(join(tmpdir(), 'grid-'))
const workers = []
async function start(command, args, url, cwd = '.') {
  const child = spawn(command, args, { cwd, env, stdio: 'ignore' })
  workers.push({ child, closed: once(child, 'close') })
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await delay(100)
    if (
      await fetch(url, { signal: AbortSignal.timeout(1000) }).then(
        (r) => r.ok,
        () => false,
      )
    ) {
      assert.equal(child.exitCode, null)
      return
    }
  }
  throw Error('Cannot start ' + url)
}
let browser
try {
  fixture('create')
  fixture('grid')
  await start(
    php,
    ['-d', 'session.save_path=' + dir, '-S', '127.0.0.1:8196', '-t', 'final-api/web'],
    env.VITE_API_BASE_URL + '/index.php?route=health',
  )
  await start(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5196', '--strictPort'],
    env.CORS_ORIGINS,
    'final-frontend',
  )
  browser = await chromium.launch()
  for (const width of [1440, 390]) {
    const login = async (employee = false) => {
      const context = await browser.newContext({ viewport: { width, height: 860 } })
      const page = await context.newPage()
      page.setDefaultTimeout(7000)
      await page.goto(env.CORS_ORIGINS + '/login')
      if (employee) await page.fill('#login-company_code', 'technova')
      await page.fill('#login-username', employee ? 'employee01@example.test' : 'hr@technova.test')
      await page.fill('#login-password', 'Demo@123')
      await page.click('.login-submit')
      await page.waitForURL('**/home')
      return page
    }
    if (width === 1440) {
      const smoke = await browser.newPage({ viewport: { width, height: 860 } })
      await smoke.goto(env.CORS_ORIGINS + '/login')
      await smoke.waitForSelector('#login-username')
      const homeChecks = await smoke.evaluate(
        readFileSync('tests/home-browser.js', 'utf8') + '\nhomeBrowserTest()',
      )
      console.log('Home checks', homeChecks.length)
      await smoke.close()
    }
    const page = await login()
    await page.goto(env.CORS_ORIGINS + '/foundation')
    await page.waitForSelector('#component-search')
    const checks = await page.evaluate(readFileSync('tests/browser-smoke.js', 'utf8') + '\nfoundationSmokeTest()')
    console.log('Foundation checks', width, checks.length)
    await page.goto(env.CORS_ORIGINS + '/hr/attendance')
    await page.locator('.attendance tbody th').first().waitFor()
    await page.fill('#attendance-month', '2024-02')
    await page.click('.attendance [type=submit]')
    await page.locator('.attendance h2').filter({ hasText: '2024-02' }).waitFor()
    await page.click('[aria-label="Trang sau"]')
    await page.locator('.page-number').filter({ hasText: '2' }).waitFor()
    await page.selectOption('#department', '1')
    await page.fill('#keyword', 'NV0001')
    await page.route('**/*route=attendance-grid', (r) => r.abort(), { times: 1 })
    await page.click('.attendance [type=submit]')
    await page.getByText('Thử lại', { exact: true }).click()
    const cell = page.locator('[title^="NV0001 · 2024-02-02"]')
    await cell.focus()
    assert.match(await page.innerText('.tip'), /08:46:00/)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await cell.click()
    await page.getByRole('button', { name: 'Hủy' }).click()
    await cell.waitFor()
    assert.equal(await page.inputValue('#keyword'), 'NV0001')
    assert.equal(await page.inputValue('#department'), '1')
    const missing = page.locator('[title^="NV0001 · 2024-02-' + (width === 390 ? '15' : '14') + '"]')
    await missing.click()
    await page.getByRole('button', { name: 'Lưu' }).click()
    await page.getByText('Hãy nhập lý do sửa công.').first().waitFor()
    await page.fill('#check_in', '08:30:00')
    await page.fill('#check_out', '17:30:00')
    await page.fill('#edited_reason', 'Đối chiếu')
    await page.getByRole('button', { name: 'Lưu' }).click()
    await missing.waitFor()
    assert.match(await missing.getAttribute('title'), /17:30/)
    await missing.click()
    await page.fill('#edited_reason', 'Kiểm tra xung đột')
    const second = await page.context().newPage()
    await second.goto(page.url())
    await second.fill('#edited_reason', 'Cập nhật khác')
    await second.getByRole('button', { name: 'Lưu' }).click()
    await second.waitForURL((url) => url.pathname === '/hr/attendance')
    await second.close()
    await page.getByRole('button', { name: 'Lưu' }).click()
    await page.getByText('Tải lại chi tiết').click()
    await page.getByText(/Cập nhật khác/).waitFor()
    await page.fill('#edited_reason', 'Mất kết nối')
    await page.route('**/*route=attendance-edit', (r) => r.abort(), { times: 1 })
    await page.getByRole('button', { name: 'Lưu' }).click()
    await page.getByText(/Chưa xác định kết quả/).waitFor()
    fixture('lock-hr')
    await page.getByText('Tải lại chi tiết').click()
    await page.waitForURL((url) => url.pathname === '/login')
    assert.equal(await page.locator('#edited_reason').count(), 0)
    fixture('unlock-hr')
    await page.close()
    fixture('review-clear')
    fixture('leave-setup')
    const nv = await login(true)
    await nv.locator('.home-features [href="/employee/attendance"]').click()
    await nv.fill('#employee-attendance-month', '2024-02')
    await nv.click('.month-filter [type=submit]')
    await nv.getByText('HR đã sửa: Cập nhật khác').first().waitFor()
    await nv.goto(env.CORS_ORIGINS + '/employee/home')
    const summary = nv.locator('#employee-leave-summary')
    await summary.getByText('0 đơn').waitFor()
    await nv.locator('.home-features [href="/employee/leave/new"]').click()
    const submit = () => nv.getByRole('button', { name: 'Xác nhận', exact: true }).click()
    const register = () => nv.getByRole('button', { name: 'Đăng ký', exact: true }).click()
    await submit()
    await nv.getByText('Hãy nhập lý do.').waitFor()
    await nv.selectOption('#leave-type', '1')
    const serverYear = Number((await nv.innerText('.balance')).match(/\d{4}/)[0])
    const date = new Date(Date.UTC(serverYear, 11, 31))
    while ([6, 0].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() - 1)
    const selected = date.toISOString().slice(0, 10)
    await nv.fill('#start-date', selected)
    await nv.locator('#end-date:enabled').fill(selected)
    await nv.selectOption('#period', '1')
    await nv.fill('#reason', 'Nghỉ buổi sáng')
    await nv.getByText(/dự kiến · 0,5/).waitFor()
    await submit()
    await nv.getByRole('button', { name: 'Sửa lại' }).click()
    assert.equal(await nv.inputValue('#reason'), 'Nghỉ buổi sáng')
    await submit()
    await nv.getByRole('button', { name: 'Đăng ký', exact: true }).waitFor()
    assert.deepEqual(JSON.parse(fixture('leave-state')), [])
    assert.ok(await nv.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await register()
    await nv.getByText('Bạn đã đăng ký thành công đơn nghỉ.').waitFor()
    await nv.getByText(/chưa xác nhận được việc gửi email/).waitFor()
    await nv.getByText('Trở về trang chủ').click()
    await summary.getByText('1 đơn').waitFor()
    await summary.getByText('0,5 ngày').waitFor()
    await nv.route('**/*route=employee-leave', r => r.abort(), {times:1})
    await nv.locator('.home-features [href="/employee/leave"]').click()
    await nv.getByText('Thử lại').click()
    await nv.getByText('Nghỉ buổi sáng').waitFor()
    await nv.route('**/*route=employee-leave', async r=>{
      const response=await r.fetch()
      await delay(400)
      await r.fulfill({response}).catch(()=>{})
    },{times:1})
    await nv.selectOption('#leave-year','2024')
    await nv.getByText('Đang tải đơn nghỉ…').waitFor()
    await nv.selectOption('#leave-year',String(serverYear))
    await delay(450)
    await nv.getByText('Nghỉ buổi sáng').waitFor()
    await nv.selectOption('#leave-year','2024')
    await nv.getByText('Chưa có đơn nghỉ trong năm này.').waitFor()
    await nv.reload()
    await nv.getByText('Chưa có đơn nghỉ trong năm này.').waitFor()
    assert.equal(await nv.inputValue('#leave-year'),'2024')
    await nv.goto(env.CORS_ORIGINS+'/employee/home')
    await nv.locator('.home-features [href="/employee/leave/new"]').click()
    await nv.selectOption('#leave-type', '2')
    await nv.fill('#start-date', selected)
    await nv.locator('#end-date:enabled').fill(selected)
    await nv.fill('#reason', 'Nghỉ ốm')
    await submit()
    await nv.getByText(/Đã có đơn nghỉ khác/).waitFor()
    await nv.selectOption('#period', '2')
    await submit()
    await nv.route(
      '**/*route=employee-leave-create',
      async (route) => {
        await route.fetch()
        await route.abort()
      },
      { times: 1 },
    )
    await register()
    await nv.getByText(/Chưa xác định kết quả đăng ký/).waitFor()
    assert.equal(JSON.parse(fixture('leave-state')).length, 2)
    assert.equal(await nv.getByRole('button', { name: 'Đăng ký', exact: true }).count(), 0)
    await nv.getByText('Trở về trang chủ').click()
    await summary.getByText('2 đơn').waitFor()
    const hr = await login()
    const reviewUrl = env.CORS_ORIGINS + '/hr/leave'
    await hr.goto(reviewUrl)
    const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
    const confirm = (page) => page.locator('dialog[open] [data-modal-confirm]')
    const approve = button(hr, 'Duyệt')
    const reject = button(hr, 'Từ chối')
    const stale = await hr.context().newPage()
    stale.setDefaultTimeout(7000)
    await stale.goto(reviewUrl)
    await button(stale, 'Duyệt').click()
    let writes = 0
    hr.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('hr-leave-decision')) writes++
    })
    await approve.focus()
    await hr.keyboard.press('Enter')
    await hr.getByText(/Duyệt đơn Phép năm của .*buổi sáng.*0,5 ngày/).waitFor()
    await hr.keyboard.press('Escape')
    await hr.locator('dialog[open]').waitFor({ state: 'detached' })
    assert.ok(await approve.evaluate((el) => el === document.activeElement))
    await reject.click()
    await button(hr, 'Hủy').click()
    assert.equal(writes, 0)
    await approve.click()
    await confirm(hr).evaluate((el) => {
      el.click()
      el.click()
    })
    await hr.getByText('Đã duyệt đơn nghỉ.').waitFor()
    await hr.getByText(/chưa xác nhận được việc gửi email/).waitFor()
    assert.equal(writes, 1)
    await confirm(stale).click()
    await stale
      .locator('dialog[open]')
      .getByText(/Đơn đã được xử lý/)
      .waitFor()
    await stale.close()
    await reject.click()
    await confirm(hr).click()
    await hr.getByText('Hãy nhập lý do từ chối.').waitFor()
    await hr.fill('#reject-reason', '<b>Thiếu thông tin')
    fixture('review-block')
    try {
      await confirm(hr).click()
      await hr
        .locator('dialog[open]')
        .getByText(/Chưa xác định kết quả/)
        .waitFor()
      assert.equal(await hr.inputValue('#reject-reason'), '<b>Thiếu thông tin')
    } finally {
      fixture('review-unblock')
    }
    await hr.keyboard.press('Escape')
    await reject.click()
    await hr.fill('#reject-reason', '<b>Thiếu thông tin')
    await hr.route(
      '**/*route=hr-leave-decision',
      async (r) => {
        await r.fetch()
        await r.abort()
      },
      { times: 1 },
    )
    await confirm(hr).click()
    await hr
      .locator('dialog[open]')
      .getByText(/Chưa xác định kết quả/)
      .waitFor()
    await hr.keyboard.press('Escape')
    await hr.getByText('Không tìm thấy đơn nghỉ phù hợp.').waitFor()
    assert.equal(writes, 3)
    await hr.uncheck('#status-1')
    await hr.click('.review [type=submit]')
    await hr.locator('tbody').getByText('<b>Thiếu thông tin').waitFor()
    assert.equal(await hr.locator('tbody button').count(), 0)
    await nv.reload()
    await summary.getByText('0 đơn').waitFor()
    await summary.getByText('0,5 ngày').waitFor()

    // Use a completed working day so No11 and No14 both render the leave symbol.
    fixture('review-legacy')
    await hr.goto(reviewUrl)
    await hr.locator('tbody tr').filter({ hasText: '2024-02-02 (buổi sáng)' }).getByRole('button', { name: 'Duyệt' }).click()
    await confirm(hr).click()
    await hr.getByText('Đã duyệt đơn nghỉ.').waitFor()
    await hr.goto(env.CORS_ORIGINS + '/hr/attendance?month=2024-02&q=NV0001')
    assert.equal(await hr.innerText('[title^="NV0001 · 2024-02-02"]'), '½P')
    await hr.close()
    await nv.goto(env.CORS_ORIGINS + '/employee/attendance')
    await nv.fill('#employee-attendance-month', '2024-02')
    await nv.click('.month-filter [type=submit]')
    assert.match(await nv.locator('tr:has(time[datetime="2024-02-02"])').innerText(), /½P/)
    await nv.goto(env.CORS_ORIGINS + '/employee/home')

    await nv.locator('.home-features [href="/employee/leave/new"]').click()
    await nv.goto(env.CORS_ORIGINS+'/employee/leave?year=2024')
    const cancel = nv.locator('.history tbody button').first()
    await cancel.focus()
    await nv.keyboard.press('Enter')
    await confirm(nv).waitFor()
    await nv.keyboard.press('Escape')
    await nv.locator('dialog[open]').waitFor({ state:'detached' })
    assert.ok(await cancel.evaluate(el=>el===document.activeElement))
    let cancellations=0
    nv.on('request',r=>{if(r.url().includes('employee-leave-cancel')) cancellations++})
    await cancel.click()
    await confirm(nv).evaluate(el=>{el.click();el.click()})
    await nv.getByText('Đã hủy đơn nghỉ.').waitFor()
    await nv.getByText('Đã hủy',{exact:true}).waitFor()
    assert.equal(cancellations,1)
    await nv.route('**/*route=employee-leave-cancel',async r=>{await r.fetch();await r.abort()},{times:1})
    await cancel.click()
    await confirm(nv).click()
    await nv.getByText(/Chưa xác định kết quả hủy/).waitFor()
    await nv.getByText('Đã hủy',{exact:true}).nth(1).waitFor()
    assert.equal(cancellations,2)
    assert.equal(await nv.inputValue('#leave-year'),'2024')
    await nv.locator('.history [href="/employee/leave/new"]').click()
    await nv.fill('#reason', 'Dữ liệu phiên cũ')
    fixture('lock-hr')
    await submit()
    await nv.waitForURL((url) => url.pathname === '/login')
    assert.equal(await nv.locator('#reason').count(), 0)
    fixture('unlock-hr')
    await nv.close()
    fixture('review')
    const review = await login()
    await review.route('**/*route=hr-leave', (r) => r.abort(), { times: 1 })
    await review.goto(env.CORS_ORIGINS + '/hr/leave')
    await review.getByText('Thử lại', { exact: true }).click()
    await review.locator('.review summary').focus()
    await review.keyboard.press('Enter')
    await review.locator('details[open]').waitFor()
    assert.match(await review.innerText('details[open]'), /<b>/)
    await review.locator('.short').first().waitFor()
    assert.ok(await review.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await review.click('[aria-label="Trang sau"]')
    await review.locator('.page-number').filter({ hasText: '2' }).waitFor()
    await review.selectOption('.page-size select', '20')
    await review.locator('.review tbody tr').nth(19).waitFor()
    const search = () => review.click('.review [type=submit]')
    await review.fill('#leave-q', 'Không có')
    await search()
    await review.getByText('Không tìm thấy đơn nghỉ phù hợp.').waitFor()
    await review.fill('#leave-q', 'NV0001')
    await review.uncheck('#status-1')
    await search()
    await review.locator('.review tbody tr').nth(4).waitFor()
    await review.getByText('Đặt lại', { exact: true }).click()
    await review.locator('.review tbody tr').nth(9).waitFor()
    assert.equal(await review.isChecked('#status-1'), true)
    await button(review, 'Duyệt').click()
    await confirm(review).click()
    await review.getByText('Nhân viên không đủ ngày phép năm.').waitFor()
    await review.keyboard.press('Escape')
    await review.route(
      '**/*route=hr-leave',
      async (route) => {
        const response = await route.fetch()
        await delay(400)
        await route.fulfill({ response }).catch(() => {})
      },
      { times: 1 },
    )
    await review.fill('#leave-q', 'NV0001')
    await search()
    await review.locator('.review table[aria-busy=true]').waitFor()
    await review.fill('#leave-q', 'Không có')
    await search()
    await review.getByText('Không tìm thấy đơn nghỉ phù hợp.').waitFor()
    await delay(450)
    assert.equal(await review.locator('.review summary').count(), 0)
    await review.getByText('Đặt lại', { exact: true }).click()
    await review.locator('.review tbody tr').nth(9).waitFor()
    await review.selectOption('#leave-department', '2')
    await search()
    await review.getByText('21 đơn nghỉ').waitFor()
    await review.selectOption('.page-size select', '20')
    await review.locator('.review tbody tr').nth(19).waitFor()
    await review.click('[aria-label="Trang sau"]')
    await review.locator('.page-number').filter({ hasText: '2' }).waitFor()
    await button(review, 'Từ chối').click()
    await review.fill('#reject-reason', 'Thử trang cuối')
    await confirm(review).click()
    await review.getByText('Đã từ chối đơn nghỉ.').waitFor()
    await review.getByText('20 đơn nghỉ').waitFor()
    await review.locator('.page-number').filter({ hasText: '1' }).waitFor()
    fixture('lock-hr')
    await search()
    await review.waitForURL((url) => url.pathname === '/login')
    assert.equal(await review.locator('.review').count(), 0)
    fixture('unlock-hr')
    await review.close()
    fixture('review-clear')

    console.log('PASS', width)
  }
} finally {
  await browser?.close()
  for (const { child, closed } of workers) {
    if (child.exitCode === null) child.kill('SIGKILL')
    await closed
  }
  rmSync(dir, { recursive: true, force: true })
  fixture('drop')
}
