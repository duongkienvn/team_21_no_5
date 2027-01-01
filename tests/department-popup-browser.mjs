import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const require = createRequire(import.meta.url)
const { chromium, expect } = require(
  process.env.PLAYWRIGHT_TEST_MODULE || '../final-frontend/node_modules/@playwright/test',
)
const php = process.env.PHP_BIN || 'php'
const origin = 'http://127.0.0.1:5269'
const env = {
  ...process.env,
  DB_HOST: '127.0.0.1',
  DB_NAME: 'hrm_login_test_' + randomBytes(6).toString('hex'),
  CORS_ORIGINS: origin,
  SESSION_SECURE: '0',
  SMTP_HOST: '',
}
delete env.PHP_CLI_SERVER_WORKERS
mkdirSync('.local', { recursive: true })
const sessions = mkdtempSync(resolve('.local/department-popup-'))
const fixture = (file, action) =>
  JSON.parse(
    execFileSync(php, ['tests/' + file + '-fixture.php', action], {
      env,
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
    }),
  )
const servers = []
const start = (program, args, options) => {
  const child = spawn(program, args, { env, windowsHide: true, stdio: 'inherit', ...options })
  const closed = once(child, 'close')
  closed.catch(() => {})
  servers.push({ child, closed })
}
async function ready(url) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (
      await fetch(url, { signal: AbortSignal.timeout(500) }).then(
        (r) => r.ok,
        () => false,
      )
    )
      return
    await delay(100)
  }
  throw new Error('Private test server unavailable at ' + url)
}

