import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(2, 2));'])
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

function form(values, bytes, filename = 'avatar.png') {
  const data = new FormData()
  for (const [field, value] of Object.entries(values)) {
    if (Array.isArray(value)) for (const item of value) data.append(field + '[]', item)
    else if (value !== null) data.append(field, value)
  }
  if (bytes) data.append('avatar', new Blob([bytes]), filename)
  return data
}

function client(base) {
  let cookie, csrf
  return async (route, body, options = {}) => {
    const multipart = body instanceof FormData
    const response = await fetch(`${base}/index.php?route=${route}`, {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(csrf && options.csrf !== false && { 'X-CSRF-Token': csrf }),
        ...(body !== undefined && !multipart && { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
      body: multipart ? body : JSON.stringify(body),
      signal: AbortSignal.any([AbortSignal.timeout(11000), ...(options.signal ? [options.signal] : [])]),
    })
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const payload = await response.json()
    assert.equal(payload.code, response.status)
    assert.equal(payload.success, response.ok)
    csrf = payload.data?.csrf_token ?? csrf
    return { ...payload, allow: response.headers.get('allow') }
  }
}

async function signIn(base, username, company_code = '') {
  const request = client(base)
  await request('session')
  assert.equal((await request('login', { username, company_code, password: 'Demo@123' })).code, 200)
  return request
}

function daysFrom(today, days) {
  const date = new Date(today + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function timestampWithoutTtl(fixture) {
  const { employees, ...rest } = fixture.inspect()
  return { ...rest, employees: employees.map(({ ttl, ...row }) => row) }
}

test('No9 over real HTTP, two PHP processes, isolated InnoDB and TLS SMTP', { timeout: 65000 }, async (t) => {
  const fixture = await startRegistrationFixture()
  t.after(() => fixture.close())
  const { base, inspect, messages, avatars } = fixture
  const otherBase = await fixture.serve()
  const hr = await signIn(base, 'hr@technova.test')
  let sameTenant = await signIn(otherBase, 'hr@technova.test')
  const tenantTwo = await signIn(base, 'hr@codewave.test')
  const validRoute = 'employee-registration-validate'
  const optionsRoute = 'employee-registration-options'
  const today = inspect().today
  const values = {
    name: 'Nguyễn Thị Ánh', email: 'No9@Example.Test ', gender: 2, job_title: 1, level: 3,
    department_id: 1, contract_type: 2, join_date: today, leave_days_per_year: 14.5,
    skills: ['PHP', 'PHP', 'JS'], phone: '01234567890', birthday: '1998-05-15',
  }
  const validate = (changes, account = hr) => account(validRoute, { ...values, ...changes })
  const save = (changes, account = hr, avatar) => account('employees', form({ ...values, ...changes }, avatar))

  await t.test('options, auth, CSRF and methods use the active HR tenant', async () => {
    const first = await hr(optionsRoute + '&company_id=2')
    assert.equal(first.code, 200)
    const second = await tenantTwo(optionsRoute)
    assert.equal(second.code, 200)
    assert.equal(first.data.defaults.leave_days_per_year, 14.5)
    assert.equal(second.data.defaults.leave_days_per_year, 8)
    assert.ok(first.data.departments.some(({ value }) => value === 1))
    assert.ok(!second.data.departments.some(({ value }) => value === 1))
    assert.deepEqual(first.data.skills, second.data.skills)
    assert.deepEqual(first.data.genders.map(({ value }) => value), [1, 2, 3])
    assert.equal((await client(base)(optionsRoute)).errors.auth, 'unauthenticated')
    assert.equal((await (await signIn(base, 'admin'))(optionsRoute)).errors.auth, 'forbidden')
    assert.equal((await hr(validRoute, values, { csrf: false })).errors.auth, 'csrf')
    assert.equal((await hr('employees', form(values), { csrf: false })).errors.auth, 'csrf')
    assert.equal((await hr('employees', values)).code, 415)
    assert.equal((await hr(validRoute)).allow, 'POST')
    assert.equal((await hr(optionsRoute, {})).allow, 'GET')
    assert.equal((await hr('employees', undefined, { method: 'PUT' })).allow, 'GET, POST')
    assert.equal((await hr(optionsRoute, undefined, { headers: { Origin: 'https://foreign.example.test' } })).code, 403)
    fixture.fixture('lock')
    assert.equal((await sameTenant(validRoute, values)).errors.auth, 'invalid_session')
    fixture.fixture('unlock')
    sameTenant = await signIn(otherBase, 'hr@technova.test')
  })

  await t.test('validation is read-only for Unicode, malformed fields, dates, options, quotas and files', async () => {
    const before = timestampWithoutTtl(fixture)
    const exactAge = (years) => {
      const year = Number(today.slice(0, 4)) - years
      const date = new Date(`${year}${today.slice(4)}T00:00:00Z`)
      return today.endsWith('02-29') && date.getUTCMonth() === 2 ? `${year}-02-28` : date.toISOString().slice(0, 10)
    }
    for (const good of [
      { name: 'Đ'.repeat(100), birthday: exactAge(16), join_date: daysFrom(today, 60), leave_days_per_year: 0 },
      { birthday: exactAge(70), leave_days_per_year: 0.5 },
      { birthday: '', phone: '', leave_days_per_year: 30 },
    ]) {
      assert.equal((await validate(good)).code, 200)
    }
    for (const [field, value] of [
      ['name', 'Đ'.repeat(101)], ['name', []], ['email', 'bad'], ['email', 'a'.repeat(64) + '@' + 'b'.repeat(35) + '.test'],
      ['code', 'a-01'], ['code', 'A'.repeat(11)], ['phone', '1234567890'], ['birthday', '2000-02-30'],
      ['birthday', daysFrom(exactAge(16), 1)], ['birthday', exactAge(71)], ['join_date', daysFrom(today, 61)],
      ['gender', 4], ['job_title', 10], ['level', 0], ['contract_type', '01'], ['department_id', 999],
      ['skills', ['FAKE']], ['skills', { PHP: true }], ['leave_days_per_year', 0.25], ['leave_days_per_year', ''],
      ['leave_days_per_year', -0.5], ['leave_days_per_year', '30.00000000000000000001'],
    ]) {
      const result = await validate({ [field]: value })
      assert.equal(result.code, 422, field)
      assert.ok(result.errors[field], field)
    }
    assert.ok((await validate({ company_id: 1 }, tenantTwo)).errors.department_id)
    for (const [bytes, filename] of [[gif, 'avatar.gif'], [gif, 'avatar.png'], [Buffer.alloc(2097153), 'avatar.png']]) {
      assert.ok((await hr(validRoute, form(values, bytes, filename))).errors.avatar)
      assert.ok((await hr('employees', form(values, bytes, filename))).errors.avatar)
    }
    const confirmed = await hr(validRoute, form({ ...values, company_id: 2 }, png))
    assert.equal(confirmed.code, 200)
    assert.equal(confirmed.data.email, 'no9@example.test')
    assert.equal(confirmed.data.code, null)
    assert.equal(confirmed.data.avatar, 'png')
    assert.deepEqual(new Set(confirmed.data.skills), new Set(['PHP', 'JS']))
    assert.deepEqual(timestampWithoutTtl(fixture), before)
    assert.deepEqual(readdirSync(avatars), [])
    assert.equal(messages.length, 0)
  })

  await t.test('persists after commit, sends the canonical invite once, and rides the real No13 and login endpoints', async () => {
    let observed
    fixture.observeDelivery(() => { observed = inspect() })
    const created = await save({ company_id: 2, status: 2, password: 'disallowed', password_token: 'disallowed' }, hr, png)
    fixture.observeDelivery(undefined)
    assert.equal(created.code, 201)
    assert.equal(created.data.email_delivery, 'sent')
    assert.deepEqual(Object.keys(created.data).sort(), ['code', 'email', 'email_delivery', 'id'])
    assert.equal(messages.length, 1)
    const row = observed.employees.find(({ id }) => id === created.data.id)
    assert.equal(row.password, null)
    assert.equal(row.status, 1)
    assert.equal(row.company_id, 1)
    assert.equal(Number(row.leave_days_per_year), 14.5)
    assert.match(row.code, /^NV\d{4}$/)
    assert.match(row.password_token, /^[a-f0-9]{64}$/)
    assert.ok(row.ttl >= 259190 && row.ttl <= 259200)
    assert.deepEqual(readdirSync(avatars), [row.avatar])
    const image = await fetch(`${base}/avatar/employee/${row.avatar}`, { signal: AbortSignal.timeout(2000) })
    assert.equal(image.status, 200)
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png)
    assert.deepEqual(new Set(observed.skills.map(({ skill_code }) => skill_code)), new Set(['PHP', 'JS']))
    assert.equal(messages[0].recipient, 'no9@example.test')
    const parts = [...messages[0].raw.matchAll(/Content-Transfer-Encoding: base64\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)(?=\r\n--)/gi)]
      .map(([, content]) => Buffer.from(content, 'base64').toString())
    assert.ok(parts.some((part) => part.includes('Tech <Nova> & Co') && part.includes('technova') && part.includes('72')))
    assert.ok(parts.some((part) => part.includes('Tech &lt;Nova&gt; &amp; Co')))
    const link = 'http://127.0.0.1:5173/employee/password?token=' + row.password_token
    assert.ok(parts.some((part) => part.includes(link)))
    const subjectHeader = /^Subject: ([^\r\n]+(?:\r\n[ \t][^\r\n]+)*)/im.exec(messages[0].raw)[1]
    const subject = [...subjectHeader.matchAll(/=\?utf-8\?B\?([^?]+)\?=/gi)]
      .map(([, encoded]) => Buffer.from(encoded, 'base64').toString()).join('')
    assert.equal(subject, '[Quản lý nhân sự (HRM)] Mời bạn đặt mật khẩu tài khoản nhân viên')
    const fresh = client(base)
    await fresh('session')
    const login = { username: row.email, company_code: 'technova', password: 'Employee@123' }
    assert.equal((await fresh('login', login)).code, 401)
    assert.equal((await fresh('employee-password-info', { token: row.password_token })).code, 200)
    const credentials = { token: row.password_token, password: login.password, password_confirmation: login.password }
    assert.equal((await fresh('employee-password', credentials)).code, 200)
    assert.equal((await fresh('employee-password', credentials)).code, 404)
    assert.equal((await fresh('login', login)).code, 200)
    assert.equal((await fresh(optionsRoute)).errors.auth, 'forbidden')
    assert.equal((await fresh('employee-attendance')).code, 200)
    assert.equal((await hr('employees&q=no9%40example.test')).data.items[0].id, row.id)
  })

  await t.test('rechecks at save, rejects exhausted automatic codes, rolls back skills and avatar on failure', async () => {
    const before = timestampWithoutTtl(fixture)
    const files = readdirSync(avatars)
    const mailCount = messages.length
    assert.ok((await save({ email: 'NO9@example.test' })).errors.email)
    assert.ok((await save({ department_id: 999 })).errors.department_id)
    assert.ok((await save({ skills: ['unknown'] })).errors.skills)
    assert.equal((await save({ email: 'rollback46@example.test' }, hr, png)).code, 503)
    fixture.fixture('exhaust')
    assert.ok((await save({ email: 'exhaust46@example.test' })).errors.code)
    assert.deepEqual(timestampWithoutTtl(fixture), before)
    assert.deepEqual(readdirSync(avatars), files)
    assert.equal(messages.length, mailCount)
  })

  await t.test('serializes automatic, manual and email races, while allowing the same email in another tenant', async () => {
    // Tenant 2 has its own code series. Give each PHP process its own authenticated session.
    const secondTenant = await signIn(otherBase, 'hr@codewave.test')
    const department_id = (await tenantTwo(optionsRoute)).data.departments[0].value
    const both = async (left, right, accountA = hr, accountB = sameTenant) => {
      const release = await fixture.holdCompany(left.department_id ? 2 : 1)
      let settled = 0
      const results = Promise.allSettled([
        save(left, accountA).finally(() => settled++),
        save(right, accountB).finally(() => settled++),
      ])
      try {
        await delay(125)
        assert.equal(settled, 0, 'both submissions wait for their tenant lock')
      } finally {
        await release()
        await results
      }
      return (await results).map((outcome) => {
        if (outcome.status === 'rejected') throw outcome.reason
        return outcome.value
      })
    }
    const auto = await both({ department_id, email: 'auto1@example.test' }, { department_id, email: 'auto2@example.test' }, tenantTwo, secondTenant)
    assert.deepEqual(auto.map(({ code }) => code), [201, 201])
    const codes = auto.map(({ data }) => data.code).sort()
    assert.equal(Number(codes[1].slice(2)), Number(codes[0].slice(2)) + 1)
    const next = 'NV' + String(Number(codes[1].slice(2)) + 1).padStart(4, '0')
    const mixed = await both({ department_id, email: 'auto3@example.test' },
      { department_id, email: 'manual1@example.test', code: next }, tenantTwo, secondTenant)
    assert.equal(mixed[0].code, 201)
    if (mixed[1].code === 201) assert.notEqual(mixed[0].data.code, mixed[1].data.code)
    else assert.ok(mixed[1].errors.code)
    const manual = await both({ email: 'manual2@example.test', code: 'MANUAL46' },
      { email: 'manual3@example.test', code: 'MANUAL46' })
    assert.deepEqual(manual.map(({ code }) => code).sort(), [201, 422])
    assert.ok(manual.find(({ code }) => code === 422).errors.code)
    const email = await both({ email: 'emailrace@example.test', code: 'EMAIL46A' },
      { email: 'EMAILRACE@example.test', code: 'EMAIL46B' })
    assert.deepEqual(email.map(({ code }) => code).sort(), [201, 422])
    assert.ok(email.find(({ code }) => code === 422).errors.email)
    assert.equal((await save({ department_id }, tenantTwo)).code, 201)
    assert.equal(inspect().employees.filter(({ email }) => email === 'no9@example.test').length, 2)
    assert.equal(messages.length, inspect().employees.length)
  })

  await t.test('losing the response after commit preserves registration and rejects a duplicate without another invitation', async () => {
    const ctrl = new AbortController()
    const email = 'response-lost@example.test'
    const valuesToSave = { ...values, email, code: 'LOST46' }
    const mailCount = messages.length
    fixture.observeDelivery((record) => {
      if (record.recipient === email) ctrl.abort()
    })
    try {
      await assert.rejects(hr('employees', form(valuesToSave), { signal: ctrl.signal }), { name: 'AbortError' })
    } finally {
      fixture.observeDelivery(undefined)
    }
    assert.equal(inspect().employees.filter((row) => row.email === email).length, 1)
    assert.equal((await hr('employees', form(valuesToSave))).code, 422)
    assert.equal(messages.length, mailCount + 1)
  })

  await t.test('SMTP rejection and missing configuration preserve employee, skills, avatar and token', async () => {
    fixture.reject()
    const mailCount = messages.length
    const failed = await save({ code: 'SMTPFAIL', email: 'smtp-fail@example.test' }, hr, png)
    const unconfigured = await signIn(await fixture.serve(true), 'hr@technova.test')
    const missing = await save({ code: 'SMTPOFF', email: 'smtp-off@example.test' }, unconfigured)
    for (const result of [failed, missing]) {
      assert.equal(result.code, 201)
      assert.equal(result.data.email_delivery, 'failed')
      const state = inspect()
      const row = state.employees.find(({ id }) => id === result.data.id)
      assert.match(row.password_token, /^[a-f0-9]{64}$/)
      assert.equal(row.password, null)
      assert.equal(state.skills.filter(({ employee_id }) => employee_id === row.id).length, 2)
    }
    assert.ok(readdirSync(avatars).includes(inspect().employees.find(({ id }) => id === failed.data.id).avatar))
    assert.equal(messages.length, mailCount + 1)
    assert.equal(messages.at(-1).accepted, false)
  })
})
