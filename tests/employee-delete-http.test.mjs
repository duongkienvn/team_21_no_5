import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

const historyMessage =
  'Nhân viên đã có dữ liệu chấm công / nghỉ phép, không thể xóa. Hãy chuyển trạng thái Đã nghỉ việc.'

test('conditional employee deletion over HTTP with isolated localhost fixtures', { timeout: 55000 }, async (t) => {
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
  const directory = mkdtempSync(join(tmpdir(), 'hrm-45-'))
  const children = []
  const run = (script, mode) =>
    execFileSync(php, [`tests/${script}.php`, mode], { env, timeout: 8000, windowsHide: true })
  const snapshot = () => JSON.parse(run('employee-delete-fixture', 'snapshot'))
  const start = (args, stdio) => {
    const child = spawn(php, args, { env, stdio, windowsHide: true })
    const closed = once(child, 'close')
    closed.catch(() => {})
    children.push({ child, closed })
    return { child, closed }
  }
  let creating = false
  const web = join(directory, 'api', 'web')
  const avatars = join(web, 'avatar')
  const employeeAvatars = join(avatars, 'employee')
  try {
    cpSync('final-api/app', join(directory, 'api', 'app'), { recursive: true })
    mkdirSync(employeeAvatars, { recursive: true })
    cpSync('final-api/web/index.php', join(web, 'index.php'))
    mkdirSync(join(employeeAvatars, 'directory45.png'))
    for (const filename of ['unique45.png', 'shared45.png', 'rollback45.png', 'blocked45.png']) {
      writeFileSync(join(employeeAvatars, filename), 'employee fixture')
    }
    for (const filename of ['unique45.png', 'outside45.png']) {
      writeFileSync(join(avatars, filename), 'outside employee scope')
    }
    creating = true
    run('login-fixture', 'create')
    run('employee-delete-fixture', 'seed')

    async function serve() {
      const reservation = createServer().listen(0, '127.0.0.1')
      await once(reservation, 'listening')
      const port = reservation.address().port
      await new Promise((resolve) => reservation.close(resolve))
      start(['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', web], 'ignore')
      const base = `http://127.0.0.1:${port}/index.php?route=`
      const deadline = performance.now() + 6000
      while (performance.now() < deadline) {
        try {
          if ((await fetch(base + 'health', { signal: AbortSignal.timeout(500) })).ok) return base
        } catch { /* Wait for PHP startup. */ }
        await delay(30)
      }
      throw new Error('Isolated PHP server failed its health probe')
    }

    const [base, secondBase] = await Promise.all([serve(), serve()])
    function client(origin = base) {
      let cookie, csrf
      return async (route, { method = 'GET', body, sendCsrf = true } = {}) => {
        const response = await fetch(origin + route, {
          method,
          headers: {
            ...(cookie && { Cookie: cookie }),
            ...(csrf && sendCsrf && { 'X-CSRF-Token': csrf }),
            ...(body !== undefined && { 'Content-Type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(8500),
        })
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        const payload = await response.json()
        assert.equal(payload.code, response.status)
        assert.equal(payload.success, response.ok)
        csrf = payload.data?.csrf_token ?? csrf
        return { ...payload, allow: response.headers.get('allow') }
      }
    }
    async function login(username, company_code = '', origin) {
      const call = client(origin)
      assert.equal((await call('session')).code, 200)
      assert.equal((await call('login', {
        method: 'POST', body: { username, company_code, password: 'Demo@123' },
      })).code, 200)
      return call
    }
    const hr = await login('hr@technova.test')
    const secondHr = await login('hr@technova.test', '', secondBase)
    const otherHr = await login('hr@codewave.test')
    const admin = await login('admin')
    const employee = await login('no8-51@example.test', 'technova')
    const remove = (id, account = hr, options = {}) =>
      account(`employee&id=${id}`, { method: 'DELETE', ...options })

    await t.test('method, CSRF, live role, tenant and scalar query ID', async () => {
      const before = snapshot()
      assert.equal((await hr('employee&id=51')).allow, 'DELETE')
      for (const [account, auth] of [[client(), 'unauthenticated'], [admin, 'forbidden'], [employee, 'forbidden']]) {
        const rejected = await remove(51, account)
        assert.equal(rejected.code, 403)
        assert.equal(rejected.errors.auth, auth)
      }
      assert.equal((await remove(51, hr, { sendCsrf: false })).errors.auth, 'csrf')
      for (const route of ['employee', 'employee&id[]=51', 'employee&id=0', 'employee&id=-1',
        'employee&id=1.5', 'employee&id=2147483648']) {
        const invalid = await hr(route, { method: 'DELETE', body: { id: 51, company_id: 1 } })
        assert.equal(invalid.code, 422, route)
        assert.ok(invalid.errors.id)
      }
      const missing = await remove(9999)
      assert.equal(missing.code, 404)
      assert.deepEqual(await remove('51&company_id=1', otherHr, { body: { company_id: 1 } }), missing)
      assert.deepEqual(snapshot(), before)
      run('login-fixture', 'hr-locked')
      assert.equal((await remove(51, secondHr)).errors.auth, 'invalid_session')
      assert.equal((await remove(51, otherHr)).code, 404)
      run('employee-delete-fixture', 'unlock-hr')
    })

    await t.test('all history statuses block and preserve every affected table and avatar', async () => {
      const before = snapshot()
      for (const id of [53, 54, 55, 56, 57]) {
        const response = await remove(id)
        assert.equal(response.code, 409)
        assert.equal(response.message, historyMessage)
        assert.deepEqual(response.errors, { reason: 'has_history' })
      }
      assert.deepEqual(snapshot(), before)
      assert.ok(existsSync(join(employeeAvatars, 'blocked45.png')))
    })

    await t.test('manager references, skill cascade, employee session and safe avatar cleanup', async () => {
      const before = snapshot()
      const removed = await remove(51, hr, { body: { id: 53, company_id: 2, status: 2 } })
      assert.equal(removed.code, 200)
      assert.deepEqual(removed.data, { id: 51, deleted: true, avatar_cleanup: 'removed' })
      const after = snapshot()
      assert.deepEqual(after.employees, before.employees.filter(({ id }) => id !== 51))
      assert.deepEqual(after.employee_skills, before.employee_skills.filter(({ employee_id }) => employee_id !== 51))
      assert.deepEqual(after.departments.map(({ id, manager_id }) => [id, manager_id]),
        before.departments.map(({ id, manager_id }) => [id, [1, 2].includes(id) ? null : manager_id]))
      assert.deepEqual(after.attendances, before.attendances)
      assert.deepEqual(after.leave_requests, before.leave_requests)
      assert.ok(!existsSync(join(employeeAvatars, 'unique45.png')))
      assert.ok(existsSync(join(avatars, 'unique45.png')))
      assert.equal((await remove(51)).code, 404)
      assert.equal((await employee('employee-attendance')).errors.auth, 'invalid_session')
      const freshEmployee = client()
      await freshEmployee('session')
      assert.equal((await freshEmployee('login', { method: 'POST', body: {
        username: 'no8-51@example.test', company_code: 'technova', password: 'Demo@123',
      } })).code, 401)

      assert.equal(after.employees.find(({ id }) => id === 52).status, 2)
      assert.equal((await remove(52)).data.avatar_cleanup, 'none')
      assert.equal((await remove(59)).data.avatar_cleanup, 'retained')
      assert.ok(existsSync(join(employeeAvatars, 'shared45.png')))
      assert.equal((await remove(60)).data.avatar_cleanup, 'removed')
      assert.equal((await remove(61)).data.avatar_cleanup, 'pending')
      assert.ok(existsSync(join(avatars, 'outside45.png')))
      assert.equal((await remove(62)).data.avatar_cleanup, 'missing')
      assert.equal((await remove(63)).data.avatar_cleanup, 'pending')
      assert.ok(existsSync(join(employeeAvatars, 'directory45.png')))
      assert.ok(!snapshot().employees.some(({ id }) => id === 63))
    })

    await t.test('a failed DELETE rolls back manager changes and retains skills and files', async () => {
      const before = snapshot()
      const failure = await remove(58)
      assert.equal(failure.code, 500)
      assert.ok(!failure.message.includes('fixture rollback'))
      assert.deepEqual(snapshot(), before)
      assert.ok(existsSync(join(employeeAvatars, 'rollback45.png')))
      const conflict = await remove(70)
      assert.equal(conflict.code, 409)
      assert.deepEqual(snapshot(), before)
    })

    await t.test('concurrent history and manager writes serialize, and only one HR deletes', async () => {
      const another = await login('hr@technova.test', '', secondBase)
      for (const [mode, id, status] of [
        ['attendance', 64, 409], ['leave', 65, 409], ['manager', 66, 200], ['hold', 68, 409],
      ]) {
        const { child, closed } = start(['tests/employee-delete-fixture.php', mode], ['pipe', 'pipe', 'inherit'])
        const [ready] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
        assert.equal(ready.toString().trim(), 'ready')
        let settled = false
        const pending = remove(id, another).finally(() => { settled = true })
        pending.catch(() => {})
        if (mode === 'hold') {
          assert.equal((await pending).code, status)
        } else {
          await delay(125)
          assert.equal(settled, false)
        }
        child.stdin.end('commit\n')
        assert.equal((await closed)[0], 0)
        const response = await pending
        assert.equal(response.code, status)
        if (mode === 'attendance' || mode === 'leave') assert.equal(response.message, historyMessage)
      }
      const state = snapshot()
      assert.ok(state.attendances.some(({ employee_id }) => employee_id === 64))
      assert.ok(state.leave_requests.some(({ employee_id, status }) => employee_id === 65 && status === 4))
      assert.equal(state.departments.find(({ id }) => id === 1).manager_id, null)
      assert.ok(state.employees.some(({ id }) => id === 68))
      const codes = (await Promise.all([remove(67), remove(67, another)])).map(({ code }) => code).sort()
      assert.deepEqual(codes, [200, 404])
      const { child, closed } = start(
        ['tests/employee-delete-fixture.php', 'hold-assignment'], ['pipe', 'pipe', 'inherit'],
      )
      const [ready] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
      assert.equal(ready.toString().trim(), 'ready')
      const deletion = remove(69, another)
      const assignment = hr('department&id=1', {
        method: 'PUT', body: { code: 'NO8', name: 'No8 manager test', manager_id: 69 },
      })
      const outcomes = Promise.all([deletion, assignment])
      outcomes.catch(() => {})
      await delay(125)
      child.stdin.end('commit\n')
      assert.equal((await closed)[0], 0)
      const [deleted, assigned] = await outcomes
      assert.equal(deleted.code, 200)
      assert.ok([200, 422].includes(assigned.code))
      if (assigned.code === 422) assert.ok(assigned.errors.manager_id)
      assert.equal(snapshot().departments.find(({ id }) => id === 1).manager_id, null)
      const staleAssignment = await hr('department&id=1', {
        method: 'PUT', body: { code: 'NO8', name: 'No8 manager test', manager_id: 66 },
      })
      assert.equal(staleAssignment.code, 422)
      assert.ok(staleAssignment.errors.manager_id)
    })
  } finally {
    try {
      for (const { child } of children) {
        child.stdin?.destroy()
        if (child.exitCode === null && child.signalCode === null) child.kill()
      }
      await Promise.allSettled(children.map(({ closed }) => closed))
      if (creating) run('employee-delete-fixture', 'drop')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
})
