import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { ApiError } from '../services/api.js'
import { activationMessages, activationToken, useHrActivation } from './hr-activation.js'

const tokenA = 'a'.repeat(64),
  tokenB = 'b'.repeat(64),
  csrf = 'c'.repeat(64)
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve()
}
function deferred() {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
function setup(t, value = tokenA, overrides = {}) {
  const token = ref(value),
    calls = [],
    scope = effectScope()
  const client = {
    get: async (route, options) => {
      calls.push({ route, ...options })
      return { data: { csrf_token: csrf } }
    },
    post: async (route, body, options) => {
      calls.push({ route, body, ...options })
      return { data: { activated: true } }
    },
    ...overrides,
  }
  const activation = scope.run(() => useHrActivation(token, client))
  t.after(() => scope.stop())
  return { token, calls, scope, ...activation }
}
test('activation accepts only lowercase hex64 scalar strings', () => {
  for (const value of [
    undefined,
    null,
    [],
    {},
    12,
    '',
    'wrong',
    'A'.repeat(64),
    'a'.repeat(63),
    'a'.repeat(65),
    tokenA + '\n',
  ])
    assert.equal(activationToken(value), null)
  assert.equal(activationToken(tokenA), tokenA)
})
test('invalid local token never calls bootstrap or mutation', async (t) => {
  const h = setup(t, [])
  await flush()
  assert.equal(h.state.value, 'invalid')
  assert.equal(h.calls.length, 0)
  await h.retry()
  assert.equal(h.calls.length, 0)
})
test('direct valid link automatically bootstraps and activates once with token-only JSON and private CSRF', async (t) => {
  const h = setup(t)
  await flush()
  assert.equal(h.state.value, 'success')
  assert.equal(h.calls.length, 2)
  assert.equal(h.calls[0].route, 'hr-activation')
  assert.equal(h.calls[1].route, 'hr-activation')
  assert.deepEqual(h.calls[1].body, { token: tokenA })
  assert.deepEqual(h.calls[1].headers, { 'X-CSRF-Token': csrf })
  assert.ok(h.calls[1].signal instanceof AbortSignal)
  h.token.value = tokenA
  await h.retry()
  await flush()
  assert.equal(h.calls.length, 2)
  assert.deepEqual(
    Object.keys(h).filter((x) => ['identity', 'password', 'csrf', 'account'].includes(x)),
    [],
  )
  assert.equal(activationMessages.success, 'Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.')
})
for (const [status, link, state] of [
  [404, 'invalid', 'invalid'],
  [410, 'expired', 'expired'],
])
  test(`server ${link} maps to exact No4 state and cannot replay`, async (t) => {
    let posts = 0
    const h = setup(t, tokenA, {
      post: async () => {
        posts++
        throw new ApiError('untrusted server text', status, { link })
      },
    })
    await flush()
    assert.equal(h.state.value, state)
    assert.equal(h.error.value, '')
    await h.retry()
    assert.equal(posts, 1)
    assert.equal(
      activationMessages[state],
      state === 'invalid'
        ? 'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.'
        : 'Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.',
    )
  })
for (const failure of [
  new ApiError('network'),
  new ApiError('database', 503, { activation: 'unavailable' }),
  new ApiError('csrf', 403, { auth: 'csrf' }),
  new ApiError('wrong404', 404, { link: 'other' }),
])
  test(`POST ${failure.status}/${failure.message} remains retryable without automatic replay`, async (t) => {
    let posts = 0
    const h = setup(t, tokenA, {
      post: async () => {
        posts++
        throw failure
      },
    })
    await flush()
    assert.equal(h.state.value, 'error')
    assert.match(h.error.value, /Chưa xác định/)
    assert.equal(posts, 1)
    await flush()
    assert.equal(posts, 1)
    await h.retry()
    assert.equal(posts, 2)
  })
test('bootstrap failure and malformed security metadata never send a token', async (t) => {
  for (const get of [
    async () => {
      throw new Error('offline')
    },
    async () => ({ data: { csrf_token: 'wrong' } }),
  ]) {
    const h = setup(t, tokenA, { get })
    await flush()
    assert.equal(h.state.value, 'error')
    assert.match(h.error.value, /Không thể kết nối/)
    assert.equal(h.calls.length, 0)
  }
})
test('lost success response followed by deliberate retry is invalid, never fabricated success', async (t) => {
  let count = 0
  const h = setup(t, tokenA, {
    post: async () => {
      if (++count === 1) throw new ApiError('lost')
      throw new ApiError('used', 404, { link: 'invalid' })
    },
  })
  await flush()
  assert.equal(h.state.value, 'error')
  await h.retry()
  assert.equal(h.state.value, 'invalid')
  assert.equal(count, 2)
})
test('busy retry/re-render cannot duplicate bootstrap or POST', async (t) => {
  const pending = deferred(),
    h = setup(t, tokenA, { post: () => pending.promise })
  await flush()
  assert.equal(h.state.value, 'loading')
  await h.retry()
  h.token.value = tokenA
  await flush()
  assert.equal(h.calls.length, 1)
  pending.resolve({ data: { activated: true } })
  await flush()
  assert.equal(h.state.value, 'success')
})
test('unexpected success payload never claims activation', async (t) => {
  const h = setup(t, tokenA, { post: async () => ({ data: { activated: false } }) })
  await flush()
  assert.equal(h.state.value, 'error')
  assert.match(h.error.value, /Chưa xác định/)
})
for (const fail of [false, true])
  test(`changed token aborts old work and ignores late ${fail ? 'error' : 'success'}`, async (t) => {
    const pending = deferred()
    let oldSignal,
      count = 0
    const h = setup(t, tokenA, {
      post: (_route, _body, options) => {
        if (++count === 1) {
          oldSignal = options.signal
          return pending.promise
        }
        return Promise.resolve({ data: { activated: true } })
      },
    })
    await flush()
    h.token.value = tokenB
    await flush()
    assert.equal(oldSignal.aborted, true)
    assert.equal(h.state.value, 'success')
    if (fail) pending.reject(new ApiError('stale', 410, { link: 'expired' }))
    else pending.resolve({ data: { activated: false } })
    await flush()
    assert.equal(h.state.value, 'success')
    assert.equal(h.error.value, '')
  })
test('token change while bootstrap is pending prevents the old mutation', async (t) => {
  const pending = deferred()
  let count = 0,
    posts = 0
  const h = setup(t, tokenA, {
    get: () => (++count === 1 ? pending.promise : Promise.resolve({ data: { csrf_token: csrf } })),
    post: async () => {
      posts++
      return { data: { activated: true } }
    },
  })
  h.token.value = tokenB
  await flush()
  pending.resolve({ data: { csrf_token: csrf } })
  await flush()
  assert.equal(posts, 1)
  assert.equal(h.state.value, 'success')
})
test('unmount aborts, ignores late results and blocks retry', async (t) => {
  const pending = deferred()
  let signal
  const h = setup(t, tokenA, {
    post: (_r, _b, options) => {
      signal = options.signal
      return pending.promise
    },
  })
  await flush()
  h.scope.stop()
  assert.equal(signal.aborted, true)
  pending.resolve({ data: { activated: true } })
  await flush()
  assert.equal(h.state.value, 'loading')
  await h.retry()
  assert.equal(h.calls.length, 1)
})
