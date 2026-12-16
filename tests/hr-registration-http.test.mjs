import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { registrationHarness, registrationForm, mailToken, check } from './hr-registration-harness.mjs'

test('No3 registration uses isolated MySQL, multipart uploads and controlled mail', async (t) => {
  const h = await registrationHarness()
  t.after(h.cleanup)
  t.afterEach(() => h.configure())
  const suffix = randomBytes(3).toString('hex')
  const input = { company_name: 'Công ty Thiên Hà', company_code: `galaxy-${suffix}`, email: `hr-${suffix}@registration.test`,
    password: 'RegistrationFixture9', password_confirmation: 'RegistrationFixture9', name: 'Người quản lý' }
  const before = h.fixture('snapshot')
  let sequence = 0
  const values = (changes = {}) => ({ ...input, company_code: `new-${suffix}-${++sequence}`, email: `hr-${suffix}-${sequence}@registration.test`, ...changes })
  const png = execFileSync(h.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(2,2));'], { env: h.env })
  const picture = { name: 'avatar.png', bytes: png }
  const secrets = [input.password]
  await t.test('production routes bootstrap public CSRF and validate without writes or credentials in the response', async () => {
    const call = h.client(4)
    const bootstrap = await call()
    assert.equal(bootstrap.status, 200)
    check(/^[a-f0-9]{64}$/.test(bootstrap.payload.data.csrf_token), 'Public nonce format')
    const response = await call('hr-register-validate', { method: 'POST', body: registrationForm(input) })
    assert.equal(response.status, 200)
    assert.deepEqual(response.payload.data, { company_name: input.company_name, company_code: input.company_code, email: input.email, name: input.name, avatar: null })
    assert.deepEqual(h.fixture('snapshot'), before)
    assert.equal(h.records.length, 0)
    check(!JSON.stringify(response.payload).includes(input.password), 'Confirmation never returns password')
  })
  const call = await h.anonymous()
  await t.test('registration commits defaults, inactive credentials and mail, then No4 activates and Login works', async () => {
    const response = await call('hr-register', { method: 'POST', body: registrationForm(input) })
    assert.equal(response.status, 201)
    assert.deepEqual(response.payload.data, { registered: true, email: input.email, avatar_cleanup: 'none' })
    assert.equal(h.records.length, 1)
    const record = h.records[0], token = mailToken(record)
    assert.equal(record.recipient, input.email)
    assert.equal(record.subject, '[Quản lý nhân sự (HRM)] Kích hoạt tài khoản')
    for (const text of [input.name, '24 giờ', 'bỏ qua']) check(record.body.includes(text), 'Vietnamese activation mail content')
    check(!record.body.includes(input.password), 'No password in activation email')
    const account = h.fixture('account', { email: input.email, password: input.password, token })
    assert.equal(account.company_name, input.company_name)
    assert.equal(account.code, input.company_code)
    assert.equal(account.status, 0)
    assert.equal(account.avatar, null)
    assert.equal(account.expiry_seconds, 86400)
    check(account.password_valid && account.token_valid && account.token_matches && account.hash_algorithm === 'argon2id', 'Full credential and token contract')
    assert.deepEqual([account.work_start, account.work_end, account.break_start, account.break_end, account.late_grace_minutes, account.work_days, account.annual_leave_days],
      ['08:30:00', '17:30:00', '12:00:00', '13:00:00', 5, '1,2,3,4,5', '12.0'])
    const session = await call('session')
    assert.equal(session.payload.data.authenticated, false)
    const login = () => call('login', { method: 'POST', body: { username: input.email, password: input.password, company_code: '' } })
    assert.equal((await login()).status, 403)
    await call('hr-activation')
    assert.equal((await call('hr-activation', { method: 'POST', body: { token } })).status, 200)
    assert.equal(h.fixture('account', { email: input.email }).token_cleared, true)
    assert.equal((await login()).payload.data.identity.role, 'hr')
    check(!JSON.stringify(response.payload).includes(token), 'No activation token in public registration response')
    h.secretFree([input.password, token])
  })

  await t.test('JPG, JPEG, PNG and GIF persist fresh basenames and confirmation stores no image', async () => {
    const guest = await h.anonymous()
    for (const [extension, format] of [['JPG', 'jpeg'], ['jpeg', 'jpeg'], ['png', 'png'], ['gif', 'gif']]) {
      const fields = values()
      const file = { name: `Ảnh.${extension}`, bytes: execFileSync(h.env.PHP_BIN || 'php', ['-r', `image${format}(imagecreatetruecolor(2,2));`], { env: h.env }) }
      const prior = h.fixture('snapshot')
      assert.equal((await guest('hr-register-validate', { method: 'POST', body: registrationForm(fields, file) })).status, 200)
      assert.deepEqual(h.fixture('snapshot'), prior)
      const response = await guest('hr-register', { method: 'POST', body: registrationForm(fields, file) })
      assert.equal(response.status, 201)
      const account = h.fixture('account', { email: fields.email, password: fields.password })
      assert.match(account.avatar, /^[a-f0-9]{32}\.(jpg|png|gif)$/)
      assert.deepEqual(readFileSync(join(h.avatars, account.avatar)), file.bytes)
      assert.equal(account.avatar.endsWith(extension.toLowerCase() === 'jpeg' ? '.jpg' : '.' + extension.toLowerCase()), true)
    }
  })

  await t.test('the full Unicode password, including bytes after bcrypt length, is preserved', async () => {
    const password = '𐐀'.repeat(31) + '9'
    const fields = values({ password, password_confirmation: password })
    const guest = await h.anonymous()
    assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm(fields) })).status, 201)
    const account = h.fixture('account', { email: fields.email, password, other_password: '𐐀'.repeat(31) + '8' })
    check(account.password_valid && !account.other_password_valid && account.hash_algorithm === 'argon2id', 'Unicode credentials are distinct past 72 bytes')
    secrets.push(password)
  })

  await t.test('malformed requests, typed fields and protected overrides never change state', async () => {
    const guest = await h.anonymous(), fields = values(), prior = h.fixture('snapshot'), mails = h.records.length
    for (const body of [null, [], 'scalar', 7]) {
      assert.equal((await guest('hr-register-validate', { method: 'POST', body })).status, 400)
    }
    for (const [body, headers, status] of [
      ['{', { 'Content-Type': 'application/json' }, 400],
      ['body', { 'Content-Type': 'text/plain' }, 415],
      ['broken', { 'Content-Type': 'multipart/form-data' }, 400],
      ['--wrong--\r\n', { 'Content-Type': 'multipart/form-data; boundary=other' }, 400],
    ]) assert.equal((await guest('hr-register', { method: 'POST', body, raw: true, headers })).status, status)
    for (const field of ['company_name', 'company_code', 'email', 'password', 'password_confirmation', 'name']) {
      const response = await guest('hr-register-validate', { method: 'POST', body: { ...fields, [field]: [] } })
      assert.equal(response.status, 422); assert.ok(response.payload.errors[field])
    }
    for (const field of ['id', 'company_id', 'role', 'status', 'activation_token', 'created', 'work_start', 'annual_leave_days']) {
      const response = await guest('hr-register', { method: 'POST', body: registrationForm({ ...fields, [field]: 'forged' }) })
      assert.equal(response.status, 422); assert.ok(response.payload.errors[field])
    }
    assert.deepEqual(h.fixture('snapshot'), prior)
    assert.equal(h.records.length, mails)
  })

  await t.test('both endpoints enforce MIME, size, upload shape, method, origin and CSRF', async () => {
    const guest = await h.anonymous(), fields = values(), prior = h.fixture('snapshot')
    const stranger = await h.anonymous(1)
    const nonce = (await stranger()).payload.data.csrf_token
    for (const route of ['hr-register', 'hr-register-validate']) {
      for (const token of ['', 'a'.repeat(64), nonce]) {
        assert.equal((await guest(route, { method: 'POST', body: registrationForm(fields), token })).status, 403)
      }
      assert.equal((await guest(route, { method: 'PUT', body: fields })).status, 405)
      assert.equal((await guest(route, { method: 'POST', body: fields, headers: { Origin: 'https://untrusted.test' } })).status, 403)
      for (const file of [
        { name: 'fake.png', bytes: Buffer.from('harmless text'), type: 'image/png' },
        { name: 'bad.php.png', bytes: png }, { name: '../avatar.png', bytes: png },
        { name: 'wrong.jpg', bytes: png }, { name: 'large.png', bytes: Buffer.alloc(2 * 1024 * 1024 + 1) },
      ]) {
        const response = await guest(route, { method: 'POST', body: registrationForm(fields, file) })
        assert.equal(response.status, 422); assert.ok(response.payload.errors.avatar)
      }
      const malformed = registrationForm(fields); malformed.append('avatar[]', new Blob([png]), 'image.png')
      assert.equal((await guest(route, { method: 'POST', body: malformed })).status, 422)
    }
    assert.equal((await guest('hr-register-validate')).status, 405)
    assert.deepEqual(h.fixture('snapshot'), prior)
  })

  await t.test('every authenticated role is denied and its real session remains intact', async () => {
    for (const [username, company_code] of [['admin', ''], ['hr@technova.test', ''], ['employee01@example.test', 'technova']]) {
      const account = await h.anonymous()
      const login = await account('login', { method: 'POST', body: { username, company_code, password: 'Demo@123' } })
      assert.equal(login.status, 200)
      const identity = login.payload.data.identity, prior = h.fixture('snapshot')
      for (const [route, method] of [['hr-register', 'GET'], ['hr-register', 'POST'], ['hr-register-validate', 'POST']]) {
        const response = await account(route, { method, ...(method === 'POST' ? { body: registrationForm(values()) } : {}) })
        assert.equal(response.status, 403)
        assert.equal(response.payload.errors.auth, 'authenticated')
        assert.equal(response.payload.errors.redirect, '/' + identity.role + '/home')
      }
      assert.deepEqual((await account('session')).payload.data.identity, identity)
      assert.deepEqual(h.fixture('snapshot'), prior)
    }
  })

  await t.test('duplicates, creation-age boundary and dependencies fail closed without touching old tenants', async () => {
    const guest = await h.anonymous()
    const cases = [
      { status: 1, age: 100000 }, { status: 2, age: 100000 }, { age: 86399 }, { age: 86400 },
      { age: 3600, expiry: 1500000000 }, { dependency: 'department' }, { dependency: 'employee' }, { dependency: 'history' },
    ]
    for (const options of cases) {
      const fields = values()
      h.fixture('seed', { code: fields.company_code, email: fields.email, ...options })
      const prior = h.fixture('snapshot'), mails = h.records.length
      for (const route of ['hr-register-validate', 'hr-register']) {
        const response = await guest(route, { method: 'POST', body: registrationForm(fields, picture) })
        assert.equal(response.status, 422); assert.equal(response.payload.errors.email, 'Email đã được đăng ký.')
      }
      assert.deepEqual(h.fixture('snapshot'), prior)
      assert.equal(h.records.length, mails)
    }
    const prior = h.fixture('snapshot')
    assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm(values({ company_code: 'technova' })) })).payload.errors.company_code, 'Mã công ty đã được sử dụng.')
    assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm(values({ email: input.email.toUpperCase() })) })).payload.errors.email, 'Email đã được đăng ký.')
    assert.deepEqual(h.fixture('snapshot'), prior)
  })

  await t.test('an expired owner may reuse its code or choose a new one; only its old avatar is reclaimed', async () => {
    const guest = await h.anonymous()
    for (const reuse of [true, false]) {
      const fields = values(), old = h.fixture('seed', { code: fields.company_code, email: fields.email, age: 86401, avatar: true })
      const prior = h.fixture('snapshot')
      const submitted = reuse ? fields : { ...fields, company_code: `changed-${suffix}-${sequence}` }
      assert.equal((await guest('hr-register-validate', { method: 'POST', body: registrationForm(submitted, picture) })).status, 200)
      assert.deepEqual(h.fixture('snapshot'), prior)
      const response = await guest('hr-register', { method: 'POST', body: registrationForm(submitted, picture) })
      assert.equal(response.status, 201); assert.equal(response.payload.data.avatar_cleanup, 'removed')
      const account = h.fixture('account', { email: fields.email })
      assert.notEqual(account.id, old.id); assert.notEqual(account.company_id, old.company_id)
      assert.equal(account.code, submitted.company_code)
      assert.equal(existsSync(join(h.avatars, old.avatar)), false)
      assert.equal(existsSync(join(h.avatars, account.avatar)), true)
      const after = h.fixture('snapshot')
      assert.equal(after.tables.users.count, prior.tables.users.count)
      assert.equal(after.tables.companies.count, prior.tables.companies.count)
      for (const table of ['departments', 'employees', 'attendances', 'leave_requests', 'admins']) assert.deepEqual(after.tables[table], prior.tables[table])
    }
    const fields = values(); h.fixture('seed', { code: fields.company_code, email: fields.email, avatar: true })
    const prior = h.fixture('snapshot')
    assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm({ ...fields, company_code: 'codewave' }, picture) })).status, 422)
    assert.deepEqual(h.fixture('snapshot'), prior)
  })

  await t.test('a forced token collision generates a fresh unambiguous token before mail', async () => {
    const guest = await h.anonymous(3), fields = values(), start = h.records.length
    assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm(fields) })).status, 201)
    assert.ok(h.records[start].token_draws >= 2)
    const token = mailToken(h.records[start])
    check(h.fixture('account', { email: fields.email, token }).token_matches, 'Issued token belongs to the new HR')
  })

  await t.test('insert, mail denial/exception and missing SMTP roll back rows and new avatars, preserving old images', async () => {
    const guest = await h.anonymous(), fields = values()
    h.fixture('fail-insert')
    const prior = h.fixture('snapshot'), start = h.records.length
    try { assert.equal((await guest('hr-register', { method: 'POST', body: registrationForm(fields, picture) })).status, 503) }
    finally { h.fixture('restore-insert') }
    assert.deepEqual(h.fixture('snapshot'), prior); assert.equal(h.records.length, start)
    for (const mode of ['deny', 'throw', 'configuration']) {
      const data = values(), old = h.fixture('seed', { code: data.company_code, email: data.email, avatar: true })
      const before = h.fixture('snapshot')
      h.configure({ mode })
      const request = await h.anonymous(mode === 'configuration' ? 2 : 0)
      const response = await request('hr-register', { method: 'POST', body: registrationForm(data, picture) })
      assert.equal(response.status, 502)
      assert.equal(response.payload.message, 'Không gửi được email kích hoạt, vui lòng thử lại sau.')
      assert.deepEqual(h.fixture('snapshot'), before)
      assert.equal(existsSync(join(h.avatars, old.avatar)), true)
    }
    h.configure()
    const production = await h.anonymous(4), beforeProduction = h.fixture('snapshot')
    const response = await production('hr-register', { method: 'POST', body: registrationForm(values(), picture) })
    assert.equal(response.status, 502); assert.deepEqual(h.fixture('snapshot'), beforeProduction)
  })

  await t.test('accepted mail plus failed or unacknowledged commit never fabricates completion', async () => {
    for (const fault of ['before-commit-throw', 'rollback-throw', 'commit-throw']) {
      const guest = await h.anonymous(), fields = values(), start = h.records.length, prior = h.fixture('snapshot')
      h.configure({ fault })
      const response = await guest('hr-register', { method: 'POST', body: registrationForm(fields, picture) })
      assert.equal(response.status, 503)
      assert.equal(response.payload.errors.reason, 'registration_outcome_unknown')
      assert.equal(h.records.length, start + 1)
      if (fault === 'before-commit-throw') assert.deepEqual(h.fixture('snapshot'), prior)
      else if (fault === 'rollback-throw') {
        const after = h.fixture('snapshot')
        assert.deepEqual(after.tables, prior.tables)
        const retained = after.files.filter((name) => !prior.files.includes(name))
        assert.equal(retained.length, 1, 'an unacknowledged rollback preserves the new file for reconciliation')
        assert.deepEqual(readFileSync(join(h.avatars, retained[0])), png)
      }
      else {
        const account = h.fixture('account', { email: fields.email })
        assert.ok(account); assert.equal(existsSync(join(h.avatars, account.avatar)), true)
      }
    }
  })

  await t.test('post-commit cleanup failure reports pending while preserving the new account and image', async () => {
    const guest = await h.anonymous(), fields = values()
    h.fixture('seed', { code: fields.company_code, email: fields.email, avatar: true })
    h.fixture('old-avatar-directory', { email: fields.email })
    const response = await guest('hr-register', { method: 'POST', body: registrationForm(fields, picture) })
    assert.equal(response.status, 201); assert.equal(response.payload.data.avatar_cleanup, 'pending')
    assert.equal(existsSync(join(h.avatars, h.fixture('account', { email: fields.email }).avatar)), true)
  })

  await t.test('unique constraints arbitrate simultaneous registrations for the same email or code', async () => {
    for (const kind of ['email', 'company_code']) {
      const a = await h.anonymous(), b = await h.anonymous(1), firstFields = values(), secondFields = values({ [kind]: firstFields[kind] })
      const prior = h.fixture('snapshot'), start = h.records.length
      h.configure({ hold: true })
      const first = a('hr-register', { method: 'POST', body: registrationForm(firstFields, picture) }); first.catch(() => {})
      let second
      try {
        const record = await h.waitRecord(start)
        second = b('hr-register', { method: 'POST', body: registrationForm(secondFields, picture) }); second.catch(() => {})
        await h.waitLock(record.connection_id, kind === 'email' ? 'users' : 'companies', kind === 'email' ? 'uq_user_email' : 'uq_company_code')
        record.release()
        assert.equal((await first).status, 201)
        const rejected = await second
        assert.equal(rejected.status, 422); assert.ok(rejected.payload.errors[kind])
        assert.equal(h.records.length, start + 1)
        const after = h.fixture('snapshot')
        assert.equal(after.tables.users.count, prior.tables.users.count + 1)
        assert.equal(after.tables.companies.count, prior.tables.companies.count + 1)
        assert.equal(after.files.length, prior.files.length + 1)
      } finally { for (const record of h.records.slice(start)) record.release(); await Promise.allSettled([first, second]); h.configure() }
    }
  })

  await t.test('two replacements serialize on the owned company; only one registration and mail succeed', async () => {
    const a = await h.anonymous(), b = await h.anonymous(1), fields = values()
    const old = h.fixture('seed', { code: fields.company_code, email: fields.email, avatar: true })
    const start = h.records.length, prior = h.fixture('snapshot')
    h.configure({ hold: true })
    const first = a('hr-register', { method: 'POST', body: registrationForm(fields, picture) }); first.catch(() => {})
    let second
    try {
      const record = await h.waitRecord(start)
      second = b('hr-register', { method: 'POST', body: registrationForm(fields, picture) }); second.catch(() => {})
      await h.waitLock(record.connection_id, 'companies', 'PRIMARY', old.company_id)
      record.release()
      assert.equal((await first).status, 201); assert.equal((await second).status, 422)
      assert.equal(h.records.length, start + 1)
      assert.equal(h.fixture('snapshot').tables.users.count, prior.tables.users.count)
      assert.equal(h.fixture('snapshot').tables.companies.count, prior.tables.companies.count)
    } finally { for (const record of h.records.slice(start)) record.release(); await Promise.allSettled([first, second]) }
  })

  await t.test('activation or a refreshed creation time committed during a lock wait prevents stale deletion', async () => {
    for (const kind of ['activate', 'refresh-created']) {
      const guest = await h.anonymous(), fields = values(), old = h.fixture('seed', { code: fields.company_code, email: fields.email, avatar: true })
      const holder = h.holder(old.id, kind); let pending
      try {
        const { owner } = await holder.ready
        pending = guest('hr-register', { method: 'POST', body: registrationForm(fields, picture) }); pending.catch(() => {})
        await h.waitLock(owner, 'users', 'PRIMARY', old.id)
        await holder.finish(true)
        assert.equal((await pending).status, 422)
        assert.equal(h.fixture('account', { email: fields.email }).id, old.id)
        assert.equal(existsSync(join(h.avatars, old.avatar)), true)
      } finally { await holder.finish(false); await Promise.allSettled([pending]) }
    }
  })

  await t.test('replacement winning the lock makes concurrent old-token activation invalid without touching the new HR', async () => {
    const guest = await h.anonymous(), activator = h.client(1), fields = values()
    const old = h.fixture('seed', { code: fields.company_code, email: fields.email, avatar: true })
    await activator('hr-activation')
    const start = h.records.length
    h.configure({ hold: true })
    const registering = guest('hr-register', { method: 'POST', body: registrationForm(fields) }); registering.catch(() => {})
    let activating
    try {
      const record = await h.waitRecord(start)
      activating = activator('hr-activation', { method: 'POST', body: { token: old.token } }); activating.catch(() => {})
      await h.waitLock(record.connection_id, 'users', 'PRIMARY', old.id)
      record.release()
      assert.equal((await registering).status, 201); assert.equal((await activating).status, 404)
      const current = h.fixture('account', { email: fields.email })
      assert.notEqual(current.id, old.id); assert.equal(current.status, 0)
    } finally { for (const record of h.records.slice(start)) record.release(); await Promise.allSettled([registering, activating]) }
  })

  for (const record of h.records) secrets.push(mailToken(record))
  h.secretFree(secrets)
})
