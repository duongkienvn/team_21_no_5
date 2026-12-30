import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { ApiError } from '../services/api.js'
import {
  hrPasswordChangeService,
  useHrPasswordChange,
  validateHrPasswordChange,
} from './hr-password-change.js'

const values = (
  new_password = 'ChangedPass9',
  current_password = 'Demo@123',
  confirm_password = new_password,
) => ({ current_password, new_password, confirm_password })
const session = {
  authenticated: true,
  identity: { id: 1, company_id: 1, role: 'hr', name: 'HR' },
  csrf_token: 'a'.repeat(64),
}
function setup(t, change, onSession = () => {}) {
  const scope = effectScope(),
    owner = ref('hr:1')
  const state = scope.run(() =>
    useHrPasswordChange({ service: { change }, sessionKey: () => owner.value, onSession }),
  )
  t.after(() => scope.stop())
  return { state, owner, scope }
}
const settled = () => new Promise(setImmediate)

test('password rules use Unicode code points without trimming and reject malformed fields', () => {
  for (const password of ['Abcdef12', 'ắ'.repeat(31) + '1', '😀'.repeat(30) + 'A9', ' Abcde12 '])
    assert.deepEqual(validateHrPasswordChange(values(password)), {})
  for (const password of ['Abcdef1', 'A'.repeat(32) + '1'])
    assert.equal(
      validateHrPasswordChange(values(password)).new_password,
      'Mật khẩu từ 8 đến 32 ký tự.',
    )
  for (const password of ['abcdefgh', '12345678'])
    assert.equal(
      validateHrPasswordChange(values(password)).new_password,
      'Mật khẩu phải có cả chữ và số.',
    )
  for (const field of ['current_password', 'new_password', 'confirm_password']) {
    assert.ok(validateHrPasswordChange({ ...values(), [field]: '' })[field])
    for (const value of [[], null, {}, '\ud800', 'Invalid\0text', 'x'.repeat(4097)])
      assert.equal(
        validateHrPasswordChange({ ...values(), [field]: value })[field],
        'Giá trị phải là chuỗi văn bản hợp lệ.',
      )
  }
  assert.equal(
    validateHrPasswordChange(values('Demo@123')).new_password,
    'Mật khẩu mới phải khác mật khẩu hiện tại.',
  )
  assert.equal(
    validateHrPasswordChange(values('ChangedPass9', 'Demo@123', 'Mismatch9')).confirm_password,
    'Mật khẩu nhập lại không khớp.',
  )
})

test('validation prevents writes; pending guard and canonical session update precede success cleanup', async (t) => {
  let calls = 0,
    finish,
    canonical
  const { state } = setup(
    t,
    () => {
      calls++
      return new Promise((r) => {
        finish = r
      })
    },
    (data) => {
      canonical = data
    },
  )
  await state.submit()
  assert.equal(calls, 0)
  Object.assign(state.form, values())
  const saving = state.submit()
  await state.submit()
  assert.equal(calls, 1)
  assert.equal(state.saving.value, true)
  assert.equal(canonical, undefined)
  finish(session)
  await saving
  assert.equal(canonical, session)
  assert.equal(state.success.value, 'Đã đổi mật khẩu.')
  assert.ok(Object.values(state.form).every((value) => value === ''))
  assert.equal(state.saving.value, false)
})

for (const [label, error] of [
  [
    'wrong current',
    new ApiError('Invalid', 422, { current_password: 'Mật khẩu hiện tại không đúng.' }),
  ],
  [
    'confirmed rollback',
    new ApiError('Unavailable', 503, { reason: 'password_change_unavailable' }),
  ],
  ['rate limit', new ApiError('Vui lòng thử lại sau.', 429, { retry_after: 600 })],
])
  test(`${label} remains a confirmed failure and permits an explicit corrected retry`, async (t) => {
    let calls = 0
    const { state } = setup(t, async () => {
      if (++calls === 1) throw error
      return session
    })
    Object.assign(state.form, values())
    await state.submit()
    assert.equal(state.blocked.value, false)
    assert.equal(state.success.value, '')
    if (error.status === 422)
      assert.equal(state.errors.value.current_password, error.errors.current_password)
    await state.submit()
    assert.equal(calls, 2)
    assert.equal(state.success.value, 'Đã đổi mật khẩu.')
  })

for (const [label, error] of [
  ['network', new ApiError('Network unavailable')],
  ['commit unknown', new ApiError('Unknown', 503, { reason: 'outcome_unknown' })],
  ['CSRF', new ApiError('CSRF', 403, { auth: 'csrf' })],
  [
    'post-commit session failure',
    new ApiError('Session failed', 403, {
      auth: 'invalid_session',
      reason: 'password_session_failed',
    }),
  ],
])
  test(`${label} clears secrets and blocks all mutation retries pending reauthentication`, async (t) => {
    let calls = 0
    const { state } = setup(t, async () => {
      calls++
      throw error
    })
    Object.assign(state.form, values())
    await state.submit()
    assert.equal(state.blocked.value, true)
    assert.ok(Object.values(state.form).every((value) => value === ''))
    Object.assign(state.form, values())
    await state.submit()
    await settled()
    assert.equal(calls, 1)
    assert.equal(state.success.value, '')
  })

for (const [label, response] of [
  [
    'malformed JSON 200',
    () => new Response('<html>Broken acknowledgement</html>', { status: 200 }),
  ],
  ['truncated JSON 200', () => new Response('{"success":true,', { status: 200 })],
  ['invalid envelope 201', () => Response.json({ message: 'No envelope' }, { status: 201 })],
  ['invalid envelope 299', () => Response.json({ success: true }, { status: 299 })],
  ['empty 204', () => new Response(null, { status: 204 })],
  [
    'invalid session payload',
    () => Response.json({ success: true, code: 200, message: 'OK', errors: {}, data: {} }),
  ],
])
  test(`${label} through the real API client cannot acknowledge success or trigger a replay`, async (t) => {
    const originalFetch = globalThis.fetch
    t.after(() => {
      globalThis.fetch = originalFetch
    })
    let calls = 0
    globalThis.fetch = async (url, options) => {
      calls++
      assert.match(url, /route=hr-password-change/)
      const body = JSON.parse(options.body)
      assert.ok(body.new_password === 'ChangedPass9')
      assert.deepEqual(Object.keys(body).sort(), [
        'confirm_password',
        'current_password',
        'new_password',
      ])
      assert.equal(options.credentials, 'include')
      return response()
    }
    const { state } = setup(t, hrPasswordChangeService.change)
    Object.assign(state.form, values())
    await state.submit()
    assert.equal(state.blocked.value, true)
    assert.equal(state.success.value, '')
    assert.ok(Object.values(state.form).every((value) => value === ''))
    Object.assign(state.form, values())
    await state.submit()
    assert.equal(calls, 1)
  })

test('logout/session invalidation and disposal erase secrets and discard late success/error responses', async (t) => {
  for (const dispose of [false, true]) {
    let finish,
      canonical = 0
    const { state, owner, scope } = setup(
      t,
      () =>
        new Promise((r) => {
          finish = r
        }),
      () => canonical++,
    )
    Object.assign(state.form, values())
    const saving = state.submit()
    if (dispose) scope.stop()
    else owner.value = null
    assert.ok(Object.values(state.form).every((value) => value === ''))
    finish(session)
    await saving
    assert.equal(canonical, 0)
    assert.equal(state.success.value, '')
  }
})
