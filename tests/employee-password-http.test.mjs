import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:net'
import { mkdirSync, mkdtempSync, readFileSync, openSync, closeSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { passwordRace } from './employee-password-race.mjs'

test('public employee password setup with isolated MySQL and real PHP HTTP', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_NAME: `hrm_password_test_${randomBytes(6).toString('hex')}`, SMTP_HOST: '' }
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/employee-password-'))
  const fixture = (mode, input = {}) => JSON.parse(execFileSync(php, ['tests/employee-password-fixture.php', mode], { env, input: JSON.stringify(input), encoding: 'utf8', timeout: 10000 }))
  let { tokens } = fixture('create')
  const reset = () => { tokens = fixture('reset').tokens }
  const servers = [], bases = []
  const logPath = resolve(directory, 'http.log'), log = openSync(logPath, 'a')
  t.after(() => { for (const server of servers) server.kill(); closeSync(log) })
  for (let n = 0; n < 3; n++) {
    const reservation = createServer()
    await new Promise((r) => reservation.listen(0, '127.0.0.1', r))
    const port = reservation.address().port
    await new Promise((r) => reservation.close(r))
    servers.push(spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], { env: n === 2 ? { ...env, DB_PORT: '1' } : env, stdio: ['ignore', log, log] }))
    bases.push(`http://127.0.0.1:${port}/index.php?route=`)
  }
  const pending = new Set()
  const idle = async (base = bases[0]) => {
    const response = await fetch(base + 'employee-password', { signal: AbortSignal.timeout(5000) })
    assert.equal(response.status, 200, 'owned PHP worker reaches the completion barrier')
    await response.arrayBuffer()
  }
  // Every test, including a failed one, settles its HTTP work before restoring the next fixture.
  t.afterEach(async () => {
    await Promise.allSettled([...pending])
    await Promise.all(bases.slice(0, 2).map((base) => idle(base)))
    reset()
  })
  const client = (base = bases[0]) => ({
    cookie: '', csrf: '',
    request(route, { method = 'GET', body, raw, csrf = this.csrf, headers = {}, signal } = {}) {
      const work = (async () => {
        const response = await fetch(base + route, { method,
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
          headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
          body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
        })
        const cookie = response.headers.get('set-cookie')
        if (cookie) this.cookie = cookie.split(';')[0]
        const payload = response.status === 204 ? null : await response.json()
        if (payload?.data?.csrf_token) this.csrf = payload.data.csrf_token
        return { response, payload }
      })()
      pending.add(work)
      work.then(() => pending.delete(work), () => pending.delete(work))
      return work
    },
    info(token, options = {}) { return this.request('employee-password-info', { method: 'POST', body: { token }, ...options }) },
    save(token, password = 'NewFixture@123', extras = {}) { return this.request('employee-password', { method: 'POST', body: { token, password, password_confirmation: password, ...extras } }) },
  })
  const anonymous = client()
  const invalid = { success: false, code: 404, message: 'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ HR để được cấp lại liên kết.', data: null, errors: { link: 'invalid' } }
  const assertInvalid = ({ response, payload }) => { assert.equal(response.status, 404); assert.deepEqual(payload, invalid) }
  const inspect = (kind = 'invite', candidate = 'NewFixture@123') => fixture('inspect', { kind, candidate })
  for (let n = 0; n < 3; n++) {
    let ready = false
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(bases[n] + 'employee-password', { signal: AbortSignal.timeout(1000) })).status === 200) { ready = true; break } } catch { /* owned server only */ }
      await delay(100)
    }
    assert.ok(ready)
  }

  await t.test('public bootstrap is minimal, no-store, no-referrer and preserves anonymous identity', async () => {
    const { response, payload } = await anonymous.request('employee-password')
    assert.equal(response.status, 200)
    assert.deepEqual(Object.keys(payload.data), ['csrf_token'])
    assert.match(anonymous.csrf, /^[a-f0-9]{64}$/)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    assert.match(response.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax/)
    assert.equal((await anonymous.request('session')).payload.data.authenticated, false)
  })
  await t.test('valid invitation exposes only No13 identity, including correct tenant and no secrets', async () => {
    const { response, payload } = await anonymous.info(tokens.invite)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    assert.deepEqual(payload.data, { company_name: 'Công ty Alpha', company_code: 'pw-alpha', employee_code: 'PW101', employee_name: 'Nguyễn Minh An', employee_email: 'shared@password.example.test' })
    assert.doesNotMatch(JSON.stringify(payload), /"(?:password|password_token|token_expired|token|session_id)"|\$(?:2y|argon2)|FixtureOld/)
    assert.equal((await anonymous.info(tokens.beta)).payload.data.company_code, 'pw-beta')
    assert.equal(inspect().has_password, false)
  })
  const badTokens = [undefined, '', 'wrong', 'a'.repeat(63), 'a'.repeat(65), 'f'.repeat(64), [], {}, 123, null, 'a'.repeat(63) + '\n', "' OR 1=1 --"]
  for (const [index, token] of badTokens.entries()) await t.test(`malformed/missing token ${index} is uniformly invalid`, async () => {
    assertInvalid(await anonymous.info(token))
    assertInvalid(await anonymous.save(token))
    assert.equal(inspect().has_password, false)
  })
  for (const kind of ['expired', 'consumed', 'replaced_old', 'resigned']) await t.test(`${kind} token is uniformly invalid`, async () => {
    assertInvalid(await anonymous.info(tokens[kind]))
    assertInvalid(await anonymous.save(tokens[kind]))
  })
  await t.test('expiry boundary includes equality and excludes the next second, including save', () => {
    assert.deepEqual(fixture('boundary', { token: tokens.invite }), { at_boundary: true, after_boundary: false, saved_at_boundary: true })
    assert.equal(inspect('invite', 'Boundary@123').candidate_valid, true)
    reset()
  })
  const validation = [
    [{ password: '' }, 'password', 'Hãy nhập mật khẩu.'],
    [{ password: 'Short12' }, 'password', 'Mật khẩu từ 8 đến 32 ký tự.'],
    [{ password: 'a1' + 'x'.repeat(31) }, 'password', 'Mật khẩu từ 8 đến 32 ký tự.'],
    [{ password: 'abcdefgh' }, 'password', 'Mật khẩu phải có cả chữ và số.'],
    [{ password: '12345678' }, 'password', 'Mật khẩu phải có cả chữ và số.'],
    [{ password_confirmation: '' }, 'password_confirmation', 'Hãy nhập lại mật khẩu.'],
    [{ password_confirmation: 'Mismatch123' }, 'password_confirmation', 'Mật khẩu nhập lại không khớp.'],
    [{ password: [] }, 'password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    [{ password: {} }, 'password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    [{ password: 12345678 }, 'password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    [{ password_confirmation: {} }, 'password_confirmation', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    [{ password_confirmation: [] }, 'password_confirmation', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    [{ password: 'Abc123\0xx' }, 'password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
  ]
  for (const [index, [fields, key, message]] of validation.entries()) await t.test(`password validation ${index}`, async () => {
    const { response, payload } = await anonymous.save(tokens.invite, 'NewFixture@123', fields)
    assert.equal(response.status, 422)
    assert.equal(payload.errors[key], message)
    assert.equal(inspect().has_password, false)
    assert.equal(inspect().token_cleared, false)
  })
  await t.test('missing fields and malformed JSON objects use established HTTP validation', async () => {
    const missing = await anonymous.request('employee-password', { method: 'POST', body: { token: tokens.invite } })
    assert.deepEqual(missing.payload.errors, { password: 'Hãy nhập mật khẩu.', password_confirmation: 'Hãy nhập lại mật khẩu.' })
    for (const raw of ['[]', 'null', 'false', '{']) assert.equal((await anonymous.request('employee-password', { method: 'POST', raw })).response.status, 400)
    assert.equal((await anonymous.request('employee-password', { method: 'POST', raw: '{}', headers: { 'Content-Type': 'text/plain' } })).response.status, 415)
  })
  await t.test('CSRF, method and origin protection apply without requiring employee login', async () => {
    const other = client(); await other.request('employee-password')
    for (const csrf of ['', 'wrong', other.csrf]) {
      const result = await anonymous.info(tokens.invite, { csrf })
      assert.equal(result.response.status, 403); assert.equal(result.payload.errors.auth, 'csrf')
      assert.equal((await anonymous.request('employee-password', { method: 'POST', body: { token: tokens.invite, password: 'Good@123', password_confirmation: 'Good@123' }, csrf })).response.status, 403)
    }
    for (const [route, method] of [['employee-password-info', 'GET'], ['employee-password-info', 'PUT'], ['employee-password', 'PUT'], ['employee-password', 'DELETE']]) assert.equal((await anonymous.request(route, { method })).response.status, 405)
    assert.equal((await anonymous.info(tokens.invite, { headers: { Origin: 'https://attacker.example' } })).response.status, 403)
    assert.equal((await anonymous.request('employee-password', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173' } })).response.status, 204)
  })
  await t.test('invitation is atomic, single use, cannot target a forged tenant, and does not log in', async () => {
    assert.equal((await anonymous.save(tokens.invite, 'NewFixture@123', { employee_id: 201, company_id: 4, role: 'admin' })).response.status, 200)
    const row = inspect()
    assert.equal(row.candidate_valid, true); assert.equal(row.token_cleared, true); assert.equal(row.expiry_cleared, true); assert.equal(row.last_login, null)
    assert.equal(inspect('beta').old_valid, true); assert.equal(inspect('beta').candidate_valid, false)
    assertInvalid(await anonymous.info(tokens.invite)); assertInvalid(await anonymous.save(tokens.invite))
    assert.equal((await anonymous.request('session')).payload.data.authenticated, false)
    const login = await anonymous.request('login', { method: 'POST', body: { company_code: 'pw-alpha', username: 'shared@password.example.test', password: 'NewFixture@123' } })
    assert.equal(login.response.status, 200); assert.equal(login.payload.data.identity.id, 101)
    reset()
  })
  await t.test('reset retains old login until save, then only the new password authenticates', async () => {
    const account = client(); await account.request('session')
    const login = (password) => account.request('login', { method: 'POST', body: { company_code: 'pw-alpha', username: 'reset@password.example.test', password } })
    assert.equal((await login('FixtureOld@123')).response.status, 200)
    assert.equal((await account.info(tokens.reset)).response.status, 200)
    assert.equal(inspect('reset').old_valid, true)
    assert.equal((await account.save(tokens.reset)).response.status, 200)
    assert.equal(inspect('reset').old_valid, false); assert.equal(inspect('reset').candidate_valid, true)
    assert.equal((await login('FixtureOld@123')).response.status, 401)
    assert.equal((await login('NewFixture@123')).response.status, 200)
    reset()
  })
  for (const mutation of ['expire', 'resign', 'replace']) await t.test(`${mutation} between info and save prevents the update`, async () => {
    assert.equal((await anonymous.info(tokens.invite)).response.status, 200)
    fixture(mutation)
    assertInvalid(await anonymous.save(tokens.invite))
    assert.equal(inspect().has_password, false)
    reset()
  })
  for (const [username, company, role] of [['admin', '', 'admin'], ['hr3@password.example.test', '', 'hr'], ['reset@password.example.test', 'pw-alpha', 'employee']]) await t.test(`existing ${role} identity and session ID are preserved`, async () => {
    const account = client(); await account.request('session')
    const before = await account.request('login', { method: 'POST', body: { username, company_code: company, password: role === 'admin' ? 'Demo@123' : 'FixtureOld@123' } })
    assert.equal(before.response.status, 200)
    const cookie = account.cookie
    await account.request('employee-password')
    assert.equal((await account.save(tokens.invite)).response.status, 200)
    const after = await account.request('session')
    assert.equal(account.cookie, cookie); assert.deepEqual(after.payload.data.identity, before.payload.data.identity)
    assert.equal(after.payload.data.csrf_token, before.payload.data.csrf_token)
    reset()
  })
  await t.test('No13 permits working employee with locked HR, while employee login remains blocked', async () => {
    const hr = client(); await hr.request('session')
    const before = await hr.request('login', { method: 'POST', body: { username: 'hr3@password.example.test', password: 'FixtureOld@123' } })
    assert.equal(before.response.status, 200)
    const cookie = hr.cookie
    fixture('hr-lock')
    assert.equal((await hr.request('employee-password')).response.status, 200)
    assert.equal((await anonymous.info(tokens.invite)).response.status, 200)
    assert.equal((await hr.save(tokens.invite)).response.status, 200)
    assert.equal(hr.cookie, cookie)
    const result = await anonymous.request('login', { method: 'POST', body: { company_code: 'pw-alpha', username: 'shared@password.example.test', password: 'NewFixture@123' } })
    assert.equal(result.response.status, 401)
    reset()
    assert.deepEqual((await hr.request('session')).payload.data.identity, before.payload.data.identity)
  })
  await t.test('two PHP workers consume one token at most once', async () => {
    const a = client(bases[0]), b = client(bases[1])
    await Promise.all([a.request('employee-password'), b.request('employee-password')])
    const results = await Promise.all([a.save(tokens.invite, 'ConcurrentA123'), b.save(tokens.invite, 'ConcurrentB123')])
    assert.deepEqual(results.map((r) => r.response.status).sort(), [200, 404])
    const winner = results[0].response.status === 200 ? 'ConcurrentA123' : 'ConcurrentB123'
    assert.equal(inspect('invite', winner).candidate_valid, true)
    assert.equal(inspect().token_cleared, true); assert.equal(inspect().expiry_cleared, true)
    reset()
  })
  for (const mutation of ['replace', 'expire', 'resign']) await t.test(`${mutation} committed while password UPDATE waits on row lock is rechecked`, async () => {
    await passwordRace({ php, env, mutation, save: () => anonymous.save(tokens.invite), settle: idle, reset,
      verify(result) {
        assertInvalid(result)
        assert.equal(inspect().has_password, false)
        assert.equal(inspect('reset').old_valid, true)
        assert.equal(inspect('beta').old_valid, true)
      },
    })
  })
  for (const fault of ['observation-timeout', 'assertion', 'request-rejection', 'early-exit', 'unexpected-exit', 'readiness-timeout']) {
    await t.test(`race cleanup isolates fixtures after ${fault}`, async () => {
      const original = new Error('Deliberate race assertion failure.')
      let savingFinished = false
      const save = async () => {
        try {
          if (fault === 'request-rejection') {
            const controller = new AbortController(); controller.abort(original)
            return await anonymous.request('employee-password', { method: 'POST', body: { token: tokens.invite }, signal: controller.signal })
          }
          return await anonymous.save(tokens.invite)
        } finally { savingFinished = true }
      }
      await assert.rejects(passwordRace({ php, env, mutation: fault === 'early-exit' ? 'unknown' : 'replace', save, settle: idle, reset,
        ...(fault === 'observation-timeout' ? { waitTimeout: 0 } : {}),
        ...(fault === 'readiness-timeout' ? { readyTimeout: 0 } : {}),
        onBlocked({ pid }) {
          if (fault === 'assertion') throw original
          if (fault === 'unexpected-exit') process.kill(pid, 'SIGKILL')
        },
      }), (error) => {
        if (fault === 'assertion' || fault === 'request-rejection') assert.equal(error, original, 'original failure is preserved')
        return true
      })
      if (!['early-exit', 'readiness-timeout'].includes(fault)) assert.equal(savingFinished, true, 'pending save settled before fixture reset')
      assert.equal(inspect().has_password, false, 'cleanup restored the invitation before returning the failure')
      assert.equal(inspect('reset').old_valid, true)
      assert.equal(inspect('beta').old_valid, true)
      assert.equal((await anonymous.info(tokens.invite)).response.status, 200)
    })
  }
  await t.test('duplicate tokens fail closed rather than modifying two tenants', async () => {
    fixture('duplicate', { token: tokens.invite })
    assertInvalid(await anonymous.info(tokens.invite)); assertInvalid(await anonymous.save(tokens.invite))
    assert.equal(inspect().has_password, false); assert.equal(inspect('beta').old_valid, true)
    reset()
  })
  await t.test('valid 8/32-character passwords include full Unicode without bcrypt truncation', async () => {
    for (const password of ['Abcdefg1', 'a'.repeat(31) + '1', 'ậ'.repeat(30) + 'a1']) {
      assert.equal((await anonymous.save(tokens.invite, password)).response.status, 200)
      assert.equal(inspect('invite', password).candidate_valid, true)
      assert.equal(inspect('invite', password.slice(0, -1) + '2').candidate_valid, false)
      reset()
    }
  })
  await t.test('database outage is retryable 503 and never an invalid-link verdict', async () => {
    const account = client(bases[2]); await account.request('employee-password')
    for (const result of [await account.info(tokens.invite), await account.save(tokens.invite)]) {
      assert.equal(result.response.status, 503); assert.deepEqual(result.payload.errors, {})
      assert.doesNotMatch(JSON.stringify(result.payload), /SQLSTATE|PDOException|Stack trace|password_token/)
    }
  })
  await t.test('application/access logs never contain POST token, passwords or SQL parameters', () => {
    const log = readFileSync(logPath, 'utf8')
    for (const value of [...Object.values(tokens), 'NewFixture@123', 'ConcurrentA123', 'ConcurrentB123']) assert.equal(log.includes(value), false)
  })
})
