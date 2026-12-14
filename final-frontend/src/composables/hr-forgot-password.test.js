import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { ApiError } from '../services/api.js'
import {
  hrForgotSuccess,
  normalizeHrEmail,
  validateHrEmail,
  useHrForgotPassword,
} from './hr-forgot-password.js'

const success = () => ({ data: null, message: hrForgotSuccess })
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
function setup(t, overrides = {}) {
  const requests = []
  const client = {
    async get(route, options) {
      requests.push({ route, options })
      return { data: { csrf_token: 'c'.repeat(64) } }
    },
    async post(route, body, options) {
      requests.push({ route, body, options })
      return success()
    },
    ...overrides,
  }
  const scope = effectScope(),
    page = scope.run(() => useHrForgotPassword(client))
  t.after(() => scope.stop())
  return { page, scope, requests }
}
test('email validation uses required/format messages, 100-character limit and preserves case', () => {
  assert.equal(normalizeHrEmail(' \tHR@Example.test\r\n'), 'HR@Example.test')
  for (const value of ['', '  ', '\t\r\n']) assert.equal(validateHrEmail(value), 'Hãy nhập email.')
  for (const value of [
    null,
    [],
    {},
    123,
    'bad',
    'a@',
    'a'.repeat(101) + '@hr.test',
    'a@hr.test\0',
    '\u00a0a@hr.test',
  ])
    assert.equal(validateHrEmail(value), 'Email không đúng định dạng.')
  for (const value of ['a@example.test', 'HR+tag@example.test', ' \tHR@Example.test\r\n'])
    assert.equal(validateHrEmail(value), '')
})
test('initial form is empty without errors; private bootstrap must finish before submission', async (t) => {
  const pending = deferred(),
    { page } = setup(t, { get: () => pending.promise })
  assert.equal(page.email.value, '')
  assert.equal(page.fieldError.value, '')
  assert.equal(page.error.value, '')
  assert.equal(page.preparing.value, true)
  assert.equal(await page.submit(), false)
  pending.resolve({ data: { csrf_token: 'c'.repeat(64) } })
  await flush()
  assert.equal(page.ready.value, true)
  assert.equal(page.preparing.value, false)
})
test('local validation blocks POST and preserves the email for correction', async (t) => {
  const { page, requests } = setup(t)
  await flush()
  page.email.value = 'bad'
  assert.equal(await page.submit(), false)
  assert.equal(page.fieldError.value, 'Email không đúng định dạng.')
  assert.equal(page.email.value, 'bad')
  assert.equal(requests.length, 1)
})
test('generic success posts only normalized email and never calls login or email routes', async (t) => {
  const { page, requests } = setup(t)
  await flush()
  page.email.value = ' \tHR@Example.test\n'
  assert.equal(await page.submit(), true)
  assert.equal(page.state.value, 'success')
  assert.equal(page.email.value, '')
  assert.deepEqual(
    requests.map((r) => r.route),
    ['hr-forgot-password', 'hr-forgot-password'],
  )
  assert.deepEqual(requests[1].body, { email: 'HR@Example.test' })
  assert.equal(requests[1].options.headers['X-CSRF-Token'], 'c'.repeat(64))
  assert.equal(await page.submit(), false)
})
test('pending submission prevents duplicate POSTs', async (t) => {
  const pending = deferred()
  let writes = 0
  const { page } = setup(t, {
    post: () => {
      writes++
      return pending.promise
    },
  })
  await flush()
  page.email.value = 'a@hr.test'
  const saving = page.submit()
  assert.equal(page.busy.value, true)
  assert.equal(await page.submit(), false)
  assert.equal(writes, 1)
  pending.resolve(success())
  assert.equal(await saving, true)
  assert.equal(page.busy.value, false)
})
test('server validation messages are whitelisted; server errors never expose internals', async (t) => {
  for (const message of [
    'Hãy nhập email.',
    'Email không đúng định dạng.',
    'SQLSTATE private-body',
  ]) {
    const { page } = setup(t, {
      post: async () => {
        throw new ApiError('raw internal', 422, { email: message })
      },
    })
    await flush()
    page.email.value = 'a@hr.test'
    await page.submit()
    assert.equal(page.email.value, 'a@hr.test')
    assert.doesNotMatch(page.error.value + page.fieldError.value, /SQLSTATE|private-body|internal/)
    if (!message.startsWith('SQLSTATE')) assert.equal(page.fieldError.value, message)
  }
})
test('rate-limit message and bounded Retry-After metadata are handled without account data', async (t) => {
  const { page } = setup(t, {
    post: async () => {
      throw new ApiError('raw', 429, { retry_after: 321 })
    },
  })
  await flush()
  page.email.value = 'a@hr.test'
  await page.submit()
  assert.equal(page.state.value, 'limited')
  assert.equal(page.error.value, 'Vui lòng thử lại sau.')
  assert.equal(page.retryAfter.value, 321)
})
test('invalid retry metadata is ignored', async (t) => {
  for (const retry_after of [-1, 601, '600', {}, null]) {
    const { page } = setup(t, {
      post: async () => {
        throw new ApiError('raw', 429, { retry_after })
      },
    })
    await flush()
    page.email.value = 'a@hr.test'
    await page.submit()
    assert.equal(page.retryAfter.value, 0)
  }
})
for (const status of [0, 503])
  test(`network/server ${status} failure keeps email, requires explicit retry and never claims success`, async (t) => {
    let fail = true,
      writes = 0
    const { page } = setup(t, {
      post: async () => {
        writes++
        if (fail) throw new ApiError('private raw', status)
        return success()
      },
    })
    await flush()
    page.email.value = 'a@hr.test'
    assert.equal(await page.submit(), false)
    assert.equal(page.state.value, 'error')
    assert.equal(page.email.value, 'a@hr.test')
    assert.equal(writes, 1)
    fail = false
    assert.equal(await page.retry(), true)
    assert.equal(page.state.value, 'success')
    assert.equal(writes, 2)
  })