let browser
try {
  fixture('login', 'create')
  const { ids } = fixture('department-management', 'seed')
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const address = '127.0.0.1:' + socket.address().port
  await new Promise((done) => socket.close(done))
  const base = 'http://' + address
  start(php, ['-d', 'session.save_path=' + sessions, '-S', address, '-t', 'final-api/web'], {
    stdio: 'ignore',
  })
  await ready(base + '/index.php?route=health')
  start(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      '--host',
      '127.0.0.1',
      '--port',
      '5269',
      '--strictPort',
      '--configLoader',
      'native',
    ],
    { cwd: resolve('final-frontend'), env: { ...env, VITE_API_BASE_URL: base } },
  )
  await ready(origin)

  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let writes = 0
  page.on('request', (request) => {
    if (
      new URL(request.url()).searchParams.get('route')?.startsWith('department') &&
      ['POST', 'PUT', 'DELETE'].includes(request.method())
    )
      writes++
  })
  const apiRoute = (name) => (url) => url.origin === base && url.searchParams.get('route') === name
  const departmentListApi = apiRoute('departments')
  const listPath = '/hr/departments?q=T35&page=2&per_page=20'
  const list = page.getByRole('region', { name: 'Danh sách phòng ban' })
  const create = page.getByRole('link', { name: 'Thêm phòng ban' })
  const edit = (code) => page.getByRole('link', { name: 'Sửa phòng ban ' + code, exact: true })
  const dialog = page.locator('dialog[open]')
  const close = dialog.getByRole('button', { name: 'Đóng hộp thoại' })
  const save = dialog.getByRole('button', { name: 'Lưu', exact: true })
  const code = dialog.locator('#department-code')
  const name = dialog.locator('#department-name')
  const description = dialog.locator('#department-description')
  const manager = dialog.locator('#department-manager')
  const keyword = page.locator('#department-keyword')
  const position = list.locator('tbody tr').first().locator('td').first()
  const submitFromForm = () => dialog.locator('form').evaluate((form) => form.requestSubmit())
  const openCreate = async () => {
    await create.click()
    await expect(dialog).toHaveAccessibleName('Tạo phòng ban')
    await expect(manager).toBeEnabled()
  }
  const openEdit = async (departmentCode) => {
    await edit(departmentCode).click()
    await expect(dialog).toHaveAccessibleName('Sửa phòng ban')
    await expect(code).toHaveValue(departmentCode)
    await expect(manager).toBeEnabled()
  }

  await page.goto(origin + '/login')
  await page.locator('#login-username').fill('hr@technova.test')
  await page.locator('#login-password').fill('Demo@123')
  await page.locator('button[type="submit"]').click()
  await page.waitForURL('**/hr/home')
  await page.goto(origin + listPath)
  await expect(position).toHaveText('21')
  await expect(keyword).toHaveValue('T35')

  await create.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toHaveAccessibleName('Tạo phòng ban')
  await expect(manager).toBeEnabled()
  await expect(close).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(save).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await name.fill('Không lưu bản nháp')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(create).toBeFocused()
  const detailApi = apiRoute('department')
  await page.route(detailApi, (route) => route.abort(), { times: 1 })
  await edit('T353').click()
  await expect(dialog.getByText(/Không thể tải thông tin phòng ban/)).toBeVisible()
  await expect(save).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Thử lại', exact: true }).click()
  await expect(code).toHaveValue('T353')
  await expect(manager).toBeEnabled()
  await expect(description).toHaveValue('Mô tả ban đầu')
  await name.fill('Hủy sửa')
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(edit('T353')).toBeFocused()
  await openEdit('T353')
  await close.click()
  await expect(edit('T353')).toBeFocused()
  assert.equal(writes, 0)

  await openCreate()
  await expect(code).toHaveValue('')
  await expect(name).toHaveValue('')
  await expect(description).toHaveValue('')
  await code.fill('T353')
  await save.click()
  await expect(name).toBeFocused()
  await expect(dialog.getByText('Hãy nhập tên phòng ban.')).toBeVisible()
  assert.equal(writes, 0)
  await name.fill('Tạo từ popup')
  await save.click()
  await expect(dialog.getByText('Mã phòng ban đã tồn tại.')).toBeVisible()
  await expect(code).toBeFocused()
  await expect(name).toHaveValue('Tạo từ popup')
  await code.fill('POP69')
  assert.equal(await manager.locator('option[value="21"]').count(), 0)
  await page.route(departmentListApi, (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    return route.continue({
      postData: JSON.stringify({ ...route.request().postDataJSON(), manager_id: 21 }),
    })
  })
  await save.click()
  await expect(dialog.getByText('Trưởng phòng không hợp lệ.')).toBeVisible()
  await expect(manager).toBeFocused()
  await expect(name).toHaveValue('Tạo từ popup')
  await page.unroute(departmentListApi)

  let release
  const gate = new Promise((done) => {
    release = done
  })
  await page.route(departmentListApi, async (route) => {
    if (route.request().method() === 'POST') await gate
    await route.continue()
  })
  const beforeCreate = writes
  await save.click()
  try {
    await expect(dialog.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled()
    await expect(close).toBeDisabled()
    await submitFromForm()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
  } finally {
    release()
  }
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Tạo phòng ban thành công')).toBeVisible()
  await expect(position).toHaveText('21')
  await expect(keyword).toHaveValue('T35')
  await expect(create).toBeFocused()
  assert.equal(writes, beforeCreate + 1)
  assert.equal(page.url(), origin + listPath)
  await page.unroute(departmentListApi)

  await openEdit('T353')
  await name.fill('Tên sửa trên trang hai')
  await save.click()
  await expect(list.getByText('Tên sửa trên trang hai')).toBeVisible()
  await expect(position).toHaveText('21')
  await expect(edit('T353')).toBeFocused()
  await page.reload()
  await expect(list.getByText('Tên sửa trên trang hai')).toBeVisible()
  for (const [previous, replacement] of [
    ['T353', 'POP693'],
    ['T352', 'POP692'],
    ['T351', 'POP691'],
  ]) {
    await openEdit(previous)
    if (previous === 'T351') await manager.selectOption('')
    await code.fill(replacement)
    await save.click()
    await expect(dialog).toHaveCount(0)
    await expect(edit(previous)).toHaveCount(0)
  }
  await expect(position).toHaveText('1')
  await expect(keyword).toHaveValue('T35')
  await expect(list).toBeFocused()

  await page.setViewportSize({ width: 390, height: 800 })
  await openCreate()
  const fits = () =>
    dialog.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth &&
        element.getBoundingClientRect().width < innerWidth &&
        document.documentElement.scrollWidth <= innerWidth,
    )
  assert.ok(await fits(), 'Mobile popup and page fit viewport width')
  await code.fill('POP69LOST')
  await name.fill('Tạo khi mất phản hồi')
  await description.fill('Mô tả cần đối chiếu')
  await page.route(departmentListApi, async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    assert.equal((await route.fetch()).status(), 201)
    await route.abort()
  })
  const beforeLostSave = writes
  await save.click()
  await expect(dialog.getByText(/Chưa thể xác nhận kết quả lưu/)).toBeVisible()
  await expect(page.getByText('Tạo phòng ban thành công')).toHaveCount(0)
  await expect(description).toHaveValue('Mô tả cần đối chiếu')
  await expect(save).toBeDisabled()
  await submitFromForm()
  await dialog.getByRole('button', { name: 'Kiểm tra dữ liệu đã lưu' }).click()
  await expect(dialog.getByRole('status')).toContainText('Dữ liệu hiện tại khớp')
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  assert.equal(writes, beforeLostSave + 1)
  await page.unroute(departmentListApi)
  await keyword.fill('POP69LOST')
  await page.getByRole('button', { name: 'Tìm kiếm' }).click()
  await expect(list.getByText('Tạo khi mất phản hồi')).toBeVisible()
  await page.getByRole('button', { name: 'Xóa phòng ban POP69LOST' }).click()
  await expect(dialog).toHaveAccessibleName('Xóa phòng ban')
  await dialog.getByRole('button', { name: 'Xóa phòng ban', exact: true }).click()
  await expect(page.getByText('Xóa phòng ban thành công')).toBeVisible()
  await expect(list.getByText('Không tìm thấy phòng ban')).toBeVisible()

  await page.setViewportSize({ width: 1440, height: 960 })
  await page.evaluate(() => {
    document.documentElement.style.zoom = '2'
  })
  await openCreate()
  assert.ok(await fits(), 'Popup reflows at 200% CSS zoom')
  await code.fill('POP69ZOOM')
  await name.fill('Tạo ở mức thu phóng 200%')
  await description.press('Tab')
  await page.keyboard.press('Tab')
  await expect(save).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Tạo phòng ban thành công')).toBeVisible()
  await expect(dialog).toHaveCount(0)

  await page.goto(origin + '/hr/departments/new?q=T35&page=1&per_page=20')
  await expect(page.getByRole('heading', { name: 'Tạo phòng ban' })).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Hủy', exact: true }).click()
  await expect(keyword).toHaveValue('T35')
  await page.goto(origin + '/hr/departments/' + ids[3] + '/edit?q=T35&page=1&per_page=20')
  await expect(page.locator('#department-code')).toHaveValue('POP693')
  await expect(page.locator('#department-name')).toHaveValue('Tên sửa trên trang hai')
  await page.goto(origin + listPath)
  await openCreate()
  await code.fill('POP69EX')
  await name.fill('Phiên hết hạn')
  fixture('department-management', 'lock-hr')
  const expiredWrite = page.waitForResponse(
    (response) =>
      departmentListApi(new URL(response.url())) && response.request().method() === 'POST',
  )
  await save.click()
  assert.equal((await expiredWrite).status(), 403)
  await page.waitForURL('**/login?reason=expired')
  await expect(dialog).toHaveCount(0)
  assert.deepEqual(errors, [])
  console.log('Department popup browser checks passed on desktop, mobile and 200% CSS zoom.')
} finally {
  try {
    await browser?.close()
  } finally {
    for (const { child } of servers) if (child.exitCode === null) child.kill()
    await Promise.allSettled(servers.map(({ closed }) => closed))
    try {
      fixture('department-management', 'drop')
    } finally {
      rmSync(sessions, { recursive: true, force: true })
    }
  }
}
