import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

function client(base) {
  let cookie, csrf
  return async (route, data, { noCsrf = false, method, headers = {} } = {}) => {
    const form = data instanceof FormData
    const response = await fetch(`${base}/index.php?route=${route}`, {
      method: method ?? (data === undefined ? 'GET' : 'POST'),
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(csrf && !noCsrf && { 'X-CSRF-Token': csrf }),
        ...(data !== undefined && !form && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: form ? data : JSON.stringify(data),
      signal: AbortSignal.timeout(10000),
    })
    const payload = await response.json()
    assert.equal(payload.code, response.status)
    assert.equal(payload.success, response.ok)
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    csrf = payload.data?.csrf_token ?? csrf
    return payload
  }
}

async function login(actor, username, company_code = '', password = 'Demo@123') {
  await actor('session')
  return actor('login', { username, company_code, password })
}

function mail({ raw, recipient }, purpose) {
  const subjectHeader = /^Subject: ([^\r\n]+(?:\r\n[ \t][^\r\n]+)*)/im.exec(raw)[1]
  const subject = [...subjectHeader.matchAll(/=\?utf-8\?B\?([^?]+)\?=/gi)]
    .map(([, encoded]) => Buffer.from(encoded, 'base64').toString()).join('')
  assert.equal(subject, '[Quản lý nhân sự (HRM)] ' + (purpose === 'invite'
    ? 'Mời bạn đặt mật khẩu tài khoản nhân viên' : 'Đặt lại mật khẩu tài khoản nhân viên'))
  const parts = [...raw.matchAll(/Content-Transfer-Encoding: base64\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)(?=\r\n--)/gi)]
    .map(([, content]) => Buffer.from(content, 'base64').toString())
  assert.ok(parts.some((part) => part.includes('Tech &lt;Nova&gt; &amp; Co')))
  const text = parts.find((part) => part.includes('Tech <Nova> & Co'))
  assert.ok(text.includes('Mã công ty: technova') && text.includes(`Email đăng nhập: ${recipient}`))
  assert.ok(text.includes('72 giờ') && text.includes('Xin chào '))
  assert.equal(text.includes('Bộ phận nhân sự đã yêu cầu'), purpose === 'reset')
  return /http:\/\/127\.0\.0\.1:5173\/employee\/password\?token=([a-f0-9]{64})/.exec(text)[1]
}

function editForm({ employee: { id, has_password, avatar, ...values }, snapshot }, changes) {
  const form = new FormData()
  for (const [key, value] of Object.entries({ ...values, snapshot, ...changes })) {
    if (Array.isArray(value)) value.forEach((item) => form.append(key + '[]', item))
    else if (value !== null) form.append(key, value)
  }
  return form
}

