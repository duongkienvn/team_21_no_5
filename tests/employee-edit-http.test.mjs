import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

function client(base) {
  let cookie, csrf
  return async (route, body, { withCsrf = true, method = body === undefined ? 'GET' : 'POST' } = {}) => {
    const multipart = body instanceof FormData
    const response = await fetch(`${base}/index.php?route=${route}`, {
      method,
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(csrf && withCsrf && { 'X-CSRF-Token': csrf }),
        ...(body !== undefined && !multipart && { 'Content-Type': 'application/json' }),
      },
      body: multipart ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const payload = await response.json()
    assert.equal(payload.code, response.status)
    assert.equal(payload.success, response.ok)
    csrf = payload.data?.csrf_token ?? csrf
    return payload
  }
}

async function login(base, username, company_code = '') {
  const request = client(base)
  await request('session')
  assert.equal((await request('login', { username, company_code, password: 'Demo@123' })).code, 200)
  return request
}

function form(values, bytes, filename = 'avatar.png') {
  const payload = new FormData()
  for (const [field, value] of Object.entries(values)) {
    if (Array.isArray(value)) value.forEach((item) => payload.append(field + '[]', item))
    else if (value !== null) payload.append(field, value)
  }
  if (bytes) payload.append('avatar', new Blob([bytes]), filename)
  return payload
}

function draft({ employee: { id, has_password, avatar, ...values }, snapshot }) {
  return { ...values, snapshot }
}

test('No10 authorization, read-only confirmation and atomic updates over HTTP', { timeout: 65000 }, async (t) => {
  const fixture = await startRegistrationFixture()
  t.after(() => fixture.close())
  const { base, avatars, messages } = fixture
  const run = (mode) => fixture.run('employee-edit-fixture', mode)
  const inspect = () => JSON.parse(run('inspect'))
  run('seed')
  const hr = await login(base, 'hr@technova.test')
  const tenantTwo = await login(base, 'hr@codewave.test')
  const employee = await login(base, 'employee02@example.test', 'technova')
  const admin = await login(base, 'admin')
  const guest = client(base)
  await guest('session')
  const route = 'employee-edit&id=2'
  const validate = 'employee-edit-validate&id=2'
  const detail = async () => {
    const response = await hr(route)
    assert.equal(response.code, 200)
    return response.data
  }
  const initial = await detail()
  const values = draft(initial)
  const baseline = inspect()
  const png = execFileSync(process.env.PHP_BIN || 'php', ['-r', 'imagepng(imagecreatetruecolor(2, 2));'])
  const preview = (changes = {}) => hr(validate, { ...values, ...changes })
  const save = (changes = {}, bytes) => hr(route, form({ ...values, ...changes }, bytes))

  await t.test('active HR only, tenant scope, methods, CSRF and field allowlist', async () => {
    assert.equal(initial.employee.has_password, true)
    assert.equal((await hr('employee-edit&id=20')).data.employee.has_password, false)
    assert.equal(initial.options.departments.length, 4)
    assert.match(initial.snapshot, /^[a-f0-9]{64}$/)
    assert.doesNotMatch(JSON.stringify(initial), /"(password|password_token|token_expired|company_id|last_login)"\s*:/)
    assert.equal((await guest(route)).code, 403)
    for (const actor of [employee, admin]) assert.equal((await actor(route)).errors.auth, 'forbidden')
    for (const request of [tenantTwo(route), tenantTwo(validate, values), tenantTwo(route, form(values)),
      hr('employee-edit&id=999999')]) assert.equal((await request).code, 404)
    assert.equal((await hr('employee-edit&id=0')).code, 422)
    assert.equal((await hr(validate)).code, 405)
    assert.equal((await hr(route, values)).code, 415)
    assert.equal((await hr(validate, values, { withCsrf: false })).errors.auth, 'csrf')
    assert.equal((await hr(route, form(values), { withCsrf: false })).errors.auth, 'csrf')
    for (const key of ['company_id', 'id', 'password', 'last_login', 'password_token', 'token_expired']) {
      assert.ok((await preview({ [key]: 'forged' })).errors.fields)
      assert.ok((await save({ [key]: 'forged' })).errors.fields)
    }
    fixture.fixture('lock')
    assert.equal((await hr(route)).code, 403)
    fixture.fixture('unlock')
    await hr('session')
    assert.equal((await hr('login', { username: 'hr@technova.test', company_code: '', password: 'Demo@123' })).code, 200)
  })

  await t.test('shared validation, date boundaries, manager rule and confirmation with no writes', async () => {
    assert.equal((await preview()).code, 200)
    const duplicate = await preview({ code: 'LEGACY9999', email: 'employee01@example.test' })
    assert.ok(duplicate.errors.code && duplicate.errors.email)
    assert.equal((await preview({ email: ' CROSS54@example.test ', code: 'CROSS54' })).data.values.email, 'cross54@example.test')
    for (const [field, value] of Object.entries({
      code: '', name: 'ệ'.repeat(101), email: 'invalid', phone: '1234567890', birthday: '2000-02-30',
      gender: 4, department_id: 5, job_title: 0, level: 8, contract_type: 5, skills: ['unknown'],
      join_date: '9999-12-31', leave_days_per_year: 0.2, status: 0,
    })) assert.ok((await preview({ [field]: value })).errors[field], field)
    for (const resign_date of ['', '2026-08-31', '2026-09-31']) {
      assert.ok((await preview({ status: 2, resign_date })).errors.resign_date)
    }
    for (const resign_date of [values.join_date, '2090-12-31']) {
      assert.equal((await preview({ status: 2, resign_date })).data.values.resign_date, resign_date)
    }
    assert.equal((await preview({ status: 1, resign_date: '2026-09-01' })).data.values.resign_date, null)
    const manager = draft((await hr('employee-edit&id=1')).data)
    assert.ok((await hr('employee-edit-validate&id=1', { ...manager, status: 2, resign_date: manager.join_date })).errors.status)
    assert.ok((await hr('employee-edit&id=1', form({ ...manager, status: 2, resign_date: manager.join_date }))).errors.status)
    const reviewed = await hr(validate, form({ ...values, skills: ['PHP', 'JS', 'PHP'] }, png))
    assert.equal(reviewed.code, 200)
    assert.equal(reviewed.data.avatar_extension, 'png')
    assert.equal(reviewed.data.values.skills.length, 2)
    assert.equal(reviewed.data.labels.skills.length, 2)
    assert.deepEqual(await detail(), initial)
    assert.deepEqual(inspect(), baseline)
    assert.deepEqual(readdirSync(avatars), [])
  })

  await t.test('final validation, skill failure rollback, replacement and stale snapshot', async () => {
    assert.equal((await save()).code, 200)
    assert.ok((await save({ code: '' })).errors.code)
    assert.ok((await save({}, Buffer.from('not a PNG'))).errors.avatar)
    assert.ok((await save({}, Buffer.alloc(2 * 1024 * 1024 + 1))).errors.avatar)
    const rollback = await save({ email: 'rollback46@example.test', skills: ['PHP', 'JS'] }, png)
    assert.equal(rollback.code, 503)
    assert.equal(rollback.errors.reason, 'edit_unavailable')
    assert.deepEqual(await detail(), initial)
    assert.deepEqual(inspect(), baseline)
    assert.deepEqual(readdirSync(avatars), [])
    const updated = await save({ email: 'cross54@example.test', code: 'CROSS54', skills: ['JS', 'PHP', 'PHP'],
      leave_days_per_year: 0 }, png)
    assert.equal(updated.code, 200)
    const current = await detail()
    assert.equal(current.employee.email, 'cross54@example.test')
    assert.deepEqual(new Set(current.employee.skills), new Set(['JS', 'PHP']))
    assert.deepEqual(readdirSync(avatars), [current.employee.avatar])
    assert.deepEqual(inspect(), { ...baseline, pending: false })
    assert.equal((await guest('employee-password-info', { token: 'e'.repeat(64) })).code, 404)
    assert.equal((await preview()).errors.reason, 'stale_edit')
    assert.equal((await save({ name: 'Stale writer' })).errors.reason, 'stale_edit')
    assert.equal((await employee('employee-leave-options&year=2026')).data.leave.annual_remaining, -0.5)

    const swapped = await hr(route, form({ ...draft(current), skills: [] }, png))
    assert.equal(swapped.code, 200)
    const swappedAvatar = swapped.data.employee.avatar
    assert.notEqual(swappedAvatar, current.employee.avatar)
    assert.deepEqual(readdirSync(avatars), [swappedAvatar])
    run('share-avatar')
    const shared = await hr(route, form(draft(await detail()), png))
    assert.equal(shared.code, 200)
    assert.ok(readdirSync(avatars).includes(swappedAvatar))
    assert.deepEqual(shared.data.employee.skills, [])
  })

  await t.test('resignation revokes existing sessions and token while preserving history', async () => {
    run('reissue')
    assert.equal((await guest('employee-password-info', { token: 'f'.repeat(64) })).code, 200)
    const day = (await detail()).employee.join_date
    const resigned = await hr(route, form({ ...draft(await detail()), status: 2, resign_date: '2090-12-31' }))
    assert.equal(resigned.code, 200)
    assert.equal((await employee('employee-attendance-check-in', {})).code, 403)
    assert.equal((await employee('employee-leave-create', {})).code, 403)
    assert.equal((await guest('login', { username: 'cross54@example.test', company_code: 'technova', password: 'Demo@123' })).code, 401)
    assert.equal((await guest('employee-password-info', { token: 'f'.repeat(64) })).code, 404)
    const sameDay = await hr(route, form({ ...draft(await detail()), status: 2, resign_date: day }))
    assert.equal(sameDay.code, 200)
    const grid = (month) => hr(`attendance-grid&month=${month}&q=CROSS54`)
    assert.ok((await grid('2026-09')).data.items.some(({ id }) => id === 2))
    assert.ok(!(await grid('2026-10')).data.items.some(({ id }) => id === 2))
    const returned = await hr(route, form({ ...draft(await detail()), status: 1 }))
    assert.equal(returned.data.employee.resign_date, null)
    assert.ok((await grid('2026-10')).data.items.some(({ id }) => id === 2))
    assert.deepEqual(inspect(), { ...baseline, pending: false })
    assert.equal(messages.length, 0)
  })

  await t.test('two independent writers cannot commit over the same snapshot', async () => {
    const otherHr = await login(await fixture.serve(), 'hr@technova.test')
    const current = draft(await detail())
    const attempts = await Promise.all([
      hr(route, form({ ...current, name: 'Tên cập nhật A' })),
      otherHr(route, form({ ...current, name: 'Tên cập nhật B' })),
    ])
    assert.deepEqual(attempts.map(({ code }) => code).sort(), [200, 409])
    const [accepted] = attempts.filter(({ code }) => code === 200)
    const [conflict] = attempts.filter(({ code }) => code === 409)
    assert.equal(conflict.errors.reason, 'stale_edit')
    assert.equal((await detail()).employee.name, accepted.data.employee.name)
  })

  await t.test('employee edit serializes with deletion, link consumption, punches and leave writes', async () => {
    const otherBase = await fixture.serve()
    const otherHr = await login(otherBase, 'hr@technova.test')
    const route41 = 'employee-edit&id=41'
    const history = () => JSON.parse(run('race-history'))
    run('race-employee')
    const first = draft((await hr(route41)).data)
    const [edited, deleted] = await Promise.all([
      hr(route41, form({ ...first, name: 'Concurrent edit' })),
      otherHr('employee&id=41', undefined, { method: 'DELETE' }),
    ])
    assert.ok([200, 404].includes(edited.code))
    assert.equal(deleted.code, 200)
    assert.equal((await hr(route41)).code, 404)

    run('reissue')
    const setup = client(otherBase)
    await setup('session')
    const before = draft(await detail())
    const password = 'FixtureNew54@123'
    const [saved, consumed] = await Promise.all([
      hr(route, form({ ...before, email: 'after-consume54@example.test' })),
      setup('employee-password', { token: 'f'.repeat(64), password, password_confirmation: password }),
    ])
    assert.equal(saved.code, 200)
    assert.ok([200, 404].includes(consumed.code))
    assert.equal((await setup('employee-password-info', { token: 'f'.repeat(64) })).code, 404)
    const check = await setup('login', {
      username: saved.data.employee.email,
      company_code: 'technova',
      password: consumed.code === 200 ? password : 'Demo@123',
    })
    assert.equal(check.code, 200)

    // Use a new fixture row without historical leave or punches.
    run('race-employee')
    const current = () => hr(route41).then(({ data }) => draft(data))
    const punchActor = client(otherBase)
    await punchActor('session')
    const fixturePassword = consumed.code === 200 ? password : 'Demo@123'
    const credentials = { username: 'race54@example.test', company_code: 'technova', password: fixturePassword }
    assert.equal((await punchActor('login', credentials)).code, 200)
    const { today } = (await punchActor('employee-leave-options')).data
    const resign = (values) => hr(route41, form({ ...values, status: 2, resign_date: today }))
    const punchDraft = await current()
    const [punch, firstResign] = await Promise.all([
      punchActor('employee-attendance-check-in', { expected_date: today }),
      resign(punchDraft),
    ])
    assert.equal(firstResign.code, 200)
    assert.ok([200, 403].includes(punch.code))
    assert.equal((await punchActor('employee-attendance-check-in', { expected_date: today })).code, 403)
    assert.equal((await hr(route41, form({ ...await current(), status: 1 }))).code, 200)

    const leaveActor = client(otherBase)
    await leaveActor('session')
    assert.equal((await leaveActor('login', credentials)).code, 200)
    const nextMonday = new Date(today + 'T00:00:00Z')
    nextMonday.setUTCDate(nextMonday.getUTCDate() + (8 - nextMonday.getUTCDay()) % 7 + 7)
    const nextDate = nextMonday.toISOString().slice(0, 10)
    const leave = { leave_type: 1, start_date: nextDate, end_date: nextDate, half_day: 0, reason: 'Fixture race' }
    assert.equal((await leaveActor('employee-leave-validate', leave)).code, 200)
    const leaveDraft = await current()
    const [created, secondResign] = await Promise.all([leaveActor('employee-leave-create', leave), resign(leaveDraft)])
    assert.equal(secondResign.code, 200)
    assert.ok([201, 403].includes(created.code))
    assert.equal((await leaveActor('employee-leave-create', leave)).code, 403)
    const writes = history()
    if (punch.code === 200) assert.equal(writes.punches, 1)
    else assert.ok([0, 1].includes(writes.punches), 'A punch can commit before response-time eligibility is checked.')
    assert.equal(writes.leaves, Number(created.code === 201))
  })
})
