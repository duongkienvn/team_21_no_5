import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { profileDeadline, profileForm } from './hr-profile-harness.mjs'
import { passwordChangeHarness } from './hr-password-change-harness.mjs'

const values = (current_password = 'Demo@123', new_password = 'ChangedPass9', confirm_password = new_password) =>
  ({ current_password, new_password, confirm_password })

test('No5 HR password change: current credentials, native sessions and concurrent transactions', { timeout: 120000 }, async (t) => {
  const h = await passwordChangeHarness()
  t.after(() => h.cleanup())
  const php = process.env.PHP_BIN || 'php'
  const run = (mode, input = {}) => execFileSync(php, ['tests/hr-password-change-fixture.php', mode], {
    env: h.env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 15000, windowsHide: true,
  })
  const inspect = (password = 'Demo@123') => JSON.parse(run('inspect', { password }))
  const clearRate = (call) => run('clear-rate', { directory: h.directory, id: call.sessionId() })
  const hr = await h.login(h.base)
  const secondBase = await h.serve()
  const second = await h.login(secondBase)
  const tenantB = await h.login(secondBase, 'hr@codewave.test')
  const admin = await h.login(h.base, 'admin')
  const employee = await h.login(h.base, 'employee01@example.test', 'technova')
  const guest = h.client(h.base); await guest('session')
  const route = 'hr-password-change'

  for (const [label, input, field, message] of [
    ['missing current', { ...values(), current_password: '' }, 'current_password', 'Hãy nhập mật khẩu hiện tại.'],
    ['wrong current', values('WrongPass9'), 'current_password', 'Mật khẩu hiện tại không đúng.'],
    ['missing new', values('Demo@123', ''), 'new_password', 'Hãy nhập mật khẩu mới.'],
    ['7 characters', values('Demo@123', 'Abcdef1'), 'new_password', 'Mật khẩu từ 8 đến 32 ký tự.'],
    ['33 characters', values('Demo@123', 'ắ'.repeat(32) + '1'), 'new_password', 'Mật khẩu từ 8 đến 32 ký tự.'],
    ['no letter', values('Demo@123', '12345678'), 'new_password', 'Mật khẩu phải có cả chữ và số.'],
    ['no digit', values('Demo@123', 'abcdefgh'), 'new_password', 'Mật khẩu phải có cả chữ và số.'],
    ['same password', values('Demo@123', 'Demo@123'), 'new_password', 'Mật khẩu mới phải khác mật khẩu hiện tại.'],
    ['missing confirmation', values('Demo@123', 'ChangedPass9', ''), 'confirm_password', 'Hãy nhập lại mật khẩu mới.'],
    ['mismatched confirmation', values('Demo@123', 'ChangedPass9', 'Different9'), 'confirm_password', 'Mật khẩu nhập lại không khớp.'],
    ['array', { ...values(), current_password: [] }, 'current_password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    ['null', { ...values(), confirm_password: null }, 'confirm_password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    ['object', { ...values(), new_password: {} }, 'new_password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    ['NUL', values('Demo@123', 'Abcde\0f9'), 'new_password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
    ['oversized current', values('x'.repeat(4097)), 'current_password', 'Giá trị phải là chuỗi văn bản hợp lệ.'],
  ]) await t.test(`validation: ${label}`, async () => {
    clearRate(hr)
    const before = inspect(), oldId = hr.sessionId()
    const response = await hr(route, input)
    assert.equal(response.code, 422); assert.equal(response.errors[field], message)
    assert.deepEqual(inspect(), before)
    assert.ok(hr.sessionId() === oldId, 'failed validation never rotates the session')
  })
  for (const [label, call] of [['anonymous', guest], ['Admin', admin], ['Employee', employee]]) {
    await t.test(`${label} cannot use HR password endpoint`, async () => {
      const before = inspect()
      assert.equal((await call(route, values())).code, 403)
      assert.deepEqual(inspect(), before)
    })
  }
  await t.test('method, JSON/UTF-8/content type, CSRF and all forged identity fields rejected', async () => {
    const before = inspect()
    assert.equal((await hr(route)).code, 405)
    assert.equal((await hr(route, values(), { headers: { 'X-CSRF-Token': '' } })).errors.auth, 'csrf')
    for (const [body, options, code] of [
      [Buffer.from('{"current_password":"\xff"}', 'latin1'), { raw: true }, 400],
      ['{', { raw: true }, 400], ['[]', { raw: true }, 400],
      ['password=x', { raw: true, headers: { 'Content-Type': 'text/plain' } }, 415],
    ]) { clearRate(hr); assert.equal((await hr(route, body, options)).code, code) }
    for (const field of ['id', 'company_id', 'role', 'email', 'status', 'password', 'hash', 'reset_requested']) {
      clearRate(hr)
      assert.equal((await hr(route, { ...values(), [field]: '2' })).code, 422)
    }
    clearRate(hr)
    assert.equal((await hr(route + '&id=2', values())).code, 422)
    assert.deepEqual(inspect(), before)
  })
  await t.test('session rate limit is isolated from forgot-password and blocks repeated attempts', async () => {
    clearRate(hr)
    const before = inspect()
    for (let attempt = 0; attempt < 5; attempt++) assert.equal((await hr(route, values('WrongPass9'))).code, 422)
    const blocked = await hr(route, values())
    assert.equal(blocked.code, 429); assert.equal(blocked.errors.rate_limit, 'hr_password_change')
    assert.ok(blocked.errors.retry_after > 0)
    assert.equal((await hr('hr-forgot-password', { email: 'missing@example.test' })).code, 200)
    assert.deepEqual(inspect(), before); clearRate(hr)
  })
  for (const [label, password, algorithm] of [
    ['8 characters from bcrypt', 'Abcdef12', 'bcrypt'],
    ['32 Unicode characters from Argon2id', 'ắ'.repeat(31) + '9', 'argon2id'],
    ['32 four-byte Unicode code points', '😀'.repeat(30) + 'A9', 'bcrypt'],
    ['exact spaces preserved', ' Abcde12 ', 'bcrypt'],
  ]) await t.test(`success: ${label}`, async () => {
    run('seed', { algorithm })
    const call = await h.login(h.base)
    const previous = (await call('session')).data, oldId = call.sessionId(), before = inspect()
    const result = await call(route, values('Demo@123', password))
    assert.equal(result.code, 200); assert.equal(result.message, 'Đã đổi mật khẩu.')
    assert.ok(call.sessionId() !== oldId, 'native session ID rotates')
    assert.ok(!existsSync(join(h.directory, 'sess_' + oldId)), 'old session file deleted')
    assert.ok(result.data.logged_in_at === previous.logged_in_at)
    assert.ok(result.data.csrf_token === previous.csrf_token)
    assert.ok(JSON.stringify(result.data.identity) === JSON.stringify(previous.identity))
    const current = inspect(password)
    assert.equal(current[0].matches, true); assert.equal(current[0].algorithm, 'argon2id')
    assert.equal(inspect()[0].matches, false)
    assert.deepEqual(current.map((row) => row.protected_digest), before.map((row) => row.protected_digest))
    assert.equal((await call('hr-profile-update', { name: previous.identity.name })).code, 200)
    assert.equal((await second('hr-profile')).code, 200, 'other authenticated devices retain existing session policy')
    const oldSession = h.client(h.base)
    assert.equal((await oldSession('hr-profile', undefined, { headers: { Cookie: 'hrm_session=' + oldId } })).code, 403)
    const login = h.client(h.base); await login('session')
    assert.equal((await login('login', { username: 'hr@technova.test', password: 'Demo@123' })).code, 401)
    assert.equal((await login('login', { username: 'hr@technova.test', password })).code, 200)
    const { csrf_token, ...safe } = result.data
    assert.doesNotMatch(JSON.stringify(safe), /password|hash|token|secret/i)
    assert.ok(!h.logs().includes(csrf_token))
  })
  await t.test('rollback keeps exact hash/session; confirmed failure permits an explicit retry', async () => {
    run('seed'); const call = await h.login(h.base)
    const before = inspect(), oldId = call.sessionId()
    h.run('trigger')
    try {
      const failed = await call(route, values())
      assert.equal(failed.code, 503); assert.equal(failed.errors.reason, 'password_change_unavailable')
      assert.deepEqual(inspect(), before); assert.ok(call.sessionId() === oldId)
    } finally { h.run('untrigger') }
    assert.equal((await call(route, values())).code, 200)
  })
  for (const fault of ['commit-before', 'commit-after', 'rollback']) await t.test(`${fault}: uncertain outcome, no credential replay`, async () => {
    run('seed'); const call = await h.login(await h.serve(fault))
    const before = inspect(), oldId = call.sessionId()
    if (fault === 'rollback') h.run('trigger')
    try {
      const failed = await call(route, values())
      assert.equal(failed.code, 503); assert.equal(failed.errors.reason, 'outcome_unknown')
      assert.ok(call.sessionId() === oldId)
      if (fault === 'commit-after') assert.equal(inspect('ChangedPass9')[0].matches, true)
      else assert.deepEqual(inspect(), before)
    } finally { if (fault === 'rollback') h.run('untrigger') }
  })
  for (const fault of ['session-regenerate', 'session-write']) await t.test(`${fault}: committed hash preserved, browser session invalidated`, async () => {
    run('seed'); const call = await h.login(await h.serve(fault))
    const oldId = call.sessionId()
    const failed = await call(route, values())
    assert.equal(failed.code, 403); assert.equal(failed.errors.reason, 'password_session_failed')
    assert.equal(inspect('ChangedPass9')[0].matches, true)
    assert.equal((await call('hr-profile')).code, 403)
    const oldSession = h.client(h.base)
    assert.equal((await oldSession('hr-profile', undefined, { headers: { Cookie: 'hrm_session=' + oldId } })).code, 403)
  })
  await t.test('revocation immediately after commit returns invalid session without undoing the new credential', async () => {
    run('seed'); const call = await h.login(await h.serve('lock-after'))
    const result = await call(route, values())
    assert.equal(result.errors.auth, 'invalid_session')
    assert.equal(inspect('ChangedPass9')[0].matches, true)
    assert.equal((await call('hr-profile')).code, 403)
  })
  await t.test('two sessions with same current password serialize; exactly one changes credentials', async () => {
    run('seed'); clearRate(hr); clearRate(second)
    const release = await h.holder()
    const first = hr(route, values('Demo@123', 'ConcurrentA9'))
    const other = second(route, values('Demo@123', 'ConcurrentB9'))
    await release.wait(2); await release()
    const results = await Promise.all([first, other])
    assert.deepEqual(results.map((r) => r.code).sort(), [200, 422])
    assert.ok(inspect('ConcurrentA9')[0].matches !== inspect('ConcurrentB9')[0].matches)
  })
  await t.test('actual Admin reset wins row lock; stale current password cannot overwrite reset', async () => {
    run('seed'); const call = await h.login(h.base)
    const child = spawn(php, ['tests/hr-password-change-fixture.php', 'admin-reset'], {
      env: h.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], timeout: 14000,
    })
    const closed = once(child, 'close'); closed.catch(() => {}); child.stderr.resume()
    child.stdin.on('error', () => {}); child.stdin.write('{}\n')
    try {
      const [bytes] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(5000) })
      const { owner } = JSON.parse(bytes.toString())
      const updating = call(route, values())
      const deadline = performance.now() + 5000
      while (JSON.parse(h.run('waiting', { owner })).count < 1) {
        if (performance.now() > deadline) throw new Error('Password writer did not wait on Admin reset')
        await delay(30)
      }
      child.stdin.end('commit\n'); assert.equal((await profileDeadline(closed))[0], 0)
      assert.equal((await updating).code, 422)
      assert.equal(inspect()[0].matches, false); assert.equal(inspect()[0].algorithm, 'bcrypt')
    } finally { if (child.exitCode === null) { child.kill(); await profileDeadline(closed) } }
  })
  await t.test('profile edit and password change on two sessions preserve both updates', async () => {
    run('seed'); const call = await h.login(h.base), other = await h.login(secondBase)
    const release = await h.holder()
    const password = call(route, values())
    const profile = other('hr-profile-update', profileForm('Concurrent profile'))
    await release.wait(2); await release()
    assert.deepEqual((await Promise.all([password, profile])).map((r) => r.code), [200, 200])
    assert.equal(inspect('ChangedPass9')[0].matches, true)
    assert.equal((await call('hr-profile')).data.identity.name, 'Concurrent profile')
    assert.equal((await tenantB('hr-profile')).data.identity.id, 2)
  })
  await t.test('inactive/locked/mismatched/deleted session and lock winning update cannot change password', async () => {
    for (const status of [0, 2]) {
      run('seed'); const call = await h.login(h.base)
      h.run('status', { status }); const before = inspect()
      assert.equal((await call(route, values())).errors.auth, 'invalid_session')
      assert.deepEqual(inspect(), before)
    }
    run('seed'); const corrupt = await h.login(h.base)
    h.run('corrupt-session', { directory: h.directory, id: corrupt.sessionId() })
    assert.equal((await corrupt(route, values())).errors.auth, 'invalid_session')
    for (const action of ['lock', 'delete']) {
      run('seed'); const call = await h.login(h.base), release = await h.holder()
      const update = call(route, values())
      await release.wait(); await release(action)
      assert.equal((await update).errors.auth, 'invalid_session')
    }
  })
  await t.test('logs contain no plaintext, hashes, or secret-bearing warning messages', () => {
    for (const secret of ['Demo@123', 'ChangedPass9', 'ConcurrentA9', 'ConcurrentB9', '$argon2id$', '$2y$'])
      assert.ok(!h.logs().includes(secret), 'fixture secret absent from PHP logs')
    assert.ok(!h.logs().includes('ID: '), 'native session failure does not expose session identifiers')
  })
})
