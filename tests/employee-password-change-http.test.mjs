import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { passwordChangeHarness } from './hr-password-change-harness.mjs'
import { profileDeadline } from './hr-profile-harness.mjs'

const route = 'employee-password-change'
const username = 'employee01@example.test'
const company = 'technova'
const oldPassword = 'Demo@123'
const newPassword = ' 😀'.repeat(15) + 'A9'
const values = (current_password = oldPassword, new_password = newPassword, confirm_password = new_password) =>
  ({ current_password, new_password, confirm_password })

test('No17 employee password change over HTTP', { timeout: 120000 }, async (t) => {
  const h = await passwordChangeHarness()
  t.after(() => h.cleanup())
  const php = process.env.PHP_BIN || 'php'
  const fixture = 'tests/employee-password-change-fixture.php'
  const run = (mode, input = {}, file = fixture) => execFileSync(php, [file, mode], {
    env: h.env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 15000, windowsHide: true,
  })
  const profile = (mode) => run(mode, {}, 'tests/employee-profile-fixture.php')
  const inspect = (password) => JSON.parse(run('inspect', { password }))
  const employee = (base = h.base) => h.login(base, username, company)
  const oldSession = (id) => h.client(h.base)('employee-profile', undefined, { headers: { Cookie: 'hrm_session=' + id } })
  const login = async (password, base = h.base) => {
    const call = h.client(base)
    await call('session')
    return call('login', { username, company_code: company, password })
  }
  async function whileLocked(requests, count, command = 'commit') {
    const child = spawn(php, [fixture, 'hold'], { env: h.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    child.stdin.on('error', () => {})
    child.stderr.resume()
    const closed = once(child, 'close')
    closed.catch(() => {})
    child.stdin.write('{}\n')
    try {
      const [bytes] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
      const owner = Number(bytes.toString().trim())
      assert.ok(owner > 0)
      const result = requests()
      result.catch(() => {})
      const deadline = performance.now() + 3500
      while (Number(run('waiting', { owner })) < count) {
        assert.ok(performance.now() < deadline, 'Expected employee row lock waits')
        await delay(30)
      }
      child.stdin.end(command + '\n')
      assert.equal((await profileDeadline(closed))[0], 0)
      return await result
    } finally {
      if (child.exitCode === null) { child.kill(); await profileDeadline(closed) }
    }
  }

  run('seed')
  await t.test('method, role, query/body allowlists, CSRF and malformed JSON are enforced', async () => {
    const before = inspect()
    for (const call of [h.client(h.base), await h.login(h.base), await h.login(h.base, 'admin')])
      assert.equal((await call(route, values())).code, 403)
    const call = await employee()
    assert.equal((await call(route)).code, 405)
    assert.equal((await call(route, values(), { headers: { 'X-CSRF-Token': '' } })).errors.auth, 'csrf')
    assert.equal((await call(route + '&company_id=2', values())).code, 422)
    assert.equal((await call(route, { ...values(), employee_id: 21, company_id: 2 })).code, 422)
    assert.equal((await call(route, 'x', { raw: true, headers: { 'Content-Type': 'text/plain' } })).code, 415)
    assert.equal((await call(route, '[]', { raw: true })).code, 400)
    assert.equal((await call(route, Buffer.from('{"current_password":"\xff"}', 'latin1'), { raw: true })).code, 400)
    assert.deepEqual(inspect(), before)
  })

  for (const [label, input, field] of [
    ['required', {}, 'current_password'],
    ['wrong current', values('Incorrect9'), 'current_password'],
    ['same password', values(oldPassword, oldPassword), 'new_password'],
    ['confirmation mismatch', values(oldPassword, newPassword, 'Mismatch9'), 'confirm_password'],
    ['weak', values(oldPassword, 'abcdefgh'), 'new_password'],
    ['too long', values(oldPassword, 'ắ'.repeat(32) + '9'), 'new_password'],
    ['byte limit', values('😀'.repeat(1025)), 'current_password'],
    ['array', { ...values(), current_password: [] }, 'current_password'],
    ['object', { ...values(), new_password: {} }, 'new_password'],
    ['NUL', values(oldPassword, 'Abcd\0ef9'), 'new_password'],
  ]) await t.test(label + ' returns a field error and preserves credentials', async () => {
    const call = await employee(), before = inspect(), id = call.sessionId()
    const result = await call(route, input)
    assert.equal(result.code, 422)
    assert.equal(typeof result.errors[field], 'string')
    assert.equal(call.sessionId() === id, true)
    assert.deepEqual(inspect(), before)
  })

  await t.test('sixth attempt in one session is throttled even with the correct credential', async () => {
    const call = await employee(), before = inspect()
    for (let i = 0; i < 5; i++) assert.equal((await call(route, values('Incorrect9'))).code, 422)
    const result = await call(route, values())
    assert.equal(result.code, 429)
    assert.equal(result.errors.rate_limit, 'employee_password_change')
    assert.ok(result.errors.retry_after > 0)
    assert.deepEqual(inspect(), before)
  })

  const secondBase = await h.serve()
  await t.test('bcrypt migrates to Argon2id, current cookie rotates, pending token stays usable', async () => {
    const call = await employee(), other = await employee(secondBase)
    const previous = (await call('session')).data
    const id = call.sessionId(), before = inspect()
    const result = await call(route, values())
    assert.equal(result.code, 200)
    assert.equal(result.message, 'Đã đổi mật khẩu.')
    assert.deepEqual(result.data, previous)
    assert.ok(call.sessionId() !== id)
    assert.equal((await oldSession(id)).code, 403)
    assert.equal((await call('employee-profile')).code, 200)
    assert.equal((await other('employee-profile')).code, 200)
    assert.equal((await login(oldPassword)).code, 401)
    assert.equal((await login(newPassword)).code, 200)
    const after = inspect(newPassword)
    assert.equal(before[0].algorithm, 'bcrypt')
    assert.equal(after[0].algorithm, 'argon2id')
    assert.equal(after[0].matches, true)
    assert.equal(after[0].protected, before[0].protected)
    assert.deepEqual(after[1], { ...before[1], matches: false })
    assert.doesNotMatch(JSON.stringify(result), /argon2id|password_token|password_hash|current_password/)
    assert.ok(!JSON.stringify(result).includes(newPassword) && !h.logs().includes(newPassword))
    const tokenClient = h.client(h.base)
    await tokenClient('employee-password')
    assert.equal((await tokenClient('employee-password', {
      token: 'f'.repeat(64), password: 'TokenReset9', password_confirmation: 'TokenReset9',
    })).code, 200)
    assert.equal((await login('TokenReset9')).code, 200)
  })

  await t.test('two native sessions wait on the employee row and only one password wins', async () => {
    run('seed')
    const first = await employee(), second = await employee(secondBase)
    const other = 'ConcurrentPass9'
    const results = await whileLocked(() => Promise.all([first(route, values()), second(route, values(oldPassword, other))]), 2)
    assert.deepEqual(results.map(({ code }) => code).sort(), [200, 422])
    assert.ok(inspect(newPassword)[0].matches !== inspect(other)[0].matches)
  })

  for (const action of ['resign', 'hr-inactive']) {
    await t.test(action + ' before or during row lock acquisition revokes employee authority', async () => {
      run('seed')
      const waiting = await employee(), invalid = await employee(secondBase)
      const before = inspect()[0].digest
      try {
        assert.equal((await whileLocked(() => waiting(route, values()), 1, action)).errors.auth, 'invalid_session')
        assert.equal((await invalid(route, values())).errors.auth, 'invalid_session')
        assert.equal((await waiting('employee-profile')).code, 403)
        assert.equal(inspect()[0].digest, before)
      } finally {
        profile(action === 'resign' ? 'restore' : 'hr-restore')
      }
    })
  }

  await t.test('confirmed rollback preserves credential and session and allows manual retry', async () => {
    run('seed')
    const call = await employee(), before = inspect(), id = call.sessionId()
    profile('trigger')
    try {
      const failed = await call(route, values())
      assert.equal(failed.code, 503)
      assert.equal(failed.errors.reason, 'password_change_unavailable')
      assert.deepEqual(inspect(), before)
      assert.equal(call.sessionId() === id, true)
    } finally { profile('untrigger') }
    assert.equal((await call(route, values())).code, 200)
  })

  for (const fault of ['commit-before', 'commit-after', 'rollback', 'session-regenerate', 'session-write']) {
    await t.test(fault + ' reports the correct recovery path', async () => {
      run('seed')
      const call = await employee(await h.serve(fault)), id = call.sessionId()
      const committed = fault === 'commit-after' || fault.startsWith('session-')
      if (fault === 'rollback') profile('trigger')
      try {
        const failed = await call(route, values())
        if (fault.startsWith('session-')) {
          assert.equal(failed.code, 403)
          assert.equal(failed.errors.reason, 'password_session_failed')
          assert.equal((await oldSession(id)).code, 403)
          assert.equal((await call('employee-profile')).code, 403)
        } else {
          assert.equal(failed.code, 503)
          assert.equal(failed.errors.reason, 'outcome_unknown')
          assert.equal(call.sessionId() === id, true)
        }
        assert.equal(inspect(newPassword)[0].matches, committed)
      } finally { if (fault === 'rollback') profile('untrigger') }
      assert.equal((await login(committed ? newPassword : oldPassword)).code, 200)
    })
  }
})
