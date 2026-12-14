import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { ApiError } from '../services/api.js'
import {
  passwordToken,
  validateEmployeePassword,
  useEmployeePassword,
} from './employee-password.js'

const token = 'a'.repeat(64)
const csrf = 'c'.repeat(64)
const identity = {
  company_name: 'Công ty Alpha',
  company_code: 'pw-alpha',
  employee_code: 'PW101',
  employee_name: 'Nguyễn Minh An',
  employee_email: 'shared@password.example.test',
}
const invalid = () => new ApiError('raw provider error', 404, { link: 'invalid' })
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
function setup(t, overrides = {}, initialToken) {
  const requests = []
  const client = {
    async get(route, options) {
      requests.push({ route, options })
      return { data: { csrf_token: csrf } }
    },
    async post(route, body, options) {
      requests.push({ route, body, options })
      return { data: identity }
    },
    ...overrides,
  }
  const scope = effectScope(),
    source = ref(arguments.length < 3 ? token : initialToken)
  const page = scope.run(() => useEmployeePassword(source, client))
  t.after(() => scope.stop())
  return { page, source, requests, scope }
}
function fill(page, password = 'Password@123') {
  page.form.password = page.form.password_confirmation = password
}

test('token parser rejects repeated/scalar malformed query values without coercion', () => {
  assert.equal(passwordToken(token), token)
  for (const value of [
    undefined,
    null,
    [],
    [token],
    {},
    123,
    '',
    'a'.repeat(63),
    token + '\n',
    'G'.repeat(64),
  ])
    assert.equal(passwordToken(value), null)
})
test('password validation follows the Vietnamese contract, Unicode length and exact confirmation', () => {
  assert.deepEqual(validateEmployeePassword({ password: '', password_confirmation: '' }), {
    password: 'Hãy nhập mật khẩu.',
    password_confirmation: 'Hãy nhập lại mật khẩu.',
  })
  for (const password of ['Short12', 'a1' + 'x'.repeat(31)])
    assert.equal(
      validateEmployeePassword({ password, password_confirmation: password }).password,
      'Mật khẩu từ 8 đến 32 ký tự.',
    )
  for (const password of ['abcdefgh', '12345678'])
    assert.equal(
      validateEmployeePassword({ password, password_confirmation: password }).password,
      'Mật khẩu phải có cả chữ và số.',
    )
  assert.equal(
    validateEmployeePassword({ password: 'Password123', password_confirmation: 'Other123' })
      .password_confirmation,
    'Mật khẩu nhập lại không khớp.',
  )
  for (const password of ['Abcdefg1', 'ậ'.repeat(30) + 'a1', 'a'.repeat(31) + '1'])
    assert.deepEqual(validateEmployeePassword({ password, password_confirmation: password }), {})
  for (const value of [null, [], {}, 123, 'abc123\0xx'])
    assert.ok(validateEmployeePassword({ password: value, password_confirmation: value }).password)
})
test('loading bootstraps private CSRF then posts the token only in JSON and whitelists identity', async (t) => {
  const pending = deferred()
  const { page, requests } = setup(t, { get: () => pending.promise })
  assert.equal(page.state.value, 'loading')
  assert.equal(page.identity.value, null)
  pending.resolve({ data: { csrf_token: csrf } })
  await flush()
  assert.equal(page.state.value, 'valid')
  assert.deepEqual(page.identity.value, identity)
  assert.equal(requests[0].route, 'employee-password-info')
  assert.deepEqual(requests[0].body, { token })
  assert.deepEqual(requests[0].options.headers, { 'X-CSRF-Token': csrf })
})
test('missing or malformed query shows invalid link and sends no requests', async (t) => {
  for (const value of [undefined, '', [token], {}]) {
    const { page, requests } = setup(t, {}, value)
    await flush()
    assert.equal(page.state.value, 'invalid')
    assert.equal(requests.length, 0)
  }
})
test('incorrect, expired and used tokens have one invalid-link state', async (t) => {
  const { page } = setup(t, {
    post: async () => {
      throw invalid()
    },
  })
  await flush()
  assert.equal(page.state.value, 'invalid')
  assert.equal(page.identity.value, null)
})
test('network/server failure is retryable and does not assert invalidity or leak raw errors', async (t) => {
  let fail = true
  const { page } = setup(t, {
    post: async () => {
      if (fail) throw new ApiError('SQLSTATE secret-token', 503)
      return { data: identity }
    },
  })
  await flush()
  assert.equal(page.state.value, 'error')
  assert.doesNotMatch(page.error.value, /SQLSTATE|secret-token/)
  fail = false
  await page.load()
  assert.equal(page.state.value, 'valid')
})
test('malformed bootstrap and account success responses remain retryable errors', async (t) => {
  for (const overrides of [
    { get: async () => ({ data: {} }) },
    { post: async () => ({ data: {} }) },
  ]) {
    const { page } = setup(t, overrides)
    await flush()
    assert.equal(page.state.value, 'error')
  }
})
test('local validation blocks POST and successful save clears secrets without auto-login', async (t) => {
  const { page, requests } = setup(t)
  await flush()
  assert.equal(await page.submit(), false)
  assert.equal(requests.length, 2)
  fill(page)
  assert.equal(await page.submit(), true)
  assert.equal(page.state.value, 'success')
  assert.equal(page.form.password, '')
  assert.equal(page.form.password_confirmation, '')
  assert.deepEqual(
    requests.map((r) => r.route),
    ['employee-password', 'employee-password-info', 'employee-password'],
  )
  assert.deepEqual(Object.keys(requests[2].body).sort(), [
    'password',
    'password_confirmation',
    'token',
  ])
})
test('pending save disables duplicate submission until acknowledged', async (t) => {
  const pending = deferred()
  let writes = 0
  const { page } = setup(t, {
    post: async (route) => {
      if (route.endsWith('-info')) return { data: identity }
      writes++
      return pending.promise
    },
  })
  await flush()
  fill(page)
  const first = page.submit()
  assert.equal(page.saving.value, true)
  assert.equal(await page.submit(), false)
  assert.equal(writes, 1)
  pending.resolve({ data: identity })
  await first
  assert.equal(page.saving.value, false)
  assert.equal(page.state.value, 'success')
})
test('server field errors are whitelisted and do not display internals', async (t) => {
  const { page } = setup(t, {
    post: async (route) => {
      if (route.endsWith('-info')) return { data: identity }
      throw new ApiError('raw secret', 422, {
        password: 'Mật khẩu từ 8 đến 32 ký tự.',
        password_confirmation: 'SQLSTATE secret-token',
      })
    },
  })
  await flush()
  fill(page)
  await page.submit()
  assert.equal(page.errors.value.password, 'Mật khẩu từ 8 đến 32 ký tự.')
  assert.equal(page.errors.value.password_confirmation, undefined)
  assert.doesNotMatch(page.error.value, /raw|secret/)
})
test('token invalidated between preview and POST removes identity and passwords', async (t) => {
  const { page } = setup(t, {
    post: async (route) => {
      if (route.endsWith('-info')) return { data: identity }
      throw invalid()
    },
  })
  await flush()
  fill(page)
  await page.submit()
  assert.equal(page.state.value, 'invalid')
  assert.equal(page.identity.value, null)
  assert.equal(page.form.password, '')
})
for (const cause of [
  new ApiError('network', 0),
  new ApiError('server', 503),
  new ApiError('csrf', 403, { auth: 'csrf' }),
]) {
  test(`POST ${cause.status} requires explicit link recheck and never retries the write`, async (t) => {
    let writes = 0
    const { page } = setup(t, {
      post: async (route) => {
        if (route.endsWith('-info')) return { data: identity }
        writes++
        throw cause
      },
    })
    await flush()
    fill(page)
    await page.submit()
    assert.equal(page.needsRecheck.value, true)
    assert.equal(page.form.password, '')
    assert.equal(await page.submit(), false)
    assert.equal(writes, 1)
    await page.load()
    assert.equal(page.state.value, 'valid')
    assert.equal(page.needsRecheck.value, false)
  })
}
test('route token change clears old identity/form, aborts requests and ignores stale responses', async (t) => {
  const pending = deferred()
  let oldSignal
  const { page, source } = setup(t, {
    post: (route, body, options) => {
      if (body.token === token) {
        oldSignal = options.signal
        return pending.promise
      }
      return Promise.resolve({ data: { ...identity, employee_name: 'Trần Bình' } })
    },
  })
  await flush()
  source.value = 'b'.repeat(64)
  assert.equal(page.state.value, 'loading')
  assert.equal(page.identity.value, null)
  assert.equal(oldSignal.aborted, true)
  await flush()
  pending.resolve({ data: identity })
  await flush()
  assert.equal(page.identity.value.employee_name, 'Trần Bình')
})
for (const fail of [false, true])
  test(`late POST ${fail ? 'failure' : 'success'} cannot overwrite a new route`, async (t) => {
    const pending = deferred()
    const { page, source } = setup(t, {
      post: (route) =>
        route.endsWith('-info') ? Promise.resolve({ data: identity }) : pending.promise,
    })
    await flush()
    fill(page)
    const save = page.submit()
    source.value = 'b'.repeat(64)
    await flush()
    if (fail) pending.reject(invalid())
    else pending.resolve({ data: identity })
    assert.equal(await save, false)
    assert.equal(page.state.value, 'valid')
    assert.equal(page.error.value, '')
  })
test('unmount aborts requests, clears secrets and ignores a late acknowledgement', async (t) => {
  const pending = deferred()
  let signal
  const { page, scope } = setup(t, {
    post: (route, body, options) => {
      signal = options.signal
      return route.endsWith('-info') ? Promise.resolve({ data: identity }) : pending.promise
    },
  })
  await flush()
  fill(page)
  const save = page.submit()
  scope.stop()
  assert.equal(signal.aborted, true)
  assert.equal(page.form.password, '')
  assert.equal(page.identity.value, null)
  pending.resolve({ data: identity })
  assert.equal(await save, false)
  assert.notEqual(page.state.value, 'success')
})
