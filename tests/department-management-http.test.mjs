import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'

test('department management on a private localhost database', { timeout: 45000 }, async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_HOST: '127.0.0.1', DB_NAME: `hrm_login_test_${randomBytes(6).toString('hex')}` }
  const local = resolve('.local')
  mkdirSync(local, { recursive: true })
  const directory = mkdtempSync(join(local, 'department-management-'))
  const fixturePath = 'tests/department-management-fixture.php'
  const run = (path, ...args) => JSON.parse(execFileSync(php, [path, ...args], {
    env, encoding: 'utf8', timeout: 7000, windowsHide: true,
  }))
  const fixture = (...args) => run(fixturePath, ...args)
  const reservation = createServer()
  let server, stopped
  try {
    run('tests/login-fixture.php', 'create')
    const { ids, foreign } = fixture('seed')
    reservation.listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    reservation.close()
    await once(reservation, 'close')
    const base = `http://127.0.0.1:${port}/index.php?route=`
    server = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env, stdio: 'ignore', windowsHide: true,
    })
    stopped = once(server, 'close', { signal: AbortSignal.timeout(45000) })
    stopped.catch(() => {})
    const client = () => {
      let cookie, csrf
      return async (route, { method = 'GET', body, token = csrf } = {}) => {
        const headers = {}
        if (cookie) headers.Cookie = cookie
        if (token) headers['X-CSRF-Token'] = token
        if (body !== undefined) headers['Content-Type'] = 'application/json'
        const response = await fetch(base + route, {
          method, headers, body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(6500),
        })
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        const payload = await response.json()
        csrf = payload.data?.csrf_token ?? csrf
        return { status: response.status, headers: response.headers, ...payload }
      }
    }
    await eventually(async () => {
      try { return (await client()('health')).status === 200 } catch { return false }
    }, 'PHP and the private database are ready')
    const login = async (username, company_code = '') => {
      const call = client()
      await call('session')
      assert.equal((await call('login', {
        method: 'POST', body: { username, company_code, password: 'Demo@123' },
      })).status, 200, 'fixture login succeeds')
      return call
    }
    const hr = await login('hr@technova.test')
    const other = await login('hr@codewave.test')
    const admin = await login('admin')
    const employee = await login('employee02@example.test', 'technova')
    const department = (id) => `department&id=${id}`
    const input = { code: 'T353', name: 'Phòng lưu hồ sơ', description: 'Mô tả mới', manager_id: 2 }

    await t.test('search uses a matched total, stable order, literal wildcard and tenant scope', async () => {
      const list = async (q, page = 1, size = 10, account = hr) => {
        const response = await account(`departments&q=${encodeURIComponent(q)}&page=${page}&per_page=${size}&company_id=2`)
        assert.equal(response.status, 200)
        return response.data
      }
      const all = Object.values(ids).reverse()
      for (const size of [10, 20]) {
        for (const page of [1, 2, 3, 4]) {
          const { items, pagination } = await list('t35', page, size)
          assert.deepEqual(items.map((row) => row.id), all.slice((page - 1) * size, page * size))
          assert.deepEqual(pagination, { page, per_page: size, total: 23, total_pages: Math.ceil(23 / size) })
        }
      }
      assert.deepEqual((await list('  Hành chính  ')).items.map(({ id }) => id), [ids[3]])
      for (const q of ['%', '_', '!', '%_!']) {
        assert.deepEqual((await list(q)).items.map(({ id }) => id), [ids[3]])
      }
      assert.equal((await list('Hồ Chí Minh')).pagination.total, 20)
      assert.equal((await list('Phòng đang làm')).items[0].employee_count, 1)
      const resigned = (await list('Phòng đã nghỉ')).items[0]
      assert.equal(resigned.employee_count, 0)
      assert.ok(resigned.manager_name)
      assert.equal((await list('T353', 1, 10, other)).items[0].id, foreign)
      assert.equal((await list('không khớp')).pagination.total, 0)
      for (const query of ['q[]=x', 'q=%FF', 'q=' + 'q'.repeat(101), 'page[]=1', 'page=1000001', 'per_page=15']) {
        assert.equal((await hr('departments&' + query)).status, 422, query)
      }
    })

    await t.test('methods, role, CSRF, ID validation and indistinguishable cross-tenant responses', async () => {
      const route = department(ids[3])
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const options = { method, ...(method === 'PUT' ? { body: input } : {}) }
        for (const [account, reason] of [[client(), 'unauthenticated'], [admin, 'forbidden'], [employee, 'forbidden']]) {
          const response = await account(route, options)
          assert.equal(response.status, 403)
          assert.equal(response.errors.auth, reason)
        }
        const missing = await hr(department(1234567), options)
        const foreignResult = await hr(department(foreign) + '&company_id=2', options)
        assert.equal(missing.status, 404)
        assert.deepEqual(foreignResult.errors, missing.errors)
        assert.equal(foreignResult.message, missing.message)
        assert.equal(foreignResult.status, missing.status)
        if (method !== 'GET') {
          const denied = await hr(route, { ...options, token: '' })
          assert.equal(denied.status, 403)
          assert.equal(denied.errors.auth, 'csrf')
        }
      }
      const method = await hr(route, { method: 'POST', body: input })
      assert.equal(method.status, 405)
      assert.equal(method.headers.get('allow'), 'GET, PUT, DELETE')
      for (const bad of ['', '&id[]=1', '&id=0', '&id=-2', '&id=1.5', '&id=999999999999999999999']) {
        const result = await hr('department' + bad)
        assert.equal(result.status, 422)
        assert.ok(result.errors.id)
      }
    })

    await t.test('detail, create regression and edit field errors preserve persisted data', async () => {
      const route = department(ids[3])
      const detail = await hr(route)
      assert.equal(detail.status, 200)
      assert.deepEqual(detail.data, {
        id: ids[3], code: 'T353', name: 'Hành chính %_! Hà Nội', description: 'Mô tả ban đầu',
        manager_id: null, manager_name: null,
      })
      const update = (body) => hr(route, { method: 'PUT', body })
      for (const [patch, field, message] of [
        [{ code: 'T354' }, 'code', 'Mã phòng ban đã tồn tại.'],
        [{ code: 'lowercase' }, 'code', 'Mã chỉ gồm chữ in hoa và số.'],
        [{ name: 'ắ'.repeat(101) }, 'name', 'Không nhập quá 100 ký tự.'],
        [{ description: 'ắ'.repeat(501) }, 'description', 'Không nhập quá 500 ký tự.'],
        [{ manager_id: 19 }, 'manager_id', 'Trưởng phòng không hợp lệ.'],
        [{ manager_id: 21 }, 'manager_id', 'Trưởng phòng không hợp lệ.'],
        [{ manager_id: '2' }, 'manager_id', 'Trưởng phòng không hợp lệ.'],
        [{ company_id: 2 }, 'company_id', 'Trường này không được hỗ trợ.'],
      ]) {
        const response = await update({ ...input, ...patch })
        assert.equal(response.status, 422, field)
        assert.equal(response.errors[field], message)
      }
      assert.deepEqual((await hr(route)).data, detail.data)
      assert.equal((await hr('departments', { method: 'POST', body: input })).status, 422)
      const created = await hr('departments', { method: 'POST', body: { ...input, code: 'NEW35' } })
      assert.equal(created.status, 201)
      assert.equal((await hr(department(created.data.id))).data.manager_id, 2)
      assert.equal((await update(input)).status, 200, 'unchanged code may stay in both tenants')
      assert.equal((await update(input)).status, 200, 'a no-op update is a success')
      assert.deepEqual(fixture('department', ids[3]), { id: ids[3], company_id: 1, ...input })
      assert.equal(fixture('department', foreign).manager_id, 21)
      const former = await hr(department(ids[1]))
      assert.equal(former.data.manager_id, 19)
      assert.ok(former.data.manager_name)
      const options = await hr('department-manager-options')
      assert.ok(options.data.items.some(({ id }) => id === 2))
      assert.ok(!options.data.items.some(({ id }) => id === 19 || id === 21))
      const cleared = await hr(department(ids[1]), {
        method: 'PUT', body: { code: former.data.code, name: former.data.name, manager_id: null },
      })
      assert.equal(cleared.status, 200)
      assert.equal((await hr(department(ids[1]))).data.manager_id, null)
      assert.equal((await update({ ...input, code: 'CHANGE35' })).status, 200)
      assert.equal(fixture('department', ids[3]).code, 'CHANGE35')
    })

    await t.test('delete preserves active and resigned references and repeat delete is a 404', async () => {
      const remove = (id) => hr(department(id), { method: 'DELETE' })
      for (const [id, employeeId] of [[ids[1], 19], [ids[2], 1]]) {
        const prior = fixture('employee', employeeId)
        const response = await remove(id)
        assert.equal(response.status, 409)
        assert.equal(response.message, 'Phòng ban còn nhân viên, không thể xóa.')
        assert.deepEqual(fixture('employee', employeeId), prior)
        assert.equal((await hr(department(id))).status, 200)
      }
      assert.equal((await remove(ids[4])).status, 200)
      assert.equal(fixture('department', ids[4]), null)
      assert.equal((await remove(ids[4])).status, 404)
    })

    await t.test('a concurrent employee move wins the FK lock and prevents deletion', async () => {
      const target = ids[5]
      await race('move', target, 'DELETE FROM departments', () => hr(department(target), { method: 'DELETE' }), 409)
      assert.equal(fixture('employee', 2).department_id, target)
      assert.ok(fixture('department', target))
    })

    await t.test('manager eligibility is rechecked after a concurrent resignation', async () => {
      const target = ids[6]
      await race('resign', 1, 'SELECT id FROM employees', () => hr(department(target), {
        method: 'PUT', body: { code: 'T356', name: 'Quản lý thử', manager_id: 1 },
      }), 422, 'manager_id')
      assert.equal(fixture('employee', 1).status, 2)
      assert.equal(fixture('department', target).manager_id, null)
    })

    await t.test('the per-tenant unique constraint arbitrates a competing department update', async () => {
      const target = ids[7]
      const before = fixture('department', target)
      await race('duplicate', ids[8], 'UPDATE departments SET code', () => hr(department(target), {
        method: 'PUT', body: { code: 'TAKEN35', name: 'Phòng thử cạnh tranh' },
      }), 422, 'code')
      assert.deepEqual(fixture('department', target), before)
      assert.equal(fixture('department', ids[8]).code, 'TAKEN35')
    })

    await t.test('locked HR loses access while the other tenant stays active', async () => {
      fixture('lock-hr')
      const denied = await hr(department(ids[3]), { method: 'DELETE' })
      assert.equal(denied.status, 403)
      assert.equal(denied.errors.auth, 'invalid_session')
      assert.ok(fixture('department', ids[3]))
      assert.equal((await other(department(foreign))).status, 200)
    })

    async function race(mutation, value, prefix, send, status, field) {
      const holder = spawn(php, [fixturePath, 'hold', mutation, String(value)], {
        env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, timeout: 9000,
      })
      holder.stdin.on('error', () => {})
      const closed = once(holder, 'close', { signal: AbortSignal.timeout(10000) })
      closed.catch(() => {})
      let pending
      try {
        const [buffer] = await once(holder.stdout, 'data', { signal: AbortSignal.timeout(4000) })
        assert.equal(buffer.toString().trim(), 'ready')
        pending = send()
        pending.catch(() => {})
        await eventually(() => fixture('waiting', prefix), 'concurrent request reached its SQL lock')
        holder.stdin.end('commit\n')
        const response = await pending
        assert.equal(response.status, status)
        if (field) assert.ok(response.errors[field])
        assert.equal((await closed)[0], 0)
      } finally {
        holder.stdin.end()
        if (holder.exitCode === null && holder.signalCode === null) holder.kill()
        await Promise.allSettled([closed, pending])
      }
    }
  } finally {
    if (server) {
      server.kill()
      await stopped
    }
    try {
      fixture('drop')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
})

async function eventually(check, message) {
  const deadline = performance.now() + 3500
  while (performance.now() < deadline) {
    if (await check()) return
    await delay(25)
  }
  assert.fail(message)
}
