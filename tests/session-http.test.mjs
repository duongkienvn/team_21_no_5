import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

test('session lifecycle, CSRF and tenant-aware authorization with real PHP/MySQL', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_NAME: `hrm_login_test_${randomBytes(6).toString('hex')}` }
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/session-http-'))
  const runFixture = (file, ...args) => JSON.parse(execFileSync(php, [`tests/${file}.php`, ...args], { env, encoding: 'utf8' }))
  const mutate = (mode, ...args) => runFixture('session-fixture', mode, ...args)
  const helper = (mode, client, method = 'GET', token = '') => mutate(mode, directory, client.id, method, token)
  runFixture('login-fixture', 'create')
  const port = await new Promise((accept) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => accept(p)) }) })
  const server = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], { env, stdio: 'ignore' })
  const url = `http://127.0.0.1:${port}/index.php?route=`
  const client = (baseUrl = url) => ({
    id: '', token: '',
    async request(route, { method = 'GET', body, rawBody, token = this.token, cookie = this.id } = {}) {
      const response = await fetch(baseUrl + route, { method, headers: { ...(cookie ? { Cookie: `hrm_session=${cookie}` } : {}), ...(token ? { 'X-CSRF-Token': token } : {}), ...(body !== undefined || rawBody !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body) })
      const set = response.headers.get('set-cookie')
      if (set) this.id = /hrm_session=([^;]*)/.exec(set)?.[1] ?? this.id
      const payload = response.status === 204 ? null : await response.json()
      if (payload?.data?.csrf_token) this.token = payload.data.csrf_token
      return { response, payload }
    },
    async login(username = 'admin', company_code = '', password = 'Demo@123') {
      await this.request('session')
      const result = await this.request('login', { method: 'POST', body: { username, company_code, password } })
      assert.equal(result.response.status, 200, 'fixture account can log in')
      return result
    },
  })
  const failure = (result, type) => { assert.equal(result.response.status, 403); assert.equal(result.payload.errors.auth, type); assert.equal(result.payload.data, null) }
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(url + 'health')).ok) break } catch { /* own server starting */ } await delay(100) }
    await t.test('anonymous session bootstrap and login CSRF', async () => {
      const a = client(), b = client()
      const bootstrap = await a.request('session')
      assert.equal(bootstrap.response.status, 200)
      assert.equal(bootstrap.payload.data.authenticated, false)
      assert.equal(bootstrap.payload.data.identity, null)
      assert.match(a.token, /^[a-f0-9]{64}$/)
      assert.equal(helper('authenticated', a).value, false)
      assert.equal(helper('role-hr', a).errors.auth, 'unauthenticated')
      assert.match(bootstrap.response.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax/i)
      await b.request('session')
      const body = { username: 'admin', password: 'Demo@123' }
      for (const token of ['', 'wrong', b.token]) failure(await a.request('login', { method: 'POST', body, token }), 'csrf')
      assert.equal((await a.request('session')).payload.data.authenticated, false)
    })
    for (const [username, company, role] of [['admin','','admin'],['hr@technova.test','','hr'],['hr@codewave.test','','hr'],['employee01@example.test','technova','employee'],['employee01@example.test','codewave','employee']]) {
      await t.test(`login, restore, fixation and logout: ${role} ${company || username}`, async () => {
        const a = client(), independent = client()
        await a.request('session'); const anonymousId = a.id, anonymousToken = a.token
        await a.login(username, company)
        assert.notEqual(a.id, anonymousId); assert.notEqual(a.token, anonymousToken)
        assert.equal(existsSync(resolve(directory, `sess_${anonymousId}`)), false)
        const restored = await a.request('session&company_id=999&employee_id=999&role=admin')
        const data = restored.payload.data
        assert.equal(data.authenticated, true); assert.equal(data.role, role)
        assert.equal(data.identity.role, role); assert.ok(data.display_name); assert.ok(data.logged_in_at)
        if (company) assert.equal(data.company.code, company)
        const { csrf_token, ...publicData } = data
        assert.doesNotMatch(JSON.stringify(publicData), /password|hash|token|session_id|Demo@123|\$2y\$/i)
        assert.equal(JSON.stringify(data).includes(a.id), false)
        await independent.login('hr@codewave.test')
        for (const token of ['', 'wrong', anonymousToken, independent.token]) failure(await a.request('logout', { method: 'POST', body: {}, token }), 'csrf')
        failure(await a.request(`logout&csrf_token=${csrf_token}`, { method: 'POST', body: { csrf_token }, token: '' }), 'csrf')
        const savedId = a.id, savedToken = a.token
        assert.equal((await a.request('logout', { method: 'POST', body: {} })).response.status, 200)
        assert.equal(existsSync(resolve(directory, `sess_${savedId}`)), false)
        failure(await a.request('logout', { method: 'POST', body: {}, cookie: savedId, token: savedToken }), 'unauthenticated')
        assert.equal((await a.request('session')).payload.data.authenticated, false)
        assert.equal((await independent.request('session')).payload.data.identity.role, 'hr')
      })
    }
    await t.test('role matrix and tenant SQL ignore forged client authority', async () => {
      for (const [username, company, role] of [['admin','','admin'],['hr@technova.test','','hr'],['employee01@example.test','technova','employee']]) {
        const a = client(); await a.login(username, company)
        assert.equal(helper('authenticated', a).value, true)
        for (const required of ['admin','hr','employee']) {
          const result = helper(`role-${required}`, a)
          assert.equal(result.status, required === role ? 200 : 403)
          if (required !== role) assert.equal(result.errors.auth, 'forbidden')
          const write = helper(`role-${required}`, a, 'POST', a.token)
          assert.equal(write.status, required === role ? 200 : 403)
          if (required !== role) assert.equal(write.errors.auth, 'forbidden')
        }
        if (role === 'admin') assert.equal(helper('company', a).status, 403)
        else assert.equal(helper('company', a).value, 1)
        if (role === 'employee') {
          assert.equal(helper('employee', a).value, 1)
          assert.deepEqual(helper('employee-scope', a).value, { id: 1, company_id: 1 })
        } else assert.equal(helper('employee', a).status, 403)
        if (role === 'hr') { assert.equal(helper('hr-own-resource', a).value, 1); assert.equal(helper('hr-foreign-resource', a).status, 404) }
        assert.equal(helper(`role-${role}`, a, 'POST', '').errors.auth, 'csrf')
        assert.equal(helper(`role-${role}`, a, 'POST', a.token).status, 200)
        assert.equal((await a.request('session')).payload.data.authenticated, true, 'forbidden/CSRF do not destroy session')
      }
    })
    await t.test('departments are paginated and scoped to the verified HR tenant', async () => {
      const anonymous = client(), admin = client(), employee = client()
      failure(await anonymous.request('departments'), 'unauthenticated')
      await admin.login()
      await employee.login('employee01@example.test', 'technova')
      failure(await admin.request('departments'), 'forbidden')
      failure(await employee.request('departments'), 'forbidden')

      const first = client(), second = client()
      await first.login('hr@technova.test')
      await second.login('hr@codewave.test')
      for (const [hr, otherCompany, expectedIds] of [
        [first, 2, [4, 3, 2, 1]],
        [second, 1, [8, 7, 6, 5]],
      ]) {
        const { response, payload } = await hr.request('departments&company_id=' + otherCompany)
        assert.equal(response.status, 200)
        assert.equal(payload.success, true)
        assert.deepEqual(payload.data.items.map(({ id }) => id), expectedIds)
        assert.deepEqual(payload.data.items.map(({ employee_count }) => employee_count), [4, 5, 5, 5])
        assert.equal(payload.data.items.at(-1).manager_name, 'Nhân viên mẫu 01')
        assert.deepEqual(payload.data.pagination, { page: 1, per_page: 10, total: 4, total_pages: 1 })

        const empty = await hr.request('departments&page=2&per_page=20')
        assert.equal(empty.response.status, 200)
        assert.deepEqual(empty.payload.data.items, [])
        assert.deepEqual(empty.payload.data.pagination, { page: 2, per_page: 20, total: 4, total_pages: 1 })
      }

      for (const query of ['page=0', 'page[]=1', 'per_page=11', 'per_page[]=10']) {
        assert.equal((await first.request('departments&' + query)).response.status, 422)
      }
      for (const method of ['PUT', 'DELETE', 'PATCH', 'HEAD']) {
        const unsupported = await fetch(url + 'departments', { method })
        assert.equal(unsupported.status, 405)
        assert.equal(unsupported.headers.get('allow'), 'GET, POST')
      }

      runFixture('login-fixture', 'hr-locked')
      try {
        failure(await first.request('departments'), 'invalid_session')
        assert.equal((await second.request('departments')).response.status, 200)
      } finally {
        runFixture('login-fixture', 'reset')
      }
    })

    await t.test('department pagination covers real 10/20 pages, nullable joins and unequal tenants', async () => {
      const expected = runFixture('department-fixture', 'create')
      try {
        assert.equal(expected[1].length, 25)
        assert.equal(expected[2].length, 11)
        const noDepartments = client()
        await noDepartments.login('collision@test.test', '', 'Other@123')
        const emptyTenant = await noDepartments.request('departments')
        assert.equal(emptyTenant.response.status, 200)
        assert.deepEqual(emptyTenant.payload.data, {
          items: [], pagination: { page: 1, per_page: 10, total: 0, total_pages: 1 },
        })
        for (const [email, companyId] of [['hr@technova.test', 1], ['hr@codewave.test', 2]]) {
          const hr = client()
          await hr.login(email)
          for (const perPage of [10, 20]) {
            const collected = []
            for (const page of [1, 2, 3, 4, 1000000]) {
              const { response, payload } = await hr.request(`departments&page=${page}&per_page=${perPage}&company_id=${3 - companyId}`)
              assert.equal(response.status, 200)
              assert.equal(payload.success, true)
              const offset = (page - 1) * perPage
              assert.deepEqual(payload.data.items, expected[companyId].slice(offset, offset + perPage))
              assert.deepEqual(payload.data.pagination, {
                page, per_page: perPage, total: expected[companyId].length,
                total_pages: Math.ceil(expected[companyId].length / perPage),
              })
              collected.push(...payload.data.items)
            }
            assert.deepEqual(collected, expected[companyId], 'no duplicate or missing rows across pages')
            assert.equal(new Set(collected.map(row => row.id)).size, collected.length)
          }
          const defaultPage = await hr.request('departments')
          assert.equal(defaultPage.payload.data.items.length, 10)
          assert.equal(defaultPage.payload.data.pagination.per_page, 10)
        }
        const first = client()
        await first.login('hr@technova.test')
        const all = expected[1]
        const noEmployees = all.find(row => row.code === 'PAG03')
        assert.equal(noEmployees.manager_name, null)
        assert.equal(noEmployees.employee_count, 0)
        const resignedOnly = all.find(row => row.code === 'PAG01')
        assert.equal(resignedOnly.employee_count, 0, 'the resigned employee is excluded')
        const managerElsewhere = all.find(row => row.code === 'PAG02')
        assert.equal(managerElsewhere.manager_name, 'Nhân viên mẫu 01')
        assert.equal(managerElsewhere.employee_count, 0, 'a manager in another department is not counted')
        for (const query of [
          'page=0', 'page=-1', 'page=', 'page=1.5', 'page=abc', 'page=1e3',
          'page=1000001', 'page=9223372036854775807', 'page=9223372036854775808',
          'page=' + '9'.repeat(400), 'page[]=1', 'page[x][y]=1',
          'per_page=0', 'per_page=-10', 'per_page=', 'per_page=1.5', 'per_page=abc',
          'per_page=5', 'per_page=11', 'per_page=21', 'per_page=101',
          'per_page=9223372036854775808', 'per_page=' + '9'.repeat(400),
          'per_page[]=10', 'per_page[x][y]=20',
        ]) {
          const { response, payload } = await first.request('departments&' + query)
          assert.equal(response.status, 422, query)
          assert.equal(payload.success, false)
          assert.equal(payload.code, 422)
          assert.equal(payload.data, null)
          assert.ok(Object.keys(payload.errors).length, query)
          assert.doesNotMatch(JSON.stringify(payload), /SQLSTATE|stack trace|PDOException/i)
        }
      } finally {
        runFixture('department-fixture', 'reset')
      }
      const hr = client()
      await hr.login('hr@technova.test')
      const restored = await hr.request('departments')
      assert.equal(restored.payload.data.pagination.total, 4, 'department fixtures are cleaned before attendance/employee tests')
      assert.deepEqual(restored.payload.data.items.map(row => row.employee_count), [4, 5, 5, 5])
    })

    await t.test('department creation enforces HR, CSRF and tenant boundaries', async () => {
      try {
        const anonymous = client(), admin = client(), employee = client(), first = client(), second = client()
        await admin.login()
        await employee.login('employee01@example.test', 'technova')
        await first.login('hr@technova.test')
        await second.login('hr@codewave.test')

        for (const [account, reason] of [[anonymous, 'unauthenticated'], [admin, 'forbidden'], [employee, 'forbidden']]) {
          failure(await account.request('department-manager-options'), reason)
          failure(await account.request('departments', { method: 'POST', body: {} }), reason)
        }

        const options = await first.request('department-manager-options')
        assert.equal(options.response.status, 200)
        assert.deepEqual(options.payload.data.items.map(({ id }) => id), [
          1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20,
        ])
        assert.deepEqual(Object.keys(options.payload.data.items[0]).sort(), ['code', 'id', 'name'])
        const input = { code: 'TESTUI10', name: 'Phòng ban kiểm thử', manager_id: 1 }
        for (const token of ['', second.token]) {
          failure(await first.request('departments', { method: 'POST', body: input, token }), 'csrf')
        }

        for (const [invalid, field] of [
          [{ ...input, code: 'lowercase' }, 'code'],
          [{ ...input, name: ' '.repeat(3) }, 'name'],
          [{ ...input, name: 'ắ'.repeat(101) }, 'name'],
          [{ ...input, description: 'ắ'.repeat(501) }, 'description'],
          [{ ...input, manager_id: 19 }, 'manager_id'],
          [{ ...input, manager_id: 21 }, 'manager_id'],
          [{ ...input, company_id: 2 }, 'company_id'],
        ]) {
          const rejected = await first.request('departments', { method: 'POST', body: invalid })
          assert.equal(rejected.response.status, 422)
          assert.ok(rejected.payload.errors[field])
        }

        const create = (hr, body) => hr.request('departments', { method: 'POST', body })
        const firstResult = await create(first, input)
        assert.equal(firstResult.response.status, 201)
        assert.ok(Number.isInteger(firstResult.payload.data.id))
        assert.equal(firstResult.payload.data.name, input.name)
        const duplicate = await create(first, input)
        assert.equal(duplicate.response.status, 422)
        assert.ok(duplicate.payload.errors.code)
        const otherTenant = await create(second, { ...input, manager_id: null })
        assert.equal(otherTenant.response.status, 201)

        runFixture('login-fixture', 'hr-locked')
        try {
          failure(await first.request('department-manager-options'), 'invalid_session')
          assert.equal((await second.request('department-manager-options')).response.status, 200)
        } finally {
          runFixture('login-fixture', 'reset')
        }
      } finally {
        runFixture('department-create-fixture', 'reset')
        runFixture('login-fixture', 'reset')
      }
    })

    await t.test('creation validates typed Unicode fields, persisted values and manager options for both tenants', async () => {
      const first = client(), second = client()
      await first.login('hr@technova.test')
      await second.login('hr@codewave.test')
      const create = (hr, body, options = {}) => hr.request('departments', { method: 'POST', body, ...options })
      const input = { code: 'CRTVALID', name: 'Phòng tạo thật', description: null, manager_id: null }
      const reject = async (body, field, message) => {
        const result = await create(first, body)
        assert.equal(result.response.status, 422, JSON.stringify(body))
        assert.equal(result.payload.success, false)
        assert.equal(result.payload.data, null)
        assert.ok(result.payload.errors[field], field)
        if (message) assert.equal(result.payload.errors[field], message)
        assert.doesNotMatch(JSON.stringify(result.payload), /SQLSTATE|PDOException|TypeError|stack trace|Warning:/i)
      }
      try {
        for (const [hr, start] of [[first, 1], [second, 21]]) {
          const result = await hr.request('department-manager-options&company_id=' + (start === 1 ? 2 : 1))
          assert.equal(result.response.status, 200)
          assert.deepEqual(result.payload.data.items.map(row => row.id), Array.from({ length: 20 }, (_, index) => start + index).filter(id => ![19, 39].includes(id)))
          assert.ok(result.payload.data.items.every(row => JSON.stringify(Object.keys(row).sort()) === JSON.stringify(['code', 'id', 'name'])))
          const wrongMethod = await hr.request('department-manager-options', { method: 'POST', body: {} })
          assert.equal(wrongMethod.response.status, 405)
          assert.equal(wrongMethod.response.headers.get('allow'), 'GET')
        }
        const emptyHr = client()
        await emptyHr.login('collision@test.test', '', 'Other@123')
        assert.deepEqual((await emptyHr.request('department-manager-options')).payload.data.items, [])
        for (const [field, value, message] of [
          ['code', '', 'Hãy nhập mã phòng ban.'], ['code', 'A'.repeat(11), 'Không nhập quá 10 ký tự.'],
          ['code', 'lower', 'Mã chỉ gồm chữ in hoa và số.'], ['code', 'CRT-01', 'Mã chỉ gồm chữ in hoa và số.'],
          ['name', '', 'Hãy nhập tên phòng ban.'], ['name', '😀'.repeat(101), 'Không nhập quá 100 ký tự.'],
          ['description', '😀'.repeat(501), 'Không nhập quá 500 ký tự.'],
          ['name', '\u00A0\u3000\uFEFF', 'Hãy nhập tên phòng ban.'], ['code', '\u00A0\uFEFF', 'Hãy nhập mã phòng ban.'],
        ]) await reject({ ...input, [field]: value }, field, message)
        await reject({}, 'code', 'Hãy nhập mã phòng ban.')
        for (const field of ['code', 'name']) {
          const missing = { ...input }; delete missing[field]
          await reject(missing, field)
          await reject({ ...input, [field]: null }, field)
        }
        for (const field of ['code', 'name', 'description']) {
          for (const value of [[], {}, true, false, 10, 1.5]) await reject({ ...input, [field]: value }, field)
        }
        for (const manager_id of [19, 39, 21, 999999, 0, -1, '1', true, false, [], {}, 1.5, Number.MAX_VALUE]) {
          await reject({ ...input, manager_id }, 'manager_id', 'Trưởng phòng không hợp lệ.')
        }
        for (const field of ['company_id', 'id', 'role', 'extra']) await reject({ ...input, [field]: 2 }, field)
        for (const rawBody of ['{', '[]', 'null', 'true', '123', '{"name":"bad\\uD800"}']) {
          const result = await first.request('departments', { method: 'POST', rawBody })
          assert.equal(result.response.status, 400, rawBody)
          assert.equal(result.payload.data, null)
        }
        const sibling = client(); await sibling.login('hr@technova.test')
        for (const token of ['', 'invalid-token', second.token, sibling.token]) {
          failure(await create(first, input, { token }), 'csrf')
          assert.deepEqual(runFixture('department-create-fixture', 'records'), [])
        }
        for (const manager_id of [null, 1, 6]) {
          const body = { ...input, code: 'CRTNEW' + (manager_id ?? 0), manager_id }
          const result = await create(first, body)
          assert.equal(result.response.status, 201)
          assert.equal(result.payload.code, 201)
          assert.deepEqual(Object.keys(result.payload.data).sort(), ['code', 'id', 'name'])
          assert.deepEqual(result.payload.data, { id: result.payload.data.id, code: body.code, name: body.name })
          const record = runFixture('department-create-fixture', 'records').find(row => row.id === result.payload.data.id)
          assert.deepEqual(record, { id: result.payload.data.id, company_id: 1, code: body.code, name: body.name, description: null, manager_id })
          const list = await first.request('departments')
          assert.equal(list.payload.data.items[0].id, record.id)
          assert.equal(list.payload.data.items[0].employee_count, 0)
          assert.equal(list.payload.data.items[0].manager_name, manager_id === null ? null : manager_id === 1 ? 'Nhân viên mẫu 01' : 'Nhân viên mẫu 06')
        }
        const unicode = { code: '\uFEFF CRT1234567\u00A0', name: '\u3000' + '😀'.repeat(100) + '\uFEFF', description: '\u2009' + 'ắ'.repeat(500) + '\u202F', manager_id: null }
        const boundary = await create(first, unicode)
        assert.equal(boundary.response.status, 201)
        const record = runFixture('department-create-fixture', 'records').find(row => row.id === boundary.payload.data.id)
        assert.equal(record.code, 'CRT1234567')
        assert.equal(record.name, '😀'.repeat(100))
        assert.equal(record.description, 'ắ'.repeat(500))
        assert.equal((await create(second, { ...input, code: 'CRT1234567' })).response.status, 201)
        await reject({ ...input, code: 'CRT1234567' }, 'code', 'Mã phòng ban đã tồn tại.')
        const revoked = client(); await revoked.login('hr@technova.test')
        runFixture('login-fixture', 'hr-locked')
        failure(await create(revoked, { ...input, code: 'CRTLOCKED' }), 'invalid_session')
        assert.ok(!runFixture('department-create-fixture', 'records').some(row => row.code === 'CRTLOCKED'))
        assert.equal((await second.request('department-manager-options')).response.status, 200)
      } finally {
        runFixture('login-fixture', 'reset')
        runFixture('department-create-fixture', 'reset')
      }
      assert.deepEqual(runFixture('department-create-fixture', 'records'), [])
      assert.equal((await first.request('departments')).payload.data.pagination.total, 4, 'creation cleanup preserves list fixtures')
    })

    await t.test('concurrent duplicate creates from two PHP workers and HR sessions insert exactly one row', async () => {
      const otherPort = await new Promise((accept) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => accept(p)) }) })
      const otherServer = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${otherPort}`, '-t', 'final-api/web'], { env, stdio: 'ignore' })
      const otherUrl = `http://127.0.0.1:${otherPort}/index.php?route=`
      try {
        for (let i = 0; i < 50; i++) { try { if ((await fetch(otherUrl + 'health')).ok) break } catch { /* second independent PHP worker starting */ } await delay(100) }
        const first = client(), second = client(otherUrl)
        await first.login('hr@technova.test')
        await second.login('hr@technova.test')
        assert.notEqual(first.id, second.id, 'independent sessions avoid PHP session-lock serialization')
        for (const manager_id of [null, 1]) {
          const body = { code: 'CRTRACE' + (manager_id ?? 0), name: 'Concurrent create', manager_id, description: 'Race fixture' }
          const results = await Promise.all([first, second].map(hr => hr.request('departments', { method: 'POST', body })))
          assert.deepEqual(results.map(result => result.response.status).sort(), [201, 422])
          const duplicate = results.find(result => result.response.status === 422)
          assert.equal(duplicate.payload.errors.code, 'Mã phòng ban đã tồn tại.')
          assert.equal(duplicate.payload.data, null)
          assert.doesNotMatch(JSON.stringify(duplicate.payload), /SQLSTATE|PDOException|uq_department_code/)
          const records = runFixture('department-create-fixture', 'records').filter(row => row.code === body.code)
          assert.equal(records.length, 1)
          assert.equal(records[0].company_id, 1)
          assert.equal(records[0].manager_id, manager_id)
        }
      } finally {
        otherServer.kill()
        runFixture('department-create-fixture', 'reset')
      }
      const hr = client(); await hr.login('hr@technova.test')
      assert.equal((await hr.request('departments')).payload.data.pagination.total, 4)
    })

    await t.test('attendance permits only HR, and a locked HR loses access on the next request', async () => {
      const anonymous = client(), admin = client(), employee = client(), hr = client(), otherHr = client()
      await admin.login()
      await employee.login('employee01@example.test', 'technova')
      await hr.login('hr@technova.test')
      await otherHr.login('hr@codewave.test')
      failure(await anonymous.request('attendance&month=bad'), 'unauthenticated')
      failure(await admin.request('attendance&month=bad'), 'forbidden')
      failure(await employee.request('attendance&month=bad'), 'forbidden')
      const { response, payload } = await hr.request('attendance', { method: 'POST', body: {} })
      assert.equal(response.status, 405)
      assert.equal(response.headers.get('allow'), 'GET')
      assert.equal(payload.success, false)
      runFixture('login-fixture', 'hr-locked')
      try {
        failure(await hr.request('attendance'), 'invalid_session')
        assert.equal((await otherHr.request('attendance')).response.status, 200)
      } finally {
        runFixture('login-fixture', 'reset')
      }
    })

    await t.test('attendance matches both tenants’ seeded records across every page without writing', async () => {
      const originalData = mutate('attendance-snapshot')
      for (const [companyId, email, totals] of [
        [1, 'hr@technova.test', { '2026-10': 417, '2026-11': 387 }],
        [2, 'hr@codewave.test', { '2026-10': 436, '2026-11': 368 }],
      ]) {
        const hr = client()
        await hr.login(email)
        for (const [month, total] of Object.entries(totals)) {
          const expected = mutate('attendance-expected', companyId, month)
          const rows = []
          const perPage = 37
          const totalPages = Math.ceil(total / perPage)
          for (let page = 1; page <= totalPages; page++) {
            const { response, payload } = await hr.request(
              `attendance&month=${month}&page=${page}&per_page=${perPage}&company_id=${3 - companyId}`,
            )
            assert.equal(response.status, 200)
            assert.equal(payload.success, true)
            assert.equal(payload.code, 200)
            assert.deepEqual(payload.errors, {})
            assert.equal(payload.data.month, month)
            assert.deepEqual(payload.data.pagination, { page, per_page: perPage, total, total_pages: totalPages })
            rows.push(...payload.data.items)
          }
          assert.deepEqual(rows, expected)
          if (month === '2026-11') assert.ok(rows.some((row) => row.check_out === null))
        }
      }
      assert.equal(mutate('attendance-snapshot'), originalData)
    })

    await t.test('attendance validates months and page inputs and respects calendar boundaries', async () => {
      const hr = client()
      await hr.login('hr@technova.test')
      const currentMonth = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
      }).format()
      assert.equal((await hr.request('attendance')).payload.data.month, currentMonth)
      for (const params of ['month=', 'month=2026-2', 'month=2026-13', 'month=2026-01-01', 'month=9999-01', 'month[]=2026-10', 'month=0000-01']) {
        const { response, payload } = await hr.request(`attendance&${params}`)
        assert.equal(response.status, 422)
        assert.ok(payload.errors.month)
        assert.equal(payload.data, null)
      }
      for (const [params, field] of [['page=0', 'page'], ['per_page[]=20', 'per_page'], ['per_page=101', 'pagination']]) {
        const { response, payload } = await hr.request(`attendance&${params}`)
        assert.equal(response.status, 422)
        assert.ok(payload.errors[field])
      }
      mutate('attendance-boundaries')
      for (const [month, day, minutes] of [
        ['2023-02', 28, 12], ['2024-02', 29, 56], ['2024-04', 30, 90], ['2024-12', 31, 34],
      ]) {
        const { response, payload } = await hr.request(`attendance&month=${month}`)
        assert.equal(response.status, 200)
        assert.equal(payload.data.pagination.total, 1)
        assert.equal(payload.data.items.length, 1)
        assert.equal(payload.data.items[0].work_date, `${month}-${day}`)
        assert.equal(payload.data.items[0].employee_code, 'NV0019', 'resigned employee keeps historical records')
        assert.equal(payload.data.items[0].work_minutes, minutes)
      }
      const empty = (await hr.request('attendance&month=2023-01')).payload.data
      assert.deepEqual(empty.items, [])
      assert.deepEqual(empty.pagination, { page: 1, per_page: 20, total: 0, total_pages: 1 })
      const pastLastPage = (await hr.request('attendance&month=2024-02&page=2')).payload.data
      assert.deepEqual(pastLastPage.items, [])
      assert.equal(pastLastPage.pagination.total, 1)
    })

    await t.test('relogin replaces the prior role and rejects the previous authenticated CSRF token', async () => {
      const a = client(); await a.login('hr@technova.test')
      const oldToken = a.token, oldId = a.id
      await a.login('employee01@example.test', 'codewave')
      assert.notEqual(a.id, oldId); assert.notEqual(a.token, oldToken)
      assert.equal(helper('company', a).value, 2)
      assert.equal(helper('employee', a).value, 21)
      failure(await a.request('logout', { method: 'POST', body: {}, token: oldToken }), 'csrf')
      assert.equal((await a.request('session')).payload.data.identity.role, 'employee')
    })
    await t.test('temporary DB failure returns 500 without destroying the valid session', async () => {
      const a = client(); await a.login('hr@codewave.test')
      const downPort = await new Promise(accept => { const s = createServer(); s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>accept(p))}) })
      const down = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${downPort}`, '-t', 'final-api/web'], { env: { ...env, DB_PORT: '1' }, stdio: 'ignore' })
      try {
        for (let i=0;i<50;i++) { try { if ((await fetch(`http://127.0.0.1:${downPort}/index.php?route=health`)).status === 503) break } catch { /* owned server starting */ } await delay(100) }
        const response = await fetch(`http://127.0.0.1:${downPort}/index.php?route=session`, { headers: { Cookie: `hrm_session=${a.id}` } })
        assert.equal(response.status, 500); assert.equal((await response.json()).data, null)
        const attendance = await fetch(`http://127.0.0.1:${downPort}/index.php?route=attendance`, {
          headers: { Cookie: `hrm_session=${a.id}` },
        })
        assert.equal(attendance.status, 500)
        const failureBody = await attendance.json()
        assert.equal(failureBody.data, null)
        assert.doesNotMatch(failureBody.message, /SQLSTATE|PDO|stack trace/i)
        assert.equal(existsSync(resolve(directory, `sess_${a.id}`)), true)
        assert.equal((await a.request('session')).payload.data.authenticated, true)
      } finally { down.kill() }
    })
    await t.test('malformed and multiple role contexts are destroyed', async () => {
      for (const broken of [{ user: null }, { admin: { id: '1', role: 'admin' } }, { admin: { id: 1 }, user: { id: 1 } }]) {
        const a = client(); await a.login()
        const savedId = a.id
        mutate('replace-session', directory, savedId, JSON.stringify({ csrf_token: a.token, ...broken }))
        failure(await a.request('session'), 'invalid_session')
        assert.equal(existsSync(resolve(directory, `sess_${savedId}`)), false)
      }
      const a = client(); await a.login('hr@technova.test')
      const identity = (await a.request('session')).payload.data.identity
      mutate('replace-session', directory, a.id, JSON.stringify({ csrf_token: a.token, user: { ...identity, company_id: 2 } }))
      failure(await a.request('session'), 'invalid_session')
      const corrupt = client(); const created = await corrupt.login()
      mutate('replace-session', directory, corrupt.id, JSON.stringify({ admin: created.payload.data.identity, csrf_token: [] }))
      failure(await corrupt.request('session'), 'invalid_session')
    })
    await t.test('DB metadata is refreshed without changing login time', async () => {
      const a = client(); const login = await a.login('hr@technova.test')
      mutate('rename-hr')
      const restored = (await a.request('session')).payload.data
      assert.equal(restored.display_name, 'Updated HR'); assert.equal(restored.avatar, 'safe-avatar.png')
      assert.equal(restored.logged_in_at, login.payload.data.identity.logged_in_at)
      mutate('employee-avatar')
      const employee = client(); const created = await employee.login('employee01@example.test', 'technova')
      assert.equal(created.payload.data.avatar, 'employee-avatar.png')
      assert.equal((await employee.request('session')).payload.data.avatar, 'employee-avatar.png')
      assert.equal(Object.hasOwn(created.payload.data.identity, 'avatar'), false, 'Issue #2 employee identity shape remains compatible')
    })
    for (const mode of ['hr-inactive','hr-locked']) await t.test(`${mode} revokes HR and its employees only`, async () => {
      runFixture('login-fixture', 'reset')
      const hr = client(), employee = client(), other = client(), otherEmployee = client()
      await hr.login('hr@technova.test'); await employee.login('employee01@example.test','technova')
      await other.login('hr@codewave.test'); await otherEmployee.login('employee01@example.test','codewave')
      runFixture('login-fixture', mode)
      failure(await hr.request('session'), 'invalid_session'); failure(await employee.request('session'), 'invalid_session')
      assert.equal((await other.request('session')).payload.data.company.id, 2)
      assert.equal((await otherEmployee.request('session')).payload.data.company.id, 2)
    })
    await t.test('employee list is HR-only, paginated, and scoped to the session tenant', async () => {
      runFixture('login-fixture', 'reset')
      const anonymous = client()
      const anonymousResult = await anonymous.request('employees')
      assert.equal(anonymousResult.response.status, 403)
      assert.equal(anonymousResult.payload.errors.auth, 'unauthenticated')

      const admin = client(), employee = client()
      await admin.login()
      await employee.login('employee01@example.test', 'technova')
      for (const account of [admin, employee]) {
        const denied = await account.request('employees')
        assert.equal(denied.response.status, 403)
        assert.equal(denied.payload.errors.auth, 'forbidden')
      }

      for (const [email, companyId, firstId, foreignId] of [
        ['hr@technova.test', 1, 20, 40],
        ['hr@codewave.test', 2, 40, 20],
      ]) {
        const hr = client()
        await hr.login(email)
        const { response, payload } = await hr.request(`employees&page=1&per_page=20&company_id=${3 - companyId}`)
        assert.equal(response.status, 200)
        assert.equal(payload.success, true)
        assert.deepEqual(payload.data.pagination, { page: 1, per_page: 20, total: 19, total_pages: 1 })
        assert.deepEqual(payload.data.items.map((row) => row.id), [firstId, ...Array.from({ length: 18 }, (_, i) => firstId - 2 - i)])
        assert.ok(payload.data.items.every((row) => row.status === 1))
        assert.ok(!payload.data.items.some((row) => row.id === foreignId))
        assert.deepEqual(Object.keys(payload.data.items[0]).sort(), [
          'code', 'contract_type', 'department_name', 'id', 'job_title', 'join_date', 'level', 'name', 'skills', 'status',
        ])
        assert.match(payload.data.items[0].join_date, /^\d{4}-\d{2}-\d{2}$/)
        assert.ok(Array.isArray(payload.data.items[0].skills))
      }

      for (const params of ['page=0', 'page[]=1', 'per_page=19', 'per_page=21', 'per_page[]=20']) {
        const hr = client(); await hr.login('hr@technova.test')
        const { response, payload } = await hr.request(`employees&${params}`)
        assert.equal(response.status, 422, params)
        assert.equal(payload.data, null)
      }
      const hr = client(); await hr.login('hr@technova.test')
      const wrongMethod = await hr.request('employees', { method: 'PUT', body: {} })
      assert.equal(wrongMethod.response.status, 405)
      assert.equal(wrongMethod.response.headers.get('allow'), 'GET, POST')

      const wrongMediaType = await hr.request('employees', { method: 'POST', body: {} })
      assert.equal(wrongMediaType.response.status, 415)
      assert.equal(wrongMediaType.payload.data, null)
    })

    await t.test('resigned employee and inactive Admin lose access on next protected request', async () => {
      runFixture('login-fixture', 'reset')
      const a = client(), b = client(); await a.login('employee01@example.test','technova'); await b.login()
      mutate('employee-resigned'); runFixture('login-fixture', 'admin-inactive')
      failure(await a.request('session'), 'invalid_session'); failure(await b.request('session'), 'invalid_session')
    })
    await t.test('deleted accounts cannot reuse their sessions', async () => {
      runFixture('login-fixture', 'reset'); mutate('employee20-enable')
      for (const [username, company, password, mode] of [['employee20@example.test','technova','Demo@123','delete-employee20'],['collision@test.test','','Other@123','delete-hr3'],['admin','','Demo@123','delete-admin']]) {
        const a = client(); await a.login(username, company, password); mutate(mode)
        failure(await a.request('session'), 'invalid_session')
      }
    })
    await t.test('clearing an employee password invalidates its existing session', async () => {
      const a = client(); await a.login('employee01@example.test', 'technova')
      mutate('employee-password-cleared')
      failure(await a.request('session'), 'invalid_session')
    })
    await t.test('health/preflight are anonymous and auth endpoints enforce methods', async () => {
      for (const [route, method, status] of [['health','GET',200],['session','POST',405],['logout','GET',405],['login','GET',405]]) {
        const response = await fetch(url + route, { method }); assert.equal(response.status, status); assert.equal(response.headers.get('set-cookie'), null)
      }
      const options = await fetch(url+'session', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'X-CSRF-Token' } })
      assert.equal(options.status, 204); assert.match(options.headers.get('access-control-allow-headers'), /X-CSRF-Token/)
      assert.equal(options.headers.get('set-cookie'), null)
    })
  } finally { server.kill() }
})
