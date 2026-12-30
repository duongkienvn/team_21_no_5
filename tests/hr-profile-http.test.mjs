import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { crc32 } from 'node:zlib'
import { profileForm, profileHarness } from './hr-profile-harness.mjs'

test('No5 HR profile: isolated native sessions, MySQL transactions and avatar lifecycle', { timeout: 120000 }, async (t) => {
  const h = await profileHarness()
  t.after(() => h.cleanup())
  const hr = await h.login(h.base)
  const secondBase = await h.serve()
  const otherSession = await h.login(secondBase)
  const tenantB = await h.login(secondBase, 'hr@codewave.test')
  const admin = await h.login(h.base, 'admin')
  const employee = await h.login(h.base, 'employee01@example.test', 'technova')
  const guest = h.client(h.base); await guest('session')
  const corrupt = await h.login(secondBase)
  const inspect = () => JSON.parse(h.run('inspect'))
  const initial = inspect()
  const original = (await hr('hr-profile')).data
  const sessionId = hr.sessionId()
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(2, 2));'])
  const images = Object.fromEntries(['jpeg', 'gif'].map((type) => [type,
    execFileSync(process.env.PHP_BIN || 'php', ['-r', `image${type}(imagecreatetruecolor(2, 2));`])]))
  const update = (name = 'Hồ sơ thử nghiệm', bytes, filename) => hr('hr-profile-update', profileForm(name, bytes, filename))

  await t.test('retrieval uses own session only, canonical safe metadata and no-store', async () => {
    assert.equal(original.identity.email, 'hr@technova.test')
    assert.equal((await tenantB('hr-profile')).data.identity.id, 2)
    const { csrf_token, ...safe } = original
    assert.match(csrf_token, /^[a-f0-9]{64}$/)
    assert.doesNotMatch(JSON.stringify(safe), /password|hash|token|secret/i)
    for (const route of ['hr-profile&id=2', 'hr-profile&company_id=2']) assert.equal((await hr(route)).code, 422)
  })
  for (const [label, call] of [['anonymous', guest], ['admin', admin], ['employee', employee]]) {
    await t.test(`${label} cannot read or write HR profile`, async () => {
      assert.equal((await call('hr-profile')).code, 403)
      assert.equal((await call('hr-profile-update', { name: 'Forged' })).code, 403)
    })
  }
  for (const [label, name, error] of [
    ['missing', undefined, 'Hãy nhập tên hiển thị.'], ['empty', '', 'Hãy nhập tên hiển thị.'],
    ['whitespace', ' \u2003 ', 'Hãy nhập tên hiển thị.'], ['array', [], 'Hãy nhập tên hiển thị.'],
    ['object', {}, 'Hãy nhập tên hiển thị.'], ['null', null, 'Hãy nhập tên hiển thị.'],
    ['control', 'A\nB', 'Hãy nhập tên hiển thị.'], ['NUL', 'A\0B', 'Hãy nhập tên hiển thị.'],
    ['51 Unicode', 'ắ'.repeat(51), 'Không nhập quá 50 ký tự.'],
  ]) await t.test(`name rejects ${label} without a write`, async () => {
    const response = await hr('hr-profile-update', { name })
    assert.equal(response.code, 422); assert.equal(response.errors.name, error)
    assert.deepEqual(inspect(), initial)
  })
  await t.test('invalid UTF-8, malformed JSON, content type, method and CSRF never write', async () => {
    assert.equal((await hr('hr-profile-update', Buffer.from('{"name":"\xff"}', 'latin1'), { raw: true })).code, 400)
    assert.equal((await hr('hr-profile-update', '{', { raw: true })).code, 400)
    assert.equal((await hr('hr-profile-update', 'name=x', { raw: true, headers: { 'Content-Type': 'text/plain' } })).code, 415)
    assert.equal((await hr('hr-profile-update', { name: 'Bad' }, { headers: { 'X-CSRF-Token': '' } })).errors.auth, 'csrf')
    assert.equal((await hr('hr-profile-update')).code, 405)
    assert.equal((await hr('hr-profile', { name: 'Bad' })).code, 405)
    assert.deepEqual(inspect(), initial)
  })
  await t.test('session with mismatched tenant is destroyed instead of granting access', async () => {
    h.run('corrupt-session', { directory: h.directory, id: corrupt.sessionId() })
    assert.equal((await corrupt('hr-profile')).errors.auth, 'invalid_session')
    assert.equal((await corrupt('hr-profile-update', { name: 'Invalid' })).errors.auth, 'unauthenticated')
    assert.deepEqual(inspect(), initial)
  })
  for (const field of ['id', 'company_id', 'email', 'role', 'status', 'activation_token', 'reset_requested', 'password', 'last_login', 'avatar']) {
    await t.test(`rejects mass assignment field ${field}`, async () => {
      assert.equal((await hr('hr-profile-update', { name: 'Forged', [field]: '2' })).code, 422)
      assert.deepEqual(inspect(), initial)
    })
  }
  await t.test('50 real Unicode characters, trim, no-op, session/header metadata and protected columns', async () => {
    const saved = await hr('hr-profile-update', { name: '  ' + '😀'.repeat(50) + '\u2003' })
    assert.equal(saved.code, 200); assert.equal(saved.message, 'Đã cập nhật hồ sơ.')
    assert.equal(saved.data.identity.name, '😀'.repeat(50))
    assert.equal(saved.data.identity.avatar, initial[0].avatar)
    assert.equal(saved.data.csrf_token, original.csrf_token)
    assert.equal(saved.data.logged_in_at, original.logged_in_at)
    assert.equal(hr.sessionId(), sessionId)
    assert.equal((await update('😀'.repeat(50))).code, 200)
    assert.equal((await hr('session')).data.display_name, '😀'.repeat(50))
    assert.equal(inspect()[0].protected_digest, initial[0].protected_digest)
    assert.deepEqual(inspect().slice(1), initial.slice(1))
  })
  for (const [extension, bytes] of [['jpg', images.jpeg], ['jpeg', images.jpeg], ['png', png], ['gif', images.gif]]) {
    await t.test(`valid ${extension} persists random basename and removes replaced avatar only after commit`, async () => {
      const before = inspect()[0].avatar
      const result = await update('Ảnh ' + extension, bytes, 'client.' + extension)
      assert.equal(result.code, 200)
      const stored = result.data.avatar
      assert.match(stored, /^[a-f0-9]{32}\.(jpg|png|gif)$/)
      assert.ok(existsSync(join(h.avatars, stored)))
      if (before) assert.equal(existsSync(join(h.avatars, before)), false)
      assert.equal((await hr('session')).data.avatar, stored)
    })
  }
  await t.test('exact 2 MiB PNG accepted; larger files, fake MIME/extension/traversal, array files rejected', async () => {
    const data = Buffer.alloc(2 * 1024 * 1024 - png.length - 12, 65)
    Buffer.from('Comment\0').copy(data)
    const chunk = Buffer.alloc(data.length + 12)
    chunk.writeUInt32BE(data.length); chunk.write('tEXt', 4); data.copy(chunk, 8)
    chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
    const boundary = Buffer.concat([png.subarray(0, -12), chunk, png.subarray(-12)])
    assert.equal((await update('Boundary', boundary)).code, 200)
    const before = inspect()
    for (const [bytes, filename] of [[Buffer.concat([boundary, Buffer.from('a')]), 'big.png'],
      [Buffer.alloc(2700000), 'php-limit.png'], [Buffer.from('fake image'), 'fake.png'],
      [png, 'fake.jpg'], [png, 'evil.php.png'], [png, 'file.svg']]) {
      const response = await update('Bad image', bytes, filename)
      assert.equal(response.code, 422); assert.ok(response.errors.avatar)
    }
    const traversal = '--fixture\r\nContent-Disposition: form-data; name="name"\r\n\r\nBad\r\n--fixture\r\nContent-Disposition: form-data; name="avatar"; filename="../image.png"\r\nContent-Type: image/png\r\n\r\n'
    const raw = Buffer.concat([Buffer.from(traversal), png, Buffer.from('\r\n--fixture--\r\n')])
    assert.equal((await hr('hr-profile-update', raw, { raw: true, headers: { 'Content-Type': 'multipart/form-data; boundary=fixture' } })).code, 422)
    const malformed = new FormData(); malformed.append('name', 'Bad'); malformed.append('avatar[]', new Blob([png]), 'a.png')
    assert.equal((await hr('hr-profile-update', malformed)).code, 422)
    assert.deepEqual(inspect(), before)
  })
  await t.test('no-file keeps latest avatar; shared and legacy refs retained, NULL/missing safe', async () => {
    const before = inspect()[0].avatar
    assert.equal((await update('Tên mới')).data.avatar, before)
    h.run('share', { avatar: before })
    assert.equal((await update('Shared', png)).data.avatar_cleanup, 'retained')
    assert.ok(existsSync(join(h.avatars, before)))
    h.run('avatar', { avatar: 'legacy.png' }); writeFileSync(join(h.avatars, 'legacy.png'), png)
    assert.equal((await update('Legacy', png)).data.avatar_cleanup, 'removed')
    h.run('avatar', { avatar: null })
    assert.equal((await update('Null', png)).data.avatar_cleanup, 'none')
    h.run('avatar', { avatar: 'missing.png' })
    assert.equal((await update('Missing', png)).data.avatar_cleanup, 'missing')
  })
  await t.test('unsafe path, symlink and cleanup failure preserve saved profile with warning', async () => {
    const outside = join(h.directory, 'outside.png'); writeFileSync(outside, png)
    h.run('avatar', { avatar: '../outside.png' })
    assert.equal((await update('Unsafe old', png)).data.avatar_cleanup, 'pending')
    assert.ok(existsSync(outside))
    const link = join(h.avatars, 'linked.png')
    symlinkSync(outside, link)
    h.run('avatar', { avatar: 'linked.png' })
    const linked = await update('Linked', png)
    assert.equal(linked.data.avatar_cleanup, 'pending'); assert.ok(linked.data.warning)
    assert.ok(existsSync(link)); unlinkSync(link)
    mkdirSync(join(h.avatars, 'directory.png'))
    h.run('avatar', { avatar: 'directory.png' })
    const saved = await update('Cleanup warning', png)
    assert.equal(saved.code, 200); assert.equal(saved.data.avatar_cleanup, 'pending')
    assert.equal(inspect()[0].name, 'Cleanup warning')
  })
  await t.test('database failure rolls back and compensates new file, leaving old profile and avatar', async () => {
    const before = inspect(), files = readdirSync(h.avatars)
    h.run('trigger')
    try {
      const response = await update('Rollback', png)
      assert.equal(response.code, 503); assert.equal(response.errors.reason, 'profile_unavailable')
      assert.equal(response.errors.avatar_cleanup, 'removed')
      assert.deepEqual(inspect(), before); assert.deepEqual(readdirSync(h.avatars), files)
    } finally { h.run('untrigger') }
  })
  for (const fault of ['commit-before', 'commit-after', 'rollback']) await t.test(`${fault} uncertainty retains new file and does not retry`, async () => {
    const call = await h.login(await h.serve(fault))
    const before = inspect(), files = readdirSync(h.avatars)
    if (fault === 'rollback') h.run('trigger')
    try {
      const response = await call('hr-profile-update', profileForm(fault, png))
      assert.equal(response.code, 503); assert.equal(response.errors.reason, 'outcome_unknown')
      assert.equal(readdirSync(h.avatars).length, files.length + 1)
      if (fault === 'commit-after') assert.equal(inspect()[0].name, fault)
      else assert.deepEqual(inspect(), before)
    } finally { if (fault === 'rollback') h.run('untrigger') }
  })
  await t.test('concurrent different sessions replace latest locked avatar without deleting winner or other tenant', async () => {
    const before = inspect()
    const files = readdirSync(h.avatars)
    const release = await h.holder()
    const first = update('Concurrent A', png)
    const second = otherSession('hr-profile-update', profileForm('Concurrent B', png))
    await release.wait(2); await release()
    const responses = await Promise.all([first, second])
    assert.deepEqual(responses.map((r) => r.code), [200, 200])
    const current = inspect()[0]
    assert.ok(['Concurrent A', 'Concurrent B'].includes(current.name))
    assert.ok(existsSync(join(h.avatars, current.avatar)))
    // Both canonical responses may see the later committed writer during their auth refresh.
    assert.deepEqual(readdirSync(h.avatars).filter((file) => !files.includes(file)), [current.avatar])
    assert.deepEqual(inspect().slice(1), before.slice(1))
  })
  await t.test('lock immediately after commit revokes session without restoring stale identity', async () => {
    const call = await h.login(await h.serve('lock-after'))
    const response = await call('hr-profile-update', profileForm('Saved then revoked', png))
    assert.equal(response.code, 403); assert.equal(response.errors.auth, 'invalid_session')
    assert.equal(inspect()[0].name, 'Saved then revoked')
    assert.equal((await call('hr-profile')).errors.auth, 'unauthenticated')
    h.run('status', { status: 1 })
  })
  await t.test('Admin lock winning the user lock blocks save; inactive and deleted sessions revoked', async () => {
    for (const action of ['lock', 'delete']) {
      h.run('status', { status: 1 })
      const call = await h.login(secondBase)
      const before = readdirSync(h.avatars)
      const release = await h.holder()
      const saving = call('hr-profile-update', profileForm('Revoked', png))
      await release.wait(); await release(action)
      const response = await saving
      assert.equal(response.code, 403); assert.equal(response.errors.auth, 'invalid_session')
      assert.deepEqual(readdirSync(h.avatars), before)
      assert.equal((await call('hr-profile')).errors.auth, 'unauthenticated')
      if (action === 'lock') {
        h.run('status', { status: 1 })
        const inactive = await h.login(secondBase)
        h.run('status', { status: 0 })
        assert.equal((await inactive('hr-profile')).errors.auth, 'invalid_session')
      }
    }
  })
  await t.test('logs do not expose fixture credentials or token contents', () => {
    assert.ok(!h.logs().includes('Demo@123')); assert.ok(!h.logs().includes(original.csrf_token))
    assert.ok(!h.logs().includes('$2y$'))
  })
})
