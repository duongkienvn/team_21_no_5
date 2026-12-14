import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync, execFile } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, openSync, closeSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

test('HR forgot-password requests with isolated MySQL, native sessions and real HTTP', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_NAME: 'hrm_forgot_test_' + randomBytes(6).toString('hex') }
  const fixturePath = 'tests/hr-forgot-password-fixture.php'
  const fixture = (mode, input = {}) => JSON.parse(execFileSync(php, [fixturePath, mode], { env, input: JSON.stringify(input), encoding: 'utf8', timeout: 10000 }))
  const probe = (input) => new Promise((accept, reject) => {
    const child = execFile(php, [fixturePath, 'waiting'], { env, encoding: 'utf8', timeout: 3000 }, (error, stdout) => {
      if (error) reject(new Error('Lock observer failed.'))
      else { try { accept(JSON.parse(stdout)) } catch { reject(new Error('Invalid lock observer response.')) } }
    })
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify(input) + '\n')
  })
  function bounded(promise, ms) {
    let timer
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Owned test operation timed out.')), ms) })]).finally(() => clearTimeout(timer))
  }
  fixture('create')
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/hr-forgot-'))
  const logPath = resolve(directory, 'http.log'), log = openSync(logPath, 'a')
  const servers = [], bases = [], pending = new Set()
  let smtpConnections = 0
  const smtp = createServer((socket) => { smtpConnections++; socket.end('421 SMTP is not part of No1\r\n') })
  await new Promise((r) => smtp.listen(0, '127.0.0.1', r))
  t.after(async () => {
    await Promise.all(servers.map(async (server) => {
      if (server.exitCode !== null || server.signalCode !== null) return
      const exited = new Promise((r) => server.once('close', r))
      server.kill()
      try { await bounded(exited, 3000) } catch { server.kill('SIGKILL'); await bounded(exited, 2000) }
    }))
    await new Promise((r) => smtp.close(r)); closeSync(log)
  })
  for (let n = 0; n < 3; n++) {
    const reservation = createServer(); await new Promise((r) => reservation.listen(0, '127.0.0.1', r))
    const port = reservation.address().port; await new Promise((r) => reservation.close(r))
    servers.push(spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env: { ...env, ...(n === 2 ? { DB_PORT: '1' } : {}), SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_USERNAME: 'forgot-smtp-user', SMTP_PASSWORD: 'forgot-smtp-private', MAIL_FROM_ADDRESS: 'sender@example.test', SMTP_TIMEOUT: '1' }, stdio: ['ignore', log, log], windowsHide: true,
    }))
    bases.push(`http://127.0.0.1:${port}/index.php?route=`)
  }
  const idle = async (base) => { const r = await fetch(base + 'hr-forgot-password', { signal: AbortSignal.timeout(5000) }); assert.equal(r.status, 200); await r.arrayBuffer() }
  for (const base of bases) {
    let ready = false
    const deadline = performance.now() + 10000
    while (performance.now() < deadline) { try { await idle(base); ready = true; break } catch { await delay(50) } }
    assert.ok(ready, 'owned PHP server is ready')
  }
  t.afterEach(async () => {
    await Promise.allSettled([...pending]); await Promise.all(bases.slice(0, 2).map(idle)); fixture('reset')
  })
  const client = (base = bases[0]) => ({
    cookie: '', csrf: '',
    request(route = 'hr-forgot-password', { method = 'GET', body, raw, csrf = this.csrf, headers = {} } = {}) {
      const work = (async () => {
        const response = await fetch(base + route, { method, signal: AbortSignal.timeout(15000), headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) })
        const cookie = response.headers.get('set-cookie'); if (cookie) this.cookie = cookie.split(';')[0]
        const payload = response.status === 204 ? null : await response.json()
        if (payload?.data?.csrf_token) this.csrf = payload.data.csrf_token
        return { response, payload }
      })()
      pending.add(work); work.then(() => pending.delete(work), () => pending.delete(work)); return work
    },
    post(email, fields = {}) { return this.request('hr-forgot-password', { method: 'POST', body: { email, ...fields } }) },
  })
  const fresh = async (base) => { const c = client(base); await c.request(); return c }
  const session = (c, mode = 'session', extra = {}) => fixture(mode, { directory, id: c.cookie.split('=')[1], ...extra })
  const snapshot = () => fixture('inspect')
  const records = ({ database_time, ...data }) => data
  const success = { success: true, code: 200, message: 'Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.', data: null, errors: {} }
  const successful = ({ response, payload }) => { assert.equal(response.status, 200); assert.deepEqual(payload, success) }

  await t.test('public bootstrap has no identity, no-store/no-referrer and consumes no attempts', async () => {
    const c = client(), { response, payload } = await c.request()
    assert.equal(response.status, 200); assert.deepEqual(Object.keys(payload.data), ['csrf_token'])
    assert.match(c.csrf, /^[a-f0-9]{64}$/); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    await c.request(); assert.deepEqual(session(c).attempts, [])
    assert.equal((await c.request('session')).payload.data.authenticated, false)
  })
  for (const [email, changedId] of [['shared@hr.test', 1], ['pending@hr.test', 2], ['inactive@hr.test', null], ['locked@hr.test', null], ['unknown@hr.test', null], ['admin@hr.test', null], ['employee@hr.test', null]]) {
    await t.test(`same public success for ${email}, with only eligible HR updated`, async () => {
      const c = await fresh(), before = snapshot()
      const result = await c.post(email); successful(result)
      const after = snapshot()
      assert.equal(after.admins, before.admins); assert.equal(after.employees, before.employees); assert.equal(after.users.length, 4)
      for (const user of after.users) {
        const old = before.users.find((row) => row.id === user.id)
        if (user.id === changedId) {
          assert.equal(user.reset_requested, 1); assert.ok(user.reset_requested_at >= before.database_time && user.reset_requested_at <= after.database_time)
          assert.equal(user.protected, old.protected)
        } else assert.deepEqual(user, old)
      }
      assert.equal((await c.request('session')).payload.data.authenticated, false)
    })
  }
  await t.test('repeated requests keep one flag and the same account count', async () => {
    const c = await fresh()
    successful(await c.post('pending@hr.test')); const first = snapshot()
    successful(await c.post('pending@hr.test')); const second = snapshot()
    assert.equal(second.users[1].reset_requested, 1); assert.equal(second.users[1].protected, first.users[1].protected)
    assert.ok(second.users[1].reset_requested_at >= first.users[1].reset_requested_at); assert.equal(second.users.length, first.users.length)
  })
  await t.test('ASCII surrounding whitespace and case preserve login lookup conventions; forged IDs are ignored', async () => {
    const c = await fresh(); successful(await c.post(' \tSHARED@HR.TEST\r\n', { company_id: 4, user_id: 4, role: 'admin' }))
    const rows = snapshot().users; assert.equal(rows[0].reset_requested, 1); assert.equal(rows[3].reset_requested, 0)
  })
  await t.test('normalized email accepts exactly 100 characters and rejects 101', async () => {
    const c = await fresh(), before = records(snapshot())
    const email = 'a'.repeat(64) + '@' + 'b'.repeat(30) + '.test'
    assert.equal(email.length, 100); successful(await c.post(' \t' + email + '\r\n'))
    const invalid = await c.post(email.replace('.test', 'b.test'))
    assert.equal(invalid.response.status, 422); assert.equal(invalid.payload.errors.email, 'Email không đúng định dạng.')
    assert.deepEqual(records(snapshot()), before)
  })
  for (const [index, email] of [undefined, '', '   ', 'invalid', 'a@', 'a'.repeat(101) + '@hr.test', [], {}, 123, null, "' OR 1=1 --", 'shared@hr.test\0'].entries()) {
    await t.test(`email validation ${index} rejects malformed input without DB changes`, async () => {
      const c = await fresh(), before = records(snapshot()), { response, payload } = await c.post(email)
      assert.equal(response.status, 422)
      assert.equal(payload.errors.email, [undefined, '', '   ', null].includes(email) ? 'Hãy nhập email.' : 'Email không đúng định dạng.')
      assert.deepEqual(records(snapshot()), before); assert.equal(session(c).attempts.length, 1)
    })
  }
  await t.test('five validation/malformed-body failures consume quota, sixth is rate-limited', async () => {
    const c = await fresh()
    for (const [raw, headers, expected] of [['[]', {}, 400], ['{', {}, 400], ['null', {}, 400], ['{}', { 'Content-Type': 'text/plain' }, 415], ['x'.repeat(1048577), {}, 413]]) {
      assert.equal((await c.request('hr-forgot-password', { method: 'POST', raw, headers })).response.status, expected)
    }
    assert.equal((await c.post('shared@hr.test')).response.status, 429); assert.equal(session(c).attempts.length, 5)
    assert.equal(snapshot().users[0].reset_requested, 0)
  })
  await t.test('first five attempts work; sixth and changing emails cannot bypass session quota', async () => {
    const c = await fresh()
    for (let n = 0; n < 5; n++) successful(await c.post(`unknown${n}@hr.test`))
    const { response, payload } = await c.post('shared@hr.test', { now: 9999999999 })
    assert.equal(response.status, 429); assert.equal(payload.message, 'Vui lòng thử lại sau.'); assert.equal(payload.data, null)
    assert.ok(payload.errors.retry_after >= 1 && payload.errors.retry_after <= 600)
    assert.equal(Number(response.headers.get('retry-after')), payload.errors.retry_after)
    assert.equal(session(c).attempts.length, 5)
    const other = await fresh(); successful(await other.post('shared@hr.test'))
  })
  await t.test('expired windows and stale session state become eligible without public clock overrides', async () => {
    const c = await fresh()
    session(c, 'set-rate', { attempts: Array(5).fill(Math.floor(Date.now() / 1000) - 601) })
    successful(await c.post('shared@hr.test')); assert.equal(session(c).attempts.length, 1)
    session(c, 'set-rate', { attempts: 'stale' }); successful(await c.post('shared@hr.test')); assert.equal(session(c).attempts.length, 1)
  })
  await t.test('concurrent requests through two workers cannot exceed five attempts in one session', async () => {
    const a = await fresh(), b = client(bases[1]); b.cookie = a.cookie; b.csrf = a.csrf
    const results = await Promise.all(Array.from({ length: 8 }, (_, n) => (n % 2 ? a : b).post(`unknown${n}@hr.test`)))
    assert.deepEqual(results.map((r) => r.response.status).sort(), [200,200,200,200,200,429,429,429]); assert.equal(session(a).attempts.length, 5)
  })
  await t.test('CSRF, methods and CORS reject before rate-limit reservation', async () => {
    const c = await fresh(), other = await fresh()
    for (const csrf of ['', 'wrong', other.csrf]) {
      const r = await c.request('hr-forgot-password', { method: 'POST', body: { email: 'shared@hr.test' }, csrf })
      assert.equal(r.response.status, 403); assert.equal(r.payload.errors.auth, 'csrf')
    }
    for (const method of ['PUT', 'DELETE']) assert.equal((await c.request('hr-forgot-password', { method })).response.status, 405)
    assert.equal((await c.request('hr-forgot-password', { method: 'POST', body: {}, headers: { Origin: 'https://attacker.example' } })).response.status, 403)
    assert.equal((await c.request('hr-forgot-password', { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173' } })).response.status, 204)
    assert.deepEqual(session(c).attempts, []); successful(await c.post('shared@hr.test'))
  })
  for (const [username, company, role] of [['shared@hr.test', '', 'hr'], ['admin@hr.test', '', 'admin'], ['employee@hr.test', 'forgot-1', 'employee']]) await t.test(`existing ${role} identity, cookie and CSRF remain unchanged`, async () => {
    const c = await fresh(); const login = await c.request('login', { method: 'POST', body: { username, company_code: company, password: 'ForgotFixture@123' } })
    assert.equal(login.response.status, 200); assert.equal(login.payload.data.role, role)
    const cookie = c.cookie, csrf = c.csrf
    await c.request(); successful(await c.post('pending@hr.test'))
    const after = await c.request('session'); assert.deepEqual(after.payload.data.identity, login.payload.data.identity)
    assert.equal(c.cookie, cookie); assert.equal(c.csrf, csrf); assert.equal(session(c).attempts.length, 1)
  })
  await t.test('old HR password still logs in after request and account-type collisions affect only users', async () => {
    const c = await fresh(), before = snapshot(); successful(await c.post('shared@hr.test'))
    const after = snapshot(); assert.equal(after.admins, before.admins); assert.equal(after.employees, before.employees)
    assert.equal(after.users[0].protected, before.users[0].protected)
    const login = await c.request('login', { method: 'POST', body: { username: 'shared@hr.test', password: 'ForgotFixture@123' } })
    assert.equal(login.response.status, 200); assert.equal(login.payload.data.role, 'hr')
  })
  await t.test('status locked while HTTP UPDATE waits prevents recording a reset request', async () => {
    const c = await fresh()
    const locker = spawn(php, [fixturePath, 'lock-status'], { env, stdio: ['pipe','pipe','pipe'], windowsHide: true, timeout: 15000, killSignal: 'SIGKILL' })
    locker.stdin.on('error', () => {}); locker.stderr.resume()
    const exited = new Promise((r) => locker.once('close', r))
    const ready = new Promise((accept, reject) => {
      let buffer = ''
      locker.stdout.on('data', (data) => { buffer += data.toString(); if (buffer.includes('\n')) { try { accept(JSON.parse(buffer.split('\n')[0])) } catch { reject(new Error('Invalid fixture readiness.')) } } })
      locker.once('error', () => reject(new Error('Fixture process failed.'))); locker.once('close', () => reject(new Error('Fixture exited before readiness.')))
    })
    locker.stdin.write('{}\n')
    let saving, failure, commit = false
    try {
      const lock = await bounded(ready, 4000)
      saving = c.post('shared@hr.test').then((value) => ({ value }), (error) => ({ error }))
      const deadline = performance.now() + 5000; let waiting = false
      while (performance.now() < deadline) { if ((await probe({ connection_id: lock.connection_id })).waiting) { waiting = true; break } await delay(25) }
      assert.ok(waiting, 'actual HTTP UPDATE waits on the intended users row'); commit = true
    } catch (error) { failure = error }
    finally {
      if (!locker.stdin.destroyed) locker.stdin.end(commit ? 'release\n' : 'rollback\n')
      try { await bounded(exited, 4000) } catch (error) { locker.kill('SIGKILL'); await bounded(exited, 2000); failure ??= error }
      if (saving) { const outcome = await bounded(saving, 16000); failure ??= outcome.error; if (!failure) successful(outcome.value) }
      await idle(bases[0])
    }
    if (failure) throw failure
    const row = snapshot().users[0]; assert.equal(row.status, 2); assert.equal(row.reset_requested, 0); assert.equal(row.reset_requested_at, null)
  })
  await t.test('DB outage returns generic 503, consumes an attempt and does not falsely acknowledge success', async () => {
    const c = await fresh(bases[2]), r = await c.post('shared@hr.test')
    assert.equal(r.response.status, 503); assert.deepEqual(r.payload.errors, {}); assert.equal(r.payload.data, null)
    assert.equal(session(c).attempts.length, 1); assert.doesNotMatch(JSON.stringify(r.payload), /SQLSTATE|PDOException|Stack trace/)
  })
  await t.test('no SMTP connection and no sensitive request bodies appear in logs', () => {
    assert.equal(smtpConnections, 0)
    const text = readFileSync(logPath, 'utf8')
    for (const value of ['shared@hr.test', 'ForgotFixture@123', 'forgot-smtp-private', 'activation_token']) assert.equal(text.includes(value), false)
  })
})
