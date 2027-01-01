import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { configureApiAuth } from '../services/api.js'
import { useEmployeePasswordChange } from './employee-password-change.js'

const csrfToken = 'a'.repeat(64)
const identity = {
  role: 'employee',
  id: 1,
  company_id: 2,
  logged_in_at: '2027-01-01 12:00:00',
  name: 'Employee',
  code: 'E1',
}
const company = { id: 2, code: 'TEST', name: 'Fixture company' }
const data = {
  authenticated: true,
  role: 'employee',
  identity,
  company,
  csrf_token: csrfToken,
  logged_in_at: identity.logged_in_at,
  display_name: identity.name,
  employee_code: identity.code,
  avatar: null,
}
const values = {
  current_password: 'Original9',
  new_password: ' NewPassword9 ',
  confirm_password: ' NewPassword9 ',
}
const response = (result = data, status = 200, errors = {}) =>
  Response.json(
    { success: status === 200, code: status, data: result, message: 'Fixture', errors },
    { status },
  )

function setup(t, reply) {
  const originalFetch = globalThis.fetch
  const owner = ref('employee:2:1')
  const scope = effectScope()
  const applied = []
  let calls = 0
  configureApiAuth({
    getCsrfToken: () => csrfToken,
    onUnauthorized: () => {
      owner.value = null
    },
  })
  globalThis.fetch = (url, options) => {
    calls++
    assert.equal(new URL(url).searchParams.get('route'), 'employee-password-change')
    assert.equal(options.credentials, 'include')
    assert.equal(options.headers.get('X-CSRF-Token'), csrfToken)
    assert.deepEqual(JSON.parse(options.body), values)
    return reply()
  }
  const state = scope.run(() =>
    useEmployeePasswordChange({
      sessionKey: () => owner.value,
      getSession: () => ({ identity, company, csrfToken }),
      onSession: (canonical) => applied.push(canonical),
    }),
  )
  t.after(() => {
    scope.stop()
    globalThis.fetch = originalFetch
    configureApiAuth({})
  })
  return { state, applied, calls: () => calls }
}

test('employee submit validates before POST and applies canonical auth once', async (t) => {
  let finish
  const { state, applied, calls } = setup(t, () => new Promise((resolve) => (finish = resolve)))
  Object.assign(state.form, values, { confirm_password: 'Mismatch9' })
  await state.submit()
  assert.ok(state.errors.value.confirm_password)
  assert.equal(calls(), 0)
  Object.assign(state.form, values)
  const saving = state.submit()
  await state.submit()
  assert.ok(state.saving.value)
  assert.equal(calls(), 1)
  finish(response())
  await saving
  assert.deepEqual(applied, [data])
  assert.equal(state.success.value, 'Đã đổi mật khẩu.')
  assert.ok(Object.values(state.form).every((value) => value === ''))
})

test('wrong current stays a field error and permits an explicit retry', async (t) => {
  let fail = true
  const { state, calls } = setup(t, async () =>
    fail ? response(null, 422, { current_password: 'Mật khẩu hiện tại không đúng.' }) : response(),
  )
  Object.assign(state.form, values)
  await state.submit()
  assert.equal(state.errors.value.current_password, 'Mật khẩu hiện tại không đúng.')
  fail = false
  await state.submit()
  assert.equal(calls(), 2)
  assert.equal(state.success.value, 'Đã đổi mật khẩu.')
})

for (const [label, reply, blocked] of [
  [
    'wrong tenant acknowledgement',
    () => response({ ...data, company: { ...company, id: 9 } }),
    true,
  ],
  ['changed CSRF', () => response({ ...data, csrf_token: 'b'.repeat(64) }), true],
  ['truncated acknowledgement', () => new Response('{', { status: 200 }), true],
  ['lost response', () => Promise.reject(new Error('Disconnected')), true],
  ['unknown commit', () => response(null, 503, { reason: 'outcome_unknown' }), true],
  ['expired session', () => response(null, 403, { auth: 'invalid_session' }), false],
]) {
  test(label + ' clears secrets and prevents replay', async (t) => {
    const { state, applied, calls } = setup(t, reply)
    Object.assign(state.form, values)
    await state.submit()
    assert.equal(state.blocked.value, blocked)
    assert.deepEqual(applied, [])
    assert.equal(state.success.value, '')
    assert.ok(Object.values(state.form).every((value) => value === ''))
    Object.assign(state.form, values)
    await state.submit()
    assert.equal(calls(), 1)
  })
}
