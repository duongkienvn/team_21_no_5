import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { profileHarness } from './hr-profile-harness.mjs'

const read = 'employee-profile', write = 'employee-profile-update'
const form = (phone, bytes, filename = 'avatar.png') => {
  const body = new FormData()
  body.append('phone', phone)
  if (bytes) body.append('avatar', new Blob([bytes]), filename)
  return body
}

test('No17 employee profile on isolated HTTP, SQL and upload storage', async (t) => {
  const h = await profileHarness()
  t.after(() => h.cleanup())
  const php = process.env.PHP_BIN || 'php'
  const fixture = (mode) => execFileSync(php, ['tests/employee-profile-fixture.php', mode], {
    env: h.env, encoding: 'utf8', timeout: 15000, windowsHide: true,
  })
  const login = (company = 'technova', base = h.base) => h.login(base, 'employee01@example.test', company)
  const phone = '01234567890'
  const png = execFileSync(php, ['-r', 'imagepng(imagecreatetruecolor(4, 4));'])
  const files = () => readdirSync(join(h.avatars, 'employee')).sort()
  const inspect = () => JSON.parse(fixture('inspect'))
  const own = await login()
  const other = await login('codewave')

  await t.test('role, tenant, canonical fields and method contracts', async () => {
    fixture('tenant')
    for (const client of [h.client(h.base), await h.login(h.base), await h.login(h.base, 'admin')]) {
      assert.equal((await client(read)).code, 403)
      assert.equal((await client(write, form(phone))).code, 403)
    }
    const a = (await own(read)).data, b = (await other(read)).data
    assert.equal(a.identity.id, 1)
    assert.equal(b.identity.id, 21)
    assert.equal(a.profile.company.code, 'technova')
    assert.equal(b.profile.company.code, 'codewave')
    assert.equal(a.profile.department, 'Phát triển')
    assert.equal(b.profile.department, 'CodeWave Engineering')
    assert.equal(a.profile.email, 'employee01@example.test')
    assert.equal(a.profile.job_title, 'Developer')
    assert.equal(a.profile.level, 'Intern')
    assert.equal(a.profile.contract_type, 'Chính thức')
    assert.equal(a.profile.join_date, '2026-09-01')
    assert.deepEqual(a.profile.skills, ['PHP', 'Tiếng Anh'])
    assert.deepEqual(Object.keys(a.profile).sort(),
      ['avatar', 'code', 'company', 'contract_type', 'department', 'email', 'job_title', 'join_date', 'level', 'name', 'phone', 'skills'])
    assert.equal((await own(read, form(phone))).code, 405)
    assert.equal((await own(write)).code, 405)
    fixture('refresh')
    const updated = (await own(read)).data
    assert.equal(updated.identity.name, 'Canonical employee')
    assert.equal(updated.employee_code, 'CANON1')
    assert.equal(updated.logged_in_at, a.logged_in_at)
  })

  await t.test('CSRF, malformed values and out-of-scope fields leave both tenants intact', async () => {
    const before = inspect()
    assert.equal((await own(write, form(phone), { headers: { 'X-CSRF-Token': 'wrong' } })).errors.auth, 'csrf')
    assert.equal((await own(write, { phone })).code, 415)
    assert.equal((await own(read + '&id=21')).code, 422)
    assert.equal((await own(write + '&company_id=2', form(phone))).code, 422)
    assert.equal((await own(write, '', { raw: true, headers: { 'Content-Type': 'multipart/form-data' } })).code, 400)
    for (const invalid of ['1234567890', '012345678901', '012345678', '0123-45678', '0123456789\u007f']) {
      assert.equal((await own(write, form(invalid))).code, 422)
    }
    const malformed = Buffer.concat([Buffer.from('--abc\r\nContent-Disposition: form-data; name="phone"\r\n\r\n'),
      Buffer.from([0xff]), Buffer.from('\r\n--abc--\r\n')])
    assert.equal((await own(write, malformed, { raw: true, headers: { 'Content-Type': 'multipart/form-data; boundary=abc' } })).code, 422)
    const array = new FormData()
    array.append('phone[]', phone)
    assert.equal((await own(write, array)).code, 422)
    for (const field of ['id', 'company_id', 'name', 'code', 'email', 'department_id', 'join_date', 'role', 'status', 'password', 'avatar']) {
      const body = form(phone); body.append(field, 'denied')
      assert.equal((await own(write, body)).code, 422, field)
    }
    const unknownFile = form(phone); unknownFile.append('document', new Blob([png]), 'file.png')
    assert.equal((await own(write, unknownFile)).code, 422)
    assert.deepEqual(inspect(), before)
  })

  await t.test('upload, omitted avatar, no-op, clearing phone and shared-reference cleanup', async () => {
    const before = inspect()
    for (const [bytes, filename] of [[png, '../bad.png'], [png, 'wrong.gif'], [png, 'wrong.jpg'],
      [Buffer.from('text'), 'fake.png'], [Buffer.alloc(2 * 1024 * 1024 + 1), 'huge.png']]) {
      assert.equal((await own(write, form(phone, bytes, filename))).code, 422, filename)
    }
    const array = form(phone)
    array.append('avatar[]', new Blob([png]), 'one.png')
    assert.equal((await own(write, array)).code, 422)
    assert.deepEqual(files(), [])
    assert.deepEqual(inspect(), before)
    const first = await own(write, form('  ' + phone + '  ', png))
    assert.equal(first.code, 200)
    const avatar = first.data.avatar
    assert.match(avatar, /^[a-f0-9]{32}\.png$/)
    assert.deepEqual(files(), [avatar])
    assert.equal(first.data.profile.phone, phone)
    assert.equal((await own('session')).data.avatar, avatar)
    assert.deepEqual((await own(write, form(phone))).data.profile, first.data.profile)
    assert.equal((await own(write, form(' '))).data.profile.phone, null)
    assert.equal((await own(read)).data.avatar, avatar)
    const after = inspect()
    assert.equal(after[0].protected_digest, before[0].protected_digest)
    assert.deepEqual(after[1], before[1])
    const restored = await login()
    assert.deepEqual((await restored(read)).data.profile, (await own(read)).data.profile)
    const second = await own(write, form(phone, png))
    assert.equal(second.data.avatar_cleanup, 'removed')
    assert.equal(existsSync(join(h.avatars, 'employee', avatar)), false)
    fixture('share')
    const third = await own(write, form(phone, png))
    assert.equal(third.data.avatar_cleanup, 'retained')
    assert.equal((await other(read)).data.avatar, second.data.avatar)
    assert.ok(files().includes(second.data.avatar))
  })

  await t.test('confirmed rollback and lost commit acknowledgement preserve the correct files', async () => {
    const before = inspect(), beforeFiles = files()
    fixture('trigger')
    try {
      const rolledBack = await own(write, form('0987654321', png))
      assert.equal(rolledBack.code, 503)
      assert.equal(rolledBack.errors.reason, 'profile_unavailable')
      assert.deepEqual(files(), beforeFiles)
      assert.deepEqual(inspect(), before)
    } finally { fixture('untrigger') }
    for (const fault of ['commit-before', 'commit-after']) {
      const base = await h.serve(fault)
      const client = await login('technova', base)
      const result = await client(write, form('0987654321', png))
      assert.equal(result.code, 503)
      assert.equal(result.errors.reason, 'outcome_unknown')
      assert.ok(files().includes(before[0].avatar))
      const canonical = (await own(read)).data.profile
      assert.ok(files().includes(canonical.avatar))
      assert.equal(canonical.phone, fault === 'commit-after' ? '0987654321' : phone)
    }
    assert.equal(files().length, beforeFiles.length + 2)
  })

  await t.test('employee and HR lifecycle invalidate both methods without affecting the other tenant', async () => {
    for (const status of ['resign', 'hr-inactive']) {
      const reader = await login(), writer = await login()
      fixture(status)
      assert.equal((await reader(read)).errors.auth, 'invalid_session')
      assert.equal((await writer(write, form(phone, png))).errors.auth, 'invalid_session')
      assert.equal((await other(read)).code, 200)
      fixture(status === 'resign' ? 'restore' : 'hr-restore')
    }
  })

  await t.test('HR lock committed during a waiting save revalidates before upload', async () => {
    const writer = await login()
    const before = inspect(), beforeFiles = files()
    const release = await h.holder()
    const updating = writer(write, form(phone, png))
    try { await release.wait() }
    catch (error) { await release('rollback'); await updating; throw error }
    await release('lock')
    assert.equal((await updating).errors.auth, 'invalid_session')
    assert.deepEqual(inspect(), before)
    assert.deepEqual(files(), beforeFiles)
  })
})
