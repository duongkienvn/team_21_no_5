import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'

test('unified login with real MySQL and private PHP sessions', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const database = `hrm_login_test_${randomBytes(6).toString('hex')}`
  const env = { ...process.env, DB_NAME: database }
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/login-http-'))
  const fixture = (mode, ...args) => JSON.parse(execFileSync(php, ['tests/login-fixture.php', mode, ...args], { env, encoding: 'utf8' }))
  fixture('create')
  const port = await new Promise((resolvePort, reject) => {
    const reservation = createServer()
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', () => { const port = reservation.address().port; reservation.close(() => resolvePort(port)) })
  })
  const base = `http://127.0.0.1:${port}`
  const server = spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], { env, stdio: 'ignore' })
  const url = `${base}/index.php?route=login`
  const login = async (input, cookie, csrf) => {
    if (!cookie) {
      const bootstrap = await fetch(`${base}/index.php?route=session`)
      assert.equal(bootstrap.status, 200)
      cookie = bootstrap.headers.get('set-cookie').split(';')[0]
      csrf = (await bootstrap.json()).data.csrf_token
    }
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-Token': csrf }, body: JSON.stringify(input) })
  }
  const credentials = (username = 'admin', company_code = '', password = 'Demo@123') => ({ username, company_code, password })
  try {
    let ready = false
    for (let i = 0; i < 50; i++) {
      if (server.exitCode !== null) throw new Error('Dedicated PHP login server exited')
      try { const r = await fetch(`${base}/index.php?route=health`); if (r.ok) { ready = true; break } } catch { /* waiting only for this owned server */ }
      await delay(100)
    }
    assert.ok(ready, 'test PHP/MySQL server starts')
    assert.equal((await login(credentials())).status, 200, 'POST login route must exist')

    for (const [username, company, role, key, id] of [
      ['admin', '', 'admin', 'admin', 1],
      ['hr@technova.test', '', 'hr', 'user', 1],
      ['hr@codewave.test', '', 'hr', 'user', 2],
      ['employee01@example.test', 'technova', 'employee', 'employee', 1],
      ['employee01@example.test', 'codewave', 'employee', 'employee', 21],
    ]) {
      await t.test(`success: ${role} ${company || username}`, async () => {
        fixture('reset')
        const previous = fixture('seed-session', directory)
        const old = previous.id
        const response = await login({ ...credentials(username, company), role: 'admin', company_id: 999, employee_id: 999 }, `hrm_session=${old}`, previous.csrf_token)
        assert.equal(response.status, 200)
        const cookie = response.headers.get('set-cookie')
        assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i)
        const current = /hrm_session=([^;]+)/.exec(cookie)[1]
        assert.notEqual(current, old, 'session ID regenerates')
        assert.equal(existsSync(resolve(directory, `sess_${old}`)), false, 'old session is removed')
        const payload = await response.json()
        assert.equal(payload.success, true); assert.equal(payload.code, 200)
        assert.deepEqual(payload.errors, {})
        assert.equal(payload.data.identity.role, role); assert.equal(payload.data.identity.id, id)
        if (role !== 'admin') assert.equal(payload.data.company.code, company || (id === 1 ? 'technova' : 'codewave'))
        const session = fixture('inspect-session', directory, current)
        assert.deepEqual(Object.keys(session).filter(key => key !== 'csrf_token'), [key], 'only one authenticated role remains')
        assert.equal(session.csrf_token, payload.data.csrf_token)
        assert.notEqual(session.csrf_token, previous.csrf_token, 'CSRF rotates with the session ID')
        assert.deepEqual(session[key], payload.data.identity)
        const keys = { admin: ['id','login_id','role','logged_in_at'], hr: ['id','company_id','email','name','avatar','role','logged_in_at'], employee: ['id','company_id','code','name','role','logged_in_at'] }
        assert.deepEqual(Object.keys(session[key]).sort(), keys[role].sort())
        assert.equal(fixture('last-login', role, String(id)).last_login, payload.data.identity.logged_in_at)
        const { csrf_token, ...safeData } = payload.data
        assert.match(csrf_token, /^[a-f0-9]{64}$/)
        assert.doesNotMatch(JSON.stringify({ ...payload, data: safeData }), /password|hash|token|session_id|Demo@123|\$2y\$/i)
        assert.equal(JSON.stringify(payload).includes(current), false, 'session ID is never in JSON')
      })
    }
    const invalid = [
      ['wrong company', credentials('employee01@example.test', 'missing'), null, 401],
      ['wrong employee password', credentials('employee01@example.test', 'technova', 'Bad@123'), null, 401],
      ['unknown account', credentials('missing@example.test'), null, 401],
      ['wrong admin password', credentials('admin', '', 'Bad@123'), null, 401],
      ['wrong HR password', credentials('hr@technova.test', '', 'Bad@123'), null, 401],
      ['HR not activated', credentials('hr@technova.test'), 'hr-inactive', 403],
      ['HR locked', credentials('hr@technova.test'), 'hr-locked', 403],
      ['employee resigned', credentials('employee19@example.test', 'technova'), null, 401],
      ['employee password not set', credentials('employee20@example.test', 'technova'), null, 401],
      ['employee HR locked', credentials('employee01@example.test', 'technova'), 'hr-locked', 401],
      ['employee HR inactive', credentials('employee01@example.test', 'technova'), 'hr-inactive', 401],
      ['company supplied with admin', credentials('admin', 'technova'), null, 401],
      ['company supplied with HR', credentials('hr@technova.test', 'technova'), null, 401],
      ['HR collision wrong password cannot use admin', credentials('collision@test.test'), null, 401],
      ['HR collision inactive cannot use admin', credentials('collision@test.test'), 'collision-inactive', 403],
      ['HR collision locked cannot use admin', credentials('collision@test.test'), 'collision-locked', 403],
      ['admin inactive', credentials(), 'admin-inactive', 401],
      ['SQL injection input', credentials("admin' OR 1=1 --"), null, 401],
    ]
    for (const [name, input, change, status] of invalid) await t.test(name, async () => {
      fixture('reset'); if (change) fixture(change)
      const response = await login(input)
      assert.equal(response.status, status)
      assert.equal(response.headers.get('set-cookie'), null, 'failure never creates an authenticated session')
      const payload = await response.json()
      assert.equal(payload.success, false); assert.equal(payload.data, null)
      if (input.company_code) assert.equal(payload.message, 'Mã công ty, email hoặc mật khẩu không đúng.')
      assert.equal(fixture('last-login', 'admin', '1').last_login, null)
      assert.equal(fixture('last-login', 'hr', '1').last_login, null)
      assert.equal(fixture('last-login', 'employee', '1').last_login, null)
    })
    for (const [name, input, fields] of [
      ['required', {}, ['username','password']],
      ['minimum lengths', credentials('abc', '', '12345'), ['username','password']],
      ['maximum company length', credentials('admin', 'x'.repeat(21)), ['company_code']],
      ['non-string values', { company_code: [], username: {}, password: 123456 }, ['company_code','username','password']],
    ]) await t.test(`validation: ${name}`, async () => {
      const response = await login(input); assert.equal(response.status, 422)
      assert.deepEqual(Object.keys((await response.json()).errors).sort(), fields.sort())
    })
    await t.test('minimum valid lengths reach authentication and GET is rejected', async () => {
      assert.equal((await login(credentials('abcd', '', '123456'))).status, 401)
      assert.equal((await fetch(url)).status, 405)
      assert.equal((await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[]' })).status, 400)
      assert.equal((await fetch(url, { method: 'POST', body: 'username=admin' })).status, 415)
    })
  } finally { server.kill() }
})
