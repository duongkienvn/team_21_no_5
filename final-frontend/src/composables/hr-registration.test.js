import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope } from 'vue'
import { validateRegistration, useHrRegistration } from './hr-registration.js'
import { ApiError } from '../services/api.js'

const values = {
  company_name: '  Công ty mẫu  ',
  company_code: 'sample-company',
  email: ' HR@registration.test ',
  password: 'RegistrationFixture9',
  password_confirmation: 'RegistrationFixture9',
  name: ' Người quản lý ',
}
const review = {
  company_name: 'Công ty mẫu',
  company_code: 'sample-company',
  email: 'HR@registration.test',
  name: 'Người quản lý',
  avatar: null,
}
const completion = { registered: true, email: review.email, avatar_cleanup: 'none' }
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
function setup(t, service = { validate: async () => review, register: async () => completion }) {
  const scope = effectScope(),
    revoked = []
  const state = scope.run(() =>
    useHrRegistration(service, {
      createObjectURL: () => 'blob:owned-preview',
      revokeObjectURL: (url) => revoked.push(url),
    }),
  )
  Object.assign(state.draft.value, values)
  t.after(() => scope.stop())
  return { state, scope, revoked }
}

test('client validation preserves Unicode passwords, checks every field and keeps the server authoritative', () => {
  assert.deepEqual(validateRegistration(values), {})
  const password = '𐐀'.repeat(31) + '9'
  assert.deepEqual(
    validateRegistration({ ...values, password, password_confirmation: password }),
    {},
  )
  const errors = validateRegistration({
    company_name: '',
    company_code: 'AB',
    email: 'not-email',
    password: '1234567',
    password_confirmation: '',
    name: 'ấ'.repeat(51),
  })
  assert.deepEqual(Object.keys(errors).sort(), [
    'company_code',
    'company_name',
    'email',
    'name',
    'password',
    'password_confirmation',
  ])
  assert.ok(validateRegistration({ ...values, company_code: 'bad_code' }).company_code)
  assert.ok(
    validateRegistration({
      ...values,
      password: 'onlyletters',
      password_confirmation: 'onlyletters',
    }).password,
  )
  assert.ok(
    validateRegistration({ ...values, password_confirmation: 'Other9' }).password_confirmation,
  )
})

test('confirm is read-only, edit preserves fields and completion clears credentials and avatar URLs', async (t) => {
  const sent = []
  const { state, revoked } = setup(t, {
    validate: async (fields, file) => {
      sent.push(['validate', fields.company_name, file?.name])
      return { ...review, avatar: 'gif' }
    },
    register: async (fields, file) => {
      sent.push(['register', fields.password, file?.name])
      return completion
    },
  })
  const file = new File(['image fixture'], 'avatar.gif', { type: 'image/gif' })
  state.selectAvatar(file)
  await state.confirm()
  assert.equal(state.step.value, 2)
  assert.deepEqual(
    sent.map(([action]) => action),
    ['validate'],
  )
  assert.equal(state.review.value.company_name, review.company_name)
  assert.equal(Object.hasOwn(state.review.value, 'password'), false)
  state.edit()
  assert.equal(state.draft.value.password, values.password)
  assert.equal(state.avatar.value, file)
  await state.confirm()
  await state.register()
  assert.equal(state.step.value, 3)
  assert.equal(state.completedEmail.value, completion.email)
  assert.equal(state.draft.value.password, '')
  assert.equal(state.draft.value.password_confirmation, '')
  assert.equal(state.avatar.value, null)
  assert.equal(state.preview.value, '')
  assert.deepEqual(revoked, ['blob:owned-preview'])
})