test('No10 resend uses tenant-scoped HTTP, MySQL and loopback TLS SMTP', { timeout: 65000 }, async (t) => {
  const fixture = await startRegistrationFixture()
  t.after(() => fixture.close())
  const run = (mode) => fixture.run('employee-password-resend-fixture', mode)
  run('seed')
  const read = () => JSON.parse(run('inspect'))
  const row = (id) => read()[id]
  const hr = client(fixture.base)
  const secondBase = await fixture.serve()
  const otherHr = client(secondBase)
  const tenantTwo = client(secondBase)
  const guest = client(secondBase)
  assert.equal((await login(hr, 'hr@technova.test')).code, 200)
  assert.equal((await login(otherHr, 'hr@technova.test')).code, 200)
  assert.equal((await login(tenantTwo, 'hr@codewave.test')).code, 200)
  await guest('session')
  const detail = async (id) => (await hr('employee-edit&id=' + id)).data
  const route = (id) => 'employee-password-resend&id=' + id
  const resend = (id, { version, actor = hr, headers } = {}) =>
    actor(route(id), version ? { version } : undefined, { method: 'POST', headers })
  const info = (token) => guest('employee-password-info', { token })
  const nextPassword = 'No55New@123'
  const consume = (token) => guest('employee-password', {
    token, password: nextPassword, password_confirmation: nextPassword,
  })

  await t.test('denies wrong role, tenant, CSRF, method, status, session and forged fields', async () => {
    const admin = client(fixture.base)
    const employee = client(secondBase)
    assert.equal((await login(admin, 'admin')).code, 200)
    assert.equal((await login(employee, 'employee03@example.test', 'technova')).code, 200)
    run('resign')
    const before = row(2).token
    assert.equal((await hr(route(2))).code, 405)
    assert.equal((await hr(route(2), {}, { noCsrf: true })).errors.auth, 'csrf')
    assert.equal((await resend(2, { actor: guest })).errors.auth, 'unauthenticated')
    for (const actor of [admin, employee]) assert.equal((await resend(2, { actor })).errors.auth, 'forbidden')
    assert.deepEqual(await resend(2, { actor: tenantTwo }), await resend(99999, { actor: tenantTwo }))
    for (const id of ['0', '-1', 'x', '2147483648']) assert.equal((await resend(id)).code, 422)
    assert.equal((await resend(4)).errors.reason, 'employee_inactive')
    for (const body of [{ email: 'forged@example.test' }, { company_id: 2 }, { token: before }, { version: null }]) {
      assert.equal((await hr(route(2), body)).code, 422)
    }
    assert.equal((await resend('2&email=forged@example.test')).code, 422)
    fixture.fixture('lock')
    assert.equal((await resend(2, { actor: otherHr })).errors.auth, 'invalid_session')
    fixture.fixture('unlock')
    assert.equal((await login(otherHr, 'hr@technova.test')).code, 200)
    assert.equal(row(2).token, before)
    assert.equal(fixture.messages.length, 0)
  })

  await t.test('invite and reset send once after commit and preserve the old password until No13', async () => {
    for (const [id, purpose] of [[2, 'invite'], [3, 'reset']]) {
      const before = row(id)
      const version = (await detail(id)).password_email_version
      assert.equal((await info(before.token)).code, 200)
      const messageCount = fixture.messages.length
      let atDelivery
      fixture.observeDelivery(() => { atDelivery = row(id) })
      const result = await resend(id, { version, headers: { 'X-Forwarded-Host': 'forged.example.test' } })
      fixture.observeDelivery(undefined)
      assert.deepEqual(result.data, { id, email: before.email, purpose, email_delivery: 'sent' })
      assert.equal(fixture.messages.length, messageCount + 1)
      assert.equal(fixture.messages.at(-1).recipient, before.email)
      const token = mail(fixture.messages.at(-1), purpose)
      assert.equal(token, atDelivery.token)
      assert.notEqual(token, before.token)
      assert.ok(atDelivery.ttl >= 259190 && atDelivery.ttl <= 259200)
      assert.equal(atDelivery.password_digest, before.password_digest)
      assert.equal(atDelivery.last_login, before.last_login)
      assert.equal((await info(before.token)).code, 404)
      assert.equal((await info(token)).data.employee_email, before.email)
      if (purpose === 'invite') assert.equal(row(22).token, '16'.padStart(64, '0'))
      const employee = client(fixture.base)
      assert.equal((await login(employee, before.email, 'technova')).code, purpose === 'invite' ? 401 : 200)
      assert.equal((await consume(token)).code, 200)
      assert.equal((await consume(token)).code, 404)
      assert.equal(row(id).token, null)
      assert.equal(row(id).token_expired, null)
      assert.equal((await login(client(fixture.base), before.email, 'technova')).code, 401)
      assert.equal((await login(client(fixture.base), before.email, 'technova', nextPassword)).code, 200)
      if (purpose === 'invite') assert.equal((await resend(id, { version })).errors.reason, 'stale_email_action')
    }
  })

  await t.test('SMTP rejection, missing configuration, lost acknowledgement and rollback', async () => {
    for (const [configure, expected, attempts] of [
      [fixture.reject, 'failed', 1], [fixture.dropAcknowledgement, 'unknown', 1], [fixture.acceptMail, 'failed', 0],
    ]) {
      configure()
      const actor = attempts ? hr : client(await fixture.serve(true))
      if (!attempts) assert.equal((await login(actor, 'hr@technova.test')).code, 200)
      const before = row(5)
      const count = fixture.messages.length
      const result = await resend(5, { actor })
      assert.equal(result.data.email_delivery, expected)
      assert.doesNotMatch(result.message, /^Đã gửi/)
      assert.notEqual(row(5).token, before.token)
      assert.equal(row(5).password_digest, before.password_digest)
      assert.equal((await info(before.token)).code, 404)
      assert.equal(fixture.messages.length, count + attempts)
    }
    run('expire')
    assert.equal((await consume(row(5).token)).code, 404)
    const before = row(5)
    const count = fixture.messages.length
    run('break-write')
    assert.equal((await resend(5)).errors.reason, 'issuance_failed')
    run('restore-write')
    assert.equal(row(5).token, before.token)
    assert.equal(fixture.messages.length, count)
  })

  await t.test('concurrent resend and No13 mutations serialize on the current employee row', async () => {
    const count = fixture.messages.length
    const before = row(6)
    const [first, second] = await Promise.all([resend(6), resend(6, { actor: otherHr })])
    assert.deepEqual([first.data.email_delivery, second.data.email_delivery], ['sent', 'sent'])
    const tokens = fixture.messages.slice(count).map((message) => mail(message, 'reset'))
    const current = row(6).token
    assert.equal(tokens.length, 2)
    assert.equal(new Set(tokens).size, 2)
    assert.ok(tokens.includes(current))
    assert.equal((await info(tokens.find((token) => token !== current))).code, 404)
    assert.equal((await info(before.token)).code, 404)

    const [replacement, consumed] = await Promise.all([resend(6), consume(current)])
    assert.equal(replacement.data.email_delivery, 'sent')
    assert.ok([200, 404].includes(consumed.code))
    const final = row(6)
    assert.equal(final.token, mail(fixture.messages.at(-1), 'reset'))
    assert.equal(final.password_digest === before.password_digest, consumed.code === 404)
    assert.equal((await info(current)).code, 404)
    assert.equal((await info(final.token)).code, 200)
  })

  await t.test('a second request, consumption and profile changes can finish during SMTP', async () => {
    fixture.acceptMail()
    const withHeldMail = async (id, concurrent) => {
      const count = fixture.messages.length
      const arrived = Promise.withResolvers()
      const acknowledge = Promise.withResolvers()
      fixture.observeDelivery((message) => {
        fixture.observeDelivery(undefined)
        arrived.resolve(mail(message, 'reset'))
        return acknowledge.promise
      })
      const first = resend(id)
      const timeout = AbortSignal.timeout(4000)
      try {
        const token = await Promise.race([arrived.promise, new Promise((_, reject) =>
          timeout.addEventListener('abort', () => reject(timeout.reason), { once: true }))])
        await concurrent(token)
      } finally {
        acknowledge.resolve()
        fixture.observeDelivery(undefined)
        assert.equal((await first).data.email_delivery, 'sent')
      }
      assert.ok(fixture.messages.length - count <= 2)
    }
    const earlier = row(6).token
    await withHeldMail(6, async (firstToken) => {
      const version = (await otherHr('employee-edit&id=6')).data.password_email_version
      const [second, oldConsume] = await Promise.all([
        resend(6, { actor: otherHr, version }), consume(earlier),
      ])
      assert.equal(second.data.email_delivery, 'sent')
      assert.equal(oldConsume.code, 404)
      const finalToken = mail(fixture.messages.at(-1), 'reset')
      assert.notEqual(finalToken, firstToken)
      assert.equal((await info(firstToken)).code, 404)
      assert.equal((await consume(finalToken)).code, 200)
      assert.equal(row(6).token, null)
    })
    const beforeEdit = await detail(6)
    await withHeldMail(6, async (token) => {
      assert.equal((await otherHr('employee-edit&id=6', editForm(beforeEdit, { email: 'changed55@example.test' }))).code, 200)
      assert.equal((await info(token)).code, 404)
    })
    assert.equal((await resend(6, { version: beforeEdit.password_email_version })).errors.reason, 'stale_email_action')
    const beforeResign = await detail(5)
    await withHeldMail(5, async (token) => {
      const resigned = editForm(beforeResign, { status: 2, resign_date: beforeResign.employee.join_date })
      assert.equal((await otherHr('employee-edit&id=5', resigned)).code, 200)
      assert.equal((await consume(token)).code, 404)
    })
    assert.equal((await resend(5)).errors.reason, 'employee_inactive')

    fixture.run('employee-edit-fixture', 'race-employee')
    await withHeldMail(41, async (token) => {
      assert.equal((await otherHr('employee&id=41', undefined, { method: 'DELETE' })).code, 200)
      assert.equal((await info(token)).code, 404)
    })
    assert.equal((await resend(41)).code, 404)
  })
})
