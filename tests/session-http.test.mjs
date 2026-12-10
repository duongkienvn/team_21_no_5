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
  const client = () => ({
    id: '', token: '',
    async request(route, { method = 'GET', body, token = this.token, cookie = this.id } = {}) {
      const response = await fetch(url + route, { method, headers: { ...(cookie ? { Cookie: `hrm_session=${cookie}` } : {}), ...(token ? { 'X-CSRF-Token': token } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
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
