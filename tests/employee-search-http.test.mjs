import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

test('employee directory on an isolated localhost database', { timeout: 45000 }, async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = {
    ...process.env,
    DB_HOST: '127.0.0.1',
    DB_PORT: process.env.DB_PORT ?? '3306',
    DB_USER: process.env.DB_USER ?? 'root',
    DB_PASSWORD: process.env.DB_PASSWORD ?? '',
    DB_NAME: 'hrm_login_test_' + randomBytes(6).toString('hex'),
    SESSION_SECURE: '0',
  }
  delete env.PHP_CLI_SERVER_WORKERS
  const directory = mkdtempSync(join(tmpdir(), 'hrm-44-'))
  const run = (script, mode) =>
    execFileSync(php, [`tests/${script}.php`, mode], { env, timeout: 8000, windowsHide: true })
  const reservation = createServer()
  let server, stopped, creating = false
  try {
    creating = true
    run('login-fixture', 'create')
    run('employee-search-fixture', 'seed')

    reservation.listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    await new Promise((resolve) => reservation.close(resolve))
    const base = `http://127.0.0.1:${port}/index.php?route=`
    server = spawn(
      php,
      ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'],
      { env, stdio: 'ignore', windowsHide: true },
    )
    stopped = once(server, 'close', { signal: AbortSignal.timeout(45000) })
    stopped.catch(() => {})

    function client() {
      let cookie, csrf
      return async (route, body, method = body === undefined ? 'GET' : 'POST') => {
        const response = await fetch(base + route, {
          method,
          headers: {
            ...(cookie && { Cookie: cookie }),
            ...(csrf && { 'X-CSRF-Token': csrf }),
            ...(body !== undefined && { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(3000),
        })
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        const payload = await response.json()
        assert.equal(payload.code, response.status)
        assert.equal(payload.success, response.ok)
        csrf = payload.data?.csrf_token ?? csrf
        return { ...payload, allow: response.headers.get('allow') }
      }
    }

    let ready = false
    const deadline = performance.now() + 6000
    while (!ready && performance.now() < deadline) {
      try { ready = (await client()('health')).code === 200 } catch { await delay(30) }
    }
    assert.ok(ready, 'isolated PHP and database are ready')

    async function login(username, company_code = '') {
      const call = client()
      assert.equal((await call('session')).code, 200)
      assert.equal((await call('login', { username, company_code, password: 'Demo@123' })).code, 200)
      return call
    }
    const hr = await login('hr@technova.test')
    const other = await login('hr@codewave.test')
    const admin = await login('admin')
    const employee = await login('employee02@example.test', 'technova')
    const list = async (params = {}, account = hr) => {
      const response = await account('employees&' + new URLSearchParams(params))
      assert.equal(response.code, 200, JSON.stringify(response.errors))
      return response.data
    }
    const ids = ({ items }) => items.map(({ id }) => id)

    await t.test('default active, empty means all, stable pagination and public projection', async () => {
      const active = [44, 42, 41, 20, ...Array.from({ length: 18 }, (_, index) => 18 - index)]
      for (const per_page of [10, 20]) {
        for (const page of [1, 2, 3, 4]) {
          const result = await list({ page, per_page })
          assert.deepEqual(ids(result), active.slice((page - 1) * per_page, page * per_page))
          assert.deepEqual(result.pagination, {
            page, per_page, total: 22, total_pages: Math.ceil(22 / per_page),
          })
          assert.ok(result.items.every(({ status }) => status === 1))
        }
      }
      const unfiltered = await list()
      assert.equal(unfiltered.pagination.per_page, 10)
      assert.deepEqual(ids(unfiltered), active.slice(0, 10))
      const all = await list({ status: '' })
      assert.equal(all.pagination.total, 24)
      assert.deepEqual(all, await list({ status: '1,2,1' }))
      assert.deepEqual(ids(await list({ status: '2' })), [43, 19])
      assert.deepEqual(Object.keys(unfiltered.items[0]).sort(), [
        'code', 'contract_type', 'department_name', 'id', 'job_title', 'join_date', 'level',
        'name', 'skills', 'status',
      ])
      assert.deepEqual(unfiltered.items[0].skills, [])
      assert.deepEqual(unfiltered.items[2].skills, ['Kỹ năng thử 44', 'PHP'])
    })

    await t.test('literal Unicode lookup, exact fields and any-of filters combine by AND', async () => {
      for (const q of [' test44a ', 'TRẦN ÁNH %_! HÀ NỘI', 'alias44@', '0912345678', '%', '_', '!', '%_!']) {
        assert.deepEqual(ids(await list({ q })), [41], q)
      }
      assert.deepEqual(ids(await list({ q: 'test44', department: 2, status: '' })), [44, 43])
      assert.deepEqual(ids(await list({ q: 'test44', job_title: 2, status: '' })), [43])
      assert.deepEqual(ids(await list({ q: 'test44', skill: 'FIX44', status: '' })), [43, 41])
      const combined = await list({
        q: 'Trần Ánh', department: 1, job_title: 1, skill: 'FIX44,PHP,PHP', status: '1,2',
      })
      assert.deepEqual(ids(combined), [42, 41])
      assert.equal(combined.pagination.total, 2)
      assert.deepEqual(await list({ q: 'không khớp' }), {
        items: [], pagination: { page: 1, per_page: 10, total: 0, total_pages: 1 },
      })
    })

    await t.test('the session scopes rows and options and hides foreign department existence', async () => {
      assert.deepEqual(ids(await list({ q: 'alias44@', company_id: 2 })), [41])
      assert.deepEqual(ids(await list({ q: 'alias44@', company_id: 1 }, other)), [45])
      const a = await hr('employee-filter-options&company_id=2')
      const b = await other('employee-filter-options&company_id=1')
      assert.equal(a.code, 200)
      assert.equal(b.code, 200)
      assert.deepEqual(a.data.departments.map(({ value }) => value).sort(), [1, 2, 3, 4])
      assert.deepEqual(b.data.departments.map(({ value }) => value).sort(), [5, 6, 7, 8])
      assert.ok(a.data.departments.every(({ label }) => typeof label === 'string'))
      assert.deepEqual(a.data.skills, b.data.skills)
      assert.deepEqual(a.data.skills[0], { value: 'FIX44', label: 'Kỹ năng thử 44' })
      assert.deepEqual(a.data.job_titles[0], { value: 1, label: 'Developer' })
      assert.deepEqual(a.data.statuses, [
        { value: 1, label: 'Đang làm' },
        { value: 2, label: 'Đã nghỉ việc' },
      ])
      const foreign = await hr('employees&department=5&company_id=2')
      const unknown = await hr('employees&department=12345')
      assert.equal(unknown.code, 422)
      assert.deepEqual(foreign, unknown)
      assert.ok(foreign.errors.department)
    })

    await t.test('malformed filters and roles are rejected on the real routes', async () => {
      for (const [query, field] of [
        ['q[]=x', 'q'], ['q=%FF', 'q'], ['q=%00', 'q'], ['q=' + 'á'.repeat(101), 'q'],
        ['page[]=1', 'page'], ['page=0', 'page'], ['page=1000001', 'pagination'],
        ['per_page=12', 'per_page'], ['per_page[]=10', 'per_page'],
        ['department[]=1', 'department'], ['department=-1', 'department'],
        ['department=2147483648', 'department'],
        ['job_title[]=1', 'job_title'], ['job_title=99', 'job_title'], ['job_title=1,2', 'job_title'],
        ['skill[]=PHP', 'skill'], ['skill=PHP,', 'skill'], ['skill=NO_SUCH_SKILL', 'skill'],
        ['skill=' + 'P'.repeat(21), 'skill'], ['skill=%FF', 'skill'],
        ['status[]=1', 'status'], ['status=1,', 'status'], ['status=0', 'status'],
        ['status=1,01', 'status'],
      ]) {
        const response = await hr('employees&' + query)
        assert.equal(response.code, 422, query)
        assert.equal(response.data, null, query)
        assert.deepEqual(Object.keys(response.errors), [field], query)
      }
      assert.deepEqual(await list({ department: '', job_title: '', skill: '' }), await list())
      for (const route of ['employees', 'employee-filter-options']) {
        for (const [account, reason] of [[client(), 'unauthenticated'], [admin, 'forbidden'], [employee, 'forbidden']]) {
          const response = await account(route)
          assert.equal(response.code, 403)
          assert.deepEqual(response.errors, { auth: reason })
        }
        const wrongMethod = await hr(route, undefined, 'PUT')
        assert.equal(wrongMethod.code, 405)
        assert.equal(wrongMethod.allow, route === 'employees' ? 'GET, POST' : 'GET')
      }
      const secondSession = await login('hr@technova.test')
      run('login-fixture', 'hr-locked')
      for (const [account, route] of [[hr, 'employee-filter-options'], [secondSession, 'employees']]) {
        const locked = await account(route)
        assert.equal(locked.code, 403)
        assert.equal(locked.errors.auth, 'invalid_session')
      }
      assert.equal((await other('employees')).code, 200)
    })
  } finally {
    try {
      if (reservation.listening) await new Promise((resolve) => reservation.close(resolve))
      if (server) {
        server.kill()
        await stopped
      }
    } finally {
      try {
        if (creating) run('employee-search-fixture', 'drop')
      } finally {
        rmSync(directory, { recursive: true, force: true })
      }
    }
  }
})