test('invalid avatars fail locally and replacing or disposing a preview revokes its owned URL', (t) => {
  const { state, scope, revoked } = setup(t)
  state.selectAvatar(new File(['x'], 'avatar.svg', { type: 'image/svg+xml' }))
  assert.ok(state.errors.value.avatar)
  assert.equal(state.avatar.value, null)
  state.selectAvatar(
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
  )
  assert.ok(state.errors.value.avatar)
  state.selectAvatar(new File(['x'], 'a.png', { type: 'image/png' }))
  state.selectAvatar(new File(['y'], 'b.jpg', { type: 'image/jpeg' }))
  assert.equal(revoked.length, 1)
  scope.stop()
  assert.equal(revoked.length, 2)
  assert.equal(state.draft.value.password, '')
})

test('pending confirmation and registration reject duplicate submissions', async (t) => {
  const validation = deferred(),
    registration = deferred()
  let validations = 0,
    writes = 0
  const { state } = setup(t, {
    validate: () => {
      validations++
      return validation.promise
    },
    register: () => {
      writes++
      return registration.promise
    },
  })
  const first = state.confirm()
  await state.confirm()
  assert.equal(validations, 1)
  assert.equal(state.busy.value, true)
  validation.resolve(review)
  await first
  const write = state.register()
  await state.register()
  assert.equal(writes, 1)
  registration.resolve(completion)
  await write
  await state.register()
  assert.equal(writes, 1)
})

test('server field errors return to input, while a known mail rejection permits only deliberate retry', async (t) => {
  let calls = 0
  const { state } = setup(t, {
    validate: async () => review,
    register: async () => {
      if (++calls === 1)
        throw new ApiError('Kiểm tra lại.', 422, { email: 'Email đã được đăng ký.' })
      if (calls === 2)
        throw new ApiError('Không gửi được email kích hoạt, vui lòng thử lại sau.', 502, {
          reason: 'registration_mail_failed',
          mail_outcome: 'not_submitted',
        })
      return completion
    },
  })
  await state.confirm()
  await state.register()
  assert.equal(state.step.value, 1)
  assert.ok(state.errors.value.email)
  assert.equal(state.draft.value.password, values.password)
  await state.confirm()
  await state.register()
  assert.equal(state.step.value, 2)
  assert.equal(state.uncertain.value, false)
  assert.match(state.error.value, /Không gửi được/)
  await state.register()
  assert.equal(state.step.value, 3)
})

test('network loss and uncertain mail or commit block automatic or repeated registration', async (t) => {
  for (const error of [
    new ApiError('offline'),
    new ApiError('uncertain', 503, { reason: 'registration_outcome_unknown' }),
    new ApiError('mail uncertain', 502, {
      reason: 'registration_mail_failed',
      mail_outcome: 'unknown',
    }),
  ]) {
    let writes = 0
    const { state } = setup(t, {
      validate: async () => review,
      register: async () => {
        writes++
        throw error
      },
    })
    await state.confirm()
    await state.register()
    await state.register()
    state.edit()
    assert.equal(writes, 1)
    assert.equal(state.uncertain.value, true)
    assert.equal(state.step.value, 2)
    assert.match(state.error.value, /kiểm tra email/i)
    if (error.errors?.reason === 'registration_mail_failed')
      assert.ok(state.error.value.includes(error.message))
  }
})

test('unmount ignores stale responses, and changed identity or security state clears sensitive fields', async (t) => {
  const response = deferred()
  const { state, scope } = setup(t, {
    validate: () => response.promise,
    register: async () => completion,
  })
  const confirming = state.confirm()
  scope.stop()
  response.resolve(review)
  await confirming
  assert.equal(state.step.value, 1)
  assert.equal(state.draft.value.password, '')
  const denied = setup(t, {
    validate: async () => {
      throw new ApiError('Already signed in', 403, { auth: 'authenticated', redirect: '/hr/home' })
    },
    register: async () => completion,
  }).state
  await denied.confirm()
  assert.equal(denied.redirect.value, '/hr/home')
  assert.equal(denied.draft.value.password, '')
  const expired = setup(t, {
    validate: async () => {
      throw new ApiError('csrf', 403, { auth: 'csrf' })
    },
    register: async () => completion,
  }).state
  await expired.confirm()
  assert.equal(expired.draft.value.password, '')
  assert.equal(expired.step.value, 1)
})
