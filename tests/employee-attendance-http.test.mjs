import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, openSync, closeSync, rmSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

test('employee attendance history and Home use real PHP sessions and scoped database records', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_NAME: `hrm_employee_attendance_test_${randomBytes(6).toString('hex')}` }
  const directory = mkdtempSync(join(tmpdir(), 'employee-attendance-'))
  const logPath = join(directory, 'http.log')
  const fixture = (operation) => execFileSync(php, ['tests/employee-attendance-fixture.php', operation], { env, timeout: 20000 })
  const socket = createServer()
  let server
  let closed
  let log
  try {
    fixture('create')
    await new Promise((resolve, reject) => {
      socket.once('error', reject)
      socket.listen(0, '127.0.0.1', resolve)
    })
    const port = socket.address().port
    await new Promise((resolve) => socket.close(resolve))
    log = openSync(logPath, 'a')
    server = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env, stdio: ['ignore', log, log],
    })
    closed = new Promise((resolve) => server.once('close', resolve))
    let startupError
    server.once('error', (error) => { startupError = error })
    const base = `http://127.0.0.1:${port}/index.php?route=`
    const client = () => {
      let cookie = ''
      let token = ''
      return async (route, method = 'GET', body) => {
        const response = await fetch(base + route, {
          method,
          headers: { Cookie: cookie, 'X-CSRF-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(4000),
        })
        const json = await response.json()
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        token = json.data?.csrf_token ?? token
        assert.equal(json.code, response.status)
        assert.equal(json.success, response.ok)
        return json
      }
    }

    const deadline = performance.now() + 6000
    let ready = false
    while (performance.now() < deadline && server.exitCode === null && !startupError) {
      try {
        ready = (await client()('health')).success
      } catch {
        // PHP may still be starting.
      }
      if (ready) break
      await delay(40)
    }
    assert.ok(ready, startupError?.message || readFileSync(logPath, 'utf8'))
    const login = async (username, company_code = '') => {
      const request = client()
      await request('session')
      const response = await request('login', 'POST', { username, company_code, password: 'Demo@123' })
      assert.equal(response.code, 200, response.message)
      return request
    }
    const get = async (request, route) => {
      const response = await request(route)
      assert.equal(response.code, 200, response.message)
      return response.data
    }
    const history = 'employee-attendance'
    const overview = 'employee-attendance-overview'
    const february = history + '&month=2024-02'
    const employee = await login('employee01@example.test', 'technova')
    const coworker = await login('employee02@example.test', 'technova')
    const otherTenant = await login('employee01@example.test', 'codewave')
    const row = (result, day) => result.days.find(({ date }) => date === `2024-02-${day}`)

    await t.test('role, method and active employee/HR are enforced through the existing auth contract', async () => {
      const admin = await login('admin')
      const hr = await login('hr@technova.test')
      for (const route of [history, overview]) {
        assert.equal((await client()(route)).errors.auth, 'unauthenticated')
        assert.equal((await admin(route)).errors.auth, 'forbidden')
        assert.equal((await hr(route)).errors.auth, 'forbidden')
        assert.equal((await employee(route, 'POST')).code, 405)
      }
    })

    await t.test('server default month, leap year, month length and validation', async () => {
      const home = await get(employee, overview)
      assert.match(home.server_time, /\+07:00$/)
      assert.equal(home.today.date, home.server_time.slice(0, 10))
      const current = await get(employee, history)
      assert.equal(current.month, current.current_month)
      assert.equal(current.days.at(-1).date, home.today.date)
      assert.equal((await get(employee, february)).days.length, 29)
      assert.equal((await get(employee, history + '&month=2024-03')).days.length, 31)
      assert.equal((await get(employee, history + '&month=2024-04')).days.length, 30)
      for (const invalidMonth of ['month=2024-13', 'month=9999-01', 'month=2024-2', 'month=2024-02-29', 'month=', 'month[]=2024-02', 'month=%202024-02']) {
        const response = await employee(history + '&' + invalidMonth)
        assert.equal(response.code, 422)
        assert.ok(response.errors.month)
      }
    })

    await t.test('saved minutes, work/leave totals, overlapping requests and status priority', async () => {
      fixture('change-config')
      const result = await get(employee, february)
      assert.deepEqual(result.summary, {
        work_days: 4.5, late_count: 3, late_minutes: 28, early_count: 3, leave_days: 5, unpaid_leave_days: 0.5,
      })
      for (const [day, status] of [
        ['01', 'gray'], ['02', 'M'], ['03', '✓'], ['05', 'P'], ['07', '½P'], ['08', 'KL'],
        ['09', '½P'], ['12', 'T'], ['13', 'MS'], ['14', 'V'], ['15', 'V'], ['29', 'P'],
      ]) assert.equal(row(result, day).status, status, day)
      assert.equal(row(result, '02').work_minutes, 439)
      assert.equal(row(result, '02').late_minutes, 17)
      assert.equal(row(result, '02').edited_reason, 'Bổ sung theo HR')
      assert.equal(row(result, '03').is_work_day, false)
      assert.equal(row(result, '07').early_minutes, 42)
      assert.equal(row(result, '12').check_out, null)
      assert.equal(row(result, '12').work_minutes, null)
      assert.deepEqual(row(result, '08').approved_leave, ['Nghỉ ốm', 'Nghỉ không lương'])
      assert.equal((await get(employee, history + '&month=2024-03')).summary.leave_days, 2)
      assert.doesNotMatch(JSON.stringify(result), /192\.0\.2\.5|check_in_ip|employee_id|company_id|Cùng công ty|Khác công ty/)
    })

    await t.test('No15 quota follows server year, excludes other types and can be negative', async () => {
      const past = await get(employee, february)
      const home = await get(employee, overview + '&company_id=2&employee_id=21')
      assert.deepEqual(past.leave, home.leave)
      assert.equal(home.leave.annual_remaining, -1.5)
      assert.equal(home.leave.pending_count, 3)
      assert.equal(home.leave.year, Number(home.today.date.slice(0, 4)))
    })

    await t.test('tenant and coworker isolation, employment bounds and session revocation', async () => {
      assert.equal(row(await get(employee, february + '&company_id=2&employee_id=21'), '02').work_minutes, 439)
      assert.equal(row(await get(coworker, february + '&company_id=1&employee_id=1'), '02').work_minutes, 777)
      assert.equal(row(await get(otherTenant, february + '&company_id=1&employee_id=1'), '02').work_minutes, 888)
      const march = await get(coworker, history + '&month=2024-03')
      assert.equal(march.days.find(({ date }) => date === '2024-03-14').status, 'V')
      assert.equal(march.days.find(({ date }) => date === '2024-03-15').status, 'gray')
      fixture('lock-hr')
      assert.equal((await employee(history)).errors.auth, 'invalid_session')
      assert.equal((await employee(overview)).errors.auth, 'unauthenticated')
      assert.equal((await otherTenant(overview)).code, 200)
      fixture('unlock-hr')
      fixture('resign')
      assert.equal((await otherTenant(history)).errors.auth, 'invalid_session')
    })
  } finally {
    if (server && closed) {
      if (server.exitCode === null && server.signalCode === null) server.kill()
      const terminate = setTimeout(() => server.kill('SIGKILL'), 3000)
      try {
        await closed
      } finally {
        clearTimeout(terminate)
      }
    }
    if (log !== undefined) closeSync(log)
    try {
      fixture('drop')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
})