test('bootstrap failure disables submit and has an explicit retry', async (t) => {
  let fail = true
  const { page } = setup(t, {
    get: async () => {
      if (fail) throw new ApiError('private raw', 503)
      return { data: { csrf_token: 'c'.repeat(64) } }
    },
  })
  await flush()
  assert.equal(page.ready.value, false)
  assert.equal(page.state.value, 'error')
  fail = false
  await page.retry()
  assert.equal(page.ready.value, true)
  assert.equal(page.state.value, 'initial')
})
test('CSRF changes prepare a new public nonce without altering auth state or retrying the write', async (t) => {
  const { page, requests } = setup(t, {
    post: async () => {
      throw new ApiError('csrf', 403, { auth: 'csrf' })
    },
  })
  await flush()
  page.email.value = 'a@hr.test'
  await page.submit()
  assert.equal(page.ready.value, false)
  await page.retry()
  assert.equal(page.ready.value, true)
  assert.equal(requests.length, 2)
})
test('malformed success responses do not become confirmed success', async (t) => {
  const { page } = setup(t, {
    post: async () => ({ data: { exists: true }, message: hrForgotSuccess }),
  })
  await flush()
  page.email.value = 'a@hr.test'
  await page.submit()
  assert.equal(page.state.value, 'error')
})
for (const fail of [false, true])
  test(`late ${fail ? 'failure' : 'success'} after unmount is ignored and clears email`, async (t) => {
    const pending = deferred()
    let signal
    const { page, scope } = setup(t, {
      post: (route, body, options) => {
        signal = options.signal
        return pending.promise
      },
    })
    await flush()
    page.email.value = 'a@hr.test'
    const save = page.submit()
    scope.stop()
    assert.equal(signal.aborted, true)
    assert.equal(page.email.value, '')
    if (fail) pending.reject(new ApiError('raw private', 503))
    else pending.resolve(success())
    assert.equal(await save, false)
    assert.notEqual(page.state.value, 'success')
  })
