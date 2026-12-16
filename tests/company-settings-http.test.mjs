import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, openSync, closeSync, rmSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const settings = 'company-settings'
const validate = 'company-settings-validate'

test('No6 saves settings only for the current HR company', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = {
    ...process.env,
    DB_NAME: `hrm_company_settings_test_${randomBytes(6).toString('hex')}`,
    SESSION_SECURE: '0',
    PHP_CLI_SERVER_WORKERS: undefined,
  }
  const dir = mkdtempSync(join(tmpdir(), 'company-settings-'))
  const fixture = (command, ...args) => execFileSync(php, ['tests/company-settings-fixture.php', command, ...args], {
    env, encoding: 'utf8', timeout: 20000,
  })
  const state = () => JSON.parse(fixture('state'))
  let server, closed, log, base

  function client() {
    let cookie = '', csrf = ''
    return async (route, method = 'GET', body, headers = {}) => {
      const response = await fetch(base + route, {
        method,
        headers: {
          Cookie: cookie,
          'X-CSRF-Token': csrf,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(4000),
      })
      const json = await response.json()
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
      csrf = json.data?.csrf_token ?? csrf
      assert.equal(json.code, response.status)
      assert.equal(json.success, response.ok)
      assert.equal(Array.isArray(json.errors), false)
      return json
    }
  }

  async function login(username, company_code = '') {
    const request = client()
    assert.equal((await request('session')).code, 200)
    const result = await request('login', 'POST', { username, company_code, password: 'Demo@123' })
    assert.equal(result.code, 200, result.message)
    return request
  }

  try {
    fixture('create')
    const socket = createServer()
    await new Promise((resolve, reject) => {
      socket.once('error', reject)
      socket.listen(0, '127.0.0.1', resolve)
    })
    const port = socket.address().port
    await new Promise((resolve) => socket.close(resolve))
    base = `http://127.0.0.1:${port}/index.php?route=`
    const logPath = join(dir, 'server.log')
    log = openSync(logPath, 'a')
    server = spawn(php, ['-d', `session.save_path=${dir}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env, stdio: ['ignore', log, log],
    })
    closed = new Promise((resolve) => server.once('close', resolve))
    let startupError
    server.once('error', (error) => { startupError = error })
    let ready = false
    const deadline = performance.now() + 6000
    while (!ready && performance.now() < deadline && server.exitCode === null && !startupError) {
      try { ready = (await client()('health')).success } catch { /* PHP is starting. */ }
      if (!ready) await delay(40)
    }
    assert.ok(ready, startupError?.message || readFileSync(logPath, 'utf8'))

    const hrA = await login('hr@technova.test')
    const hrB = await login('hr@codewave.test')
    const admin = await login('admin')
    const employee = await login('employee01@example.test', 'technova')
    const before = state()
    const a = {
      code: 'technova', name: 'TechNova', work_start: '08:30', work_end: '17:30',
      break_start: '12:00', break_end: '13:00', work_days: [1, 2, 3, 4, 5],
      late_grace_minutes: 5, annual_leave_days: 12,
    }
    const { code, ...input } = a
    const b = {
      ...a, code: 'codewave', name: 'CodeWave', work_start: '09:00', work_end: '18:00',
      break_start: '12:30', break_end: '13:15', work_days: [2, 3, 4, 5, 6],
    }

    await t.test('GET is session-scoped and auth, method and CSRF apply to both posts', async () => {
      assert.deepEqual((await hrA(`${settings}&id=2&company_id=2&code=codewave`)).data, a)
      assert.deepEqual((await hrB(settings)).data, b)
      for (const [route, method] of [[settings, 'GET'], [settings, 'POST'], [validate, 'POST']]) {
        const body = method === 'POST' ? input : undefined
        for (const [request, auth] of [[client(), 'unauthenticated'], [admin, 'forbidden'], [employee, 'forbidden']]) {
          const response = await request(route, method, body)
          assert.equal(response.code, 403)
          assert.equal(response.errors.auth, auth)
        }
      }
      for (const route of [settings, validate]) {
        for (const token of ['', 'a'.repeat(64)]) {
          const response = await hrA(route, 'POST', input, { 'X-CSRF-Token': token })
          assert.equal(response.code, 403)
          assert.equal(response.errors.auth, 'csrf')
        }
        assert.equal((await hrA(route, 'PUT', input)).code, 405)
        assert.equal((await hrA(route, 'DELETE')).code, 405)
      }
      assert.equal((await hrA(validate)).code, 405)
      assert.deepEqual(state(), before)
    })

    await t.test('both POST routes reject malformed bodies and all field boundaries', async () => {
      const invalid = [
        ['name', null], ['name', {}], ['name', ' \u00a0 '], ['name', 'ấ'.repeat(101)],
        ['work_start', ''], ['work_start', '24:00'], ['work_start', '8:30'],
        ['work_start', '08:30:00'], ['work_end', ''], ['work_end', '17:60'],
        ['work_end', '08:30'], ['work_end', '07:00'],
        ['break_start', null], ['break_start', '08:29'], ['break_start', false],
        ['break_end', null], ['break_end', '11:00'], ['break_end', '17:31'],
        ['late_grace_minutes', null], ['late_grace_minutes', -1], ['late_grace_minutes', 61],
        ['late_grace_minutes', 0.5], ['late_grace_minutes', '5'],
        ['work_days', []], ['work_days', '1,2,3'], ['work_days', [0, 1]], ['work_days', [8]],
        ['work_days', ['1']], ['work_days', { 0: 1 }], ['work_days', [true]],
        ['annual_leave_days', null], ['annual_leave_days', -0.5], ['annual_leave_days', 30.5],
        ['annual_leave_days', 0.25], ['annual_leave_days', '12'],
      ]
      for (const route of [validate, settings]) {
        for (const malformed of ['{', '[]', 'null']) assert.equal((await hrA(route, 'POST', malformed)).code, 400)
        assert.equal((await hrA(route, 'POST', input, { 'Content-Type': 'text/plain' })).code, 415)
        for (const [field, value] of invalid) {
          const response = await hrA(route, 'POST', { ...input, [field]: value })
          assert.equal(response.code, 422, `${route}: ${field}=${JSON.stringify(value)}`)
          assert.equal(typeof response.errors[field], 'string', JSON.stringify(response))
        }
        const overnight = await hrA(route, 'POST', { ...input, work_start: '22:00', work_end: '05:00' })
        assert.equal(overnight.message, 'Khung giờ làm việc không hợp lệ.')
      }
      assert.deepEqual(state(), before)
    })

    await t.test('validate normalizes a read-only snapshot and accepts contract boundaries', async () => {
      const extremes = {
        ...input, name: `  ${'ấ'.repeat(100)}  `, work_start: '00:00', work_end: '23:59',
        break_start: '00:00', break_end: '23:59', late_grace_minutes: 60,
        work_days: [7, 1, 3, 3, 7], annual_leave_days: 30,
      }
      const result = await hrA(validate, 'POST', { ...extremes, code: b.code, company_id: 2 })
      assert.equal(result.code, 200, result.message)
      assert.deepEqual(result.data, { ...extremes, name: 'ấ'.repeat(100), work_days: [1, 3, 7] })
      for (const annual_leave_days of [0, 0.5]) {
        const optional = await hrA(validate, 'POST', {
          ...input, break_start: '', break_end: null, late_grace_minutes: 0, annual_leave_days,
        })
        assert.equal(optional.code, 200)
        assert.equal(optional.data.break_start, null)
        assert.equal(optional.data.break_end, null)
        assert.equal(optional.data.late_grace_minutes, 0)
        assert.equal(optional.data.annual_leave_days, annual_leave_days)
      }
      const changedAfterValidate = await hrA(settings, 'POST', { ...extremes, annual_leave_days: 31 })
      assert.equal(changedAfterValidate.code, 422)
      assert.deepEqual(state(), before)
    })

    await t.test('save persists canonical settings, preserves history and quota, and accepts a no-op', async () => {
      const unchanged = await hrA(settings, 'POST', input)
      assert.equal(unchanged.code, 200, unchanged.message)
      assert.deepEqual(unchanged.data, a)
      assert.deepEqual(state(), before)

      const payload = {
        ...input, name: '  Công ty Thiên Hà  ', work_start: '07:15', work_end: '20:10',
        break_start: null, break_end: null, late_grace_minutes: 0, work_days: [7, 2, 2],
        annual_leave_days: 14.5, id: 2, company_id: 2, code: b.code, created: '2020-01-01',
      }
      const saved = await hrA(`${settings}&company_id=2`, 'POST', payload)
      assert.equal(saved.code, 200, saved.message)
      const canonical = {
        ...input, code, name: 'Công ty Thiên Hà', work_start: '07:15', work_end: '20:10',
        break_start: null, break_end: null, late_grace_minutes: 0, work_days: [2, 7], annual_leave_days: 14.5,
      }
      assert.deepEqual(saved.data, canonical)
      assert.deepEqual((await hrA(settings)).data, canonical)
      assert.deepEqual((await hrB(settings)).data, b)
      const after = state()
      const { updated, ...row } = after.companies[0]
      assert.ok(updated)
      const { updated: _previousUpdate, ...priorRow } = before.companies[0]
      assert.deepEqual(row, {
        ...priorRow, name: canonical.name, work_start: '07:15:00', work_end: '20:10:00', break_start: null,
        break_end: null, late_grace_minutes: 0, work_days: '2,7', annual_leave_days: '14.5',
      })
      assert.deepEqual(after.companies[1], before.companies[1])
      assert.equal(after.attendance, before.attendance)
      assert.deepEqual(after.quota, before.quota)
      const overview = await employee('employee-attendance-overview')
      assert.equal(overview.code, 200, overview.message)
      assert.deepEqual(overview.data.schedule, {
        work_start: '07:15:00', work_end: '20:10:00', break_start: null, break_end: null,
        late_grace_minutes: 0, work_days: [2, 7],
      })
      const noOp = await hrA(settings, 'POST', payload)
      assert.equal(noOp.code, 200, noOp.message)
      assert.deepEqual(noOp.data, canonical)
      assert.deepEqual(state(), after)
    })

    await t.test('normalized no-op saves preserve all state across timestamp boundaries without UPDATE', async () => {
      fixture('age-updated')
      const prior = state()
      assert.equal(prior.companies[0].updated, '2000-01-01 00:00:00')
      const current = (await hrA(settings)).data
      const { code: _code, ...editable } = current
      const payload = {
        ...editable, name: `  ${editable.name}  `, work_days: [7, 2, 7], break_start: '', break_end: '',
      }
      const response = await hrA(settings, 'POST', payload)
      assert.equal(response.code, 200, response.message)
      assert.deepEqual(response.data, current)
      assert.deepEqual(state(), prior)

      // A true no-op must not reach even a BEFORE UPDATE trigger.
      fixture('fail-save')
      try {
        const noOp = await hrA(settings, 'POST', editable)
        assert.equal(noOp.code, 200, noOp.message)
        assert.deepEqual(noOp.data, current)
        assert.deepEqual(state(), prior)
      } finally {
        fixture('restore-save')
      }
    })

    await t.test('every changed setting writes while preserving the other tenant, history and quotas', async () => {
      const current = (await hrA(settings)).data
      const { code: _code, ...editable } = current
      for (const changes of [
        { name: 'Tên công ty mới' }, { work_start: '07:20' }, { work_end: '20:15' },
        { break_start: '12:00', break_end: '13:00' }, { late_grace_minutes: 5 },
        { work_days: [1, 2, 7] }, { annual_leave_days: 15 },
      ]) {
        fixture('age-updated')
        const prior = state()
        const response = await hrA(settings, 'POST', { ...editable, ...changes })
        assert.equal(response.code, 200, response.message)
        assert.deepEqual(response.data, { ...current, ...changes })
        assert.deepEqual((await hrA(settings)).data, response.data)
        const after = state()
        assert.notEqual(after.companies[0].updated, prior.companies[0].updated)
        const persisted = Object.fromEntries(Object.entries(changes).map(([field, value]) => [field,
          ['work_start', 'work_end', 'break_start', 'break_end'].includes(field) ? `${value}:00`
            : field === 'work_days' ? value.join(',')
              : field === 'annual_leave_days' ? value.toFixed(1) : value,
        ]))
        assert.deepEqual(after, {
          ...prior,
          companies: [{ ...prior.companies[0], ...persisted, updated: after.companies[0].updated }, prior.companies[1]],
        })
        assert.equal((await hrA(settings, 'POST', editable)).code, 200)
      }
    })

    await t.test('persisted seconds that differ from minute-precision input require a real update', async () => {
      const current = (await hrA(settings)).data
      const { code: _code, ...editable } = current
      fixture('work-start-seconds')
      const prior = state()
      const response = await hrA(settings, 'POST', editable)
      assert.equal(response.code, 200, response.message)
      assert.deepEqual(response.data, current)
      const after = state()
      assert.notEqual(after.companies[0].updated, prior.companies[0].updated)
      assert.deepEqual(after, {
        ...prior,
        companies: [{ ...prior.companies[0], work_start: '07:15:00', updated: after.companies[0].updated }, prior.companies[1]],
      })
    })

    await t.test('the no-op decision reads the current row after a concurrent writer commits', async () => {
      const current = (await hrA(settings)).data
      const { code: _code, ...editable } = current
      fixture('age-updated')
      const prior = state()
      const holder = spawn(php, ['tests/company-settings-fixture.php', 'hold-name'], {
        env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 9000,
      })
      holder.stdin.on('error', () => {})
      const stopped = once(holder, 'close', { signal: AbortSignal.timeout(10000) })
      stopped.catch(() => {})
      let pending
      try {
        const [ready] = await once(holder.stdout, 'data', { signal: AbortSignal.timeout(4000) })
        const { owner } = JSON.parse(ready.toString())
        pending = hrA(settings, 'POST', editable)
        pending.catch(() => {})
        let waiting = false
        const deadline = performance.now() + 2500
        while (!waiting && performance.now() < deadline) {
          waiting = JSON.parse(fixture('waiting-for-save', String(owner)))
          if (!waiting) await delay(25)
        }
        assert.ok(waiting, 'the save waits on the owned company row lock')
        holder.stdin.end('commit\n')
        const response = await pending
        assert.equal(response.code, 200, response.message)
        assert.deepEqual(response.data, current)
        assert.equal((await stopped)[0], 0)
        const after = state()
        assert.notEqual(after.companies[0].updated, prior.companies[0].updated)
        assert.deepEqual(after, {
          ...prior,
          companies: [{ ...prior.companies[0], updated: after.companies[0].updated }, prior.companies[1]],
        })
      } finally {
        if (!holder.stdin.writableEnded) holder.stdin.end()
        if (holder.exitCode === null && holder.signalCode === null) holder.kill()
        await Promise.allSettled([stopped, pending])
      }
    })

    await t.test('new punches calculate minutes with the saved schedule', () => {
      assert.deepEqual(JSON.parse(fixture('new-punch')), {
        late_minutes: 20, early_minutes: 50, work_minutes: 705,
      })
    })

    await t.test('a database write failure rolls back and returns safe JSON', async () => {
      const prior = state()
      fixture('fail-save')
      try {
        const response = await hrA(settings, 'POST', { ...input, name: 'Không được lưu' })
        assert.equal(response.code, 503)
        assert.equal(response.data, null)
        assert.doesNotMatch(JSON.stringify(response), /controlled failure|SQLSTATE|PDO|company settings controlled/i)
        assert.deepEqual(state(), prior)
      } finally {
        fixture('restore-save')
      }
      assert.equal((await hrA(settings)).code, 200)
    })

    await t.test('an already authenticated HR is denied after their account is locked', async () => {
      const sessions = [hrB, await login('hr@codewave.test'), await login('hr@codewave.test')]
      fixture('lock')
      for (const [index, [route, method]] of [[settings, 'GET'], [validate, 'POST'], [settings, 'POST']].entries()) {
        const response = await sessions[index](route, method, method === 'POST' ? input : undefined)
        assert.equal(response.code, 403)
        assert.equal(response.errors.auth, 'invalid_session')
      }
      assert.deepEqual((await hrA(settings)).data.work_days, [2, 7])
    })
  } finally {
    if (server) {
      server.kill()
      await closed
    }
    if (log !== undefined) closeSync(log)
    try { fixture('drop') } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
    }
  }
})
