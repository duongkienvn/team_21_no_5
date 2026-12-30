import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope, watch } from 'vue'
import { useAuthStore } from './auth.js'

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})
const data = (role = 'hr') => ({
  authenticated: true,
  identity: { id: 1, role, company_id: 1, name: 'HR test', logged_in_at: '2026-12-10 10:00:00' },
  company: { id: 1, code: 'test', name: 'Test' },
  avatar: 'safe-avatar.png',
  csrf_token: 'a'.repeat(64),
})
const response = (value, status = 200, errors = {}) =>
  Response.json(
    { success: status === 200, code: status, message: 'Test response', data: value, errors },
    { status },
  )
function store() {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.connect()
  return auth
}

test('invalidation clears identity before CSRF so synchronous profile watchers cannot start an obsolete read', () => {
  const auth = store()
  auth.applySession(data())
  const scope = effectScope()
  let obsoleteReads = 0
  scope.run(() =>
    watch(
      () => (auth.role === 'hr' ? `${auth.identity.id}:${auth.csrfToken}` : null),
      (owner) => {
        if (owner) obsoleteReads++
      },
      { flush: 'sync' },
    ),
  )
  try {
    auth.invalidate('Mật khẩu đã đổi. Vui lòng đăng nhập lại.')
    assert.equal(obsoleteReads, 0)
    assert.equal(auth.error, 'Mật khẩu đã đổi. Vui lòng đăng nhập lại.')
  } finally {
    scope.stop()
  }
})

test('canonical profile refresh supersedes older bootstrap and preserves session metadata', async () => {
  const auth = store()
  auth.applySession(data())
  let finish
  globalThis.fetch = () =>
    new Promise((resolve) => {
      finish = resolve
    })
  const restoring = auth.initialize({ force: true })
  auth.applyProfileSession({
    ...data(),
    identity: { ...data().identity, name: 'New name' },
    avatar: 'new.png',
  })
  finish(response(data()))
  await restoring
  assert.equal(auth.identity.name, 'New name')
  assert.equal(auth.avatar, 'new.png')
  assert.equal(auth.csrfToken, data().csrf_token)
  assert.equal(auth.identity.logged_in_at, data().identity.logged_in_at)
})

test('initialization deduplicates concurrent requests and restores safe session metadata', async () => {
  const auth = store()
  let finish,
    calls = 0
  globalThis.fetch = () => {
    calls++
    return new Promise((r) => {
      finish = r
    })
  }
  const pending = [auth.initialize(), auth.initialize(), auth.initialize()]
  assert.equal(auth.initializing, true)
  assert.equal(calls, 1)
  finish(response(data()))
  await Promise.all(pending)
  assert.equal(auth.authenticated, true)
  assert.equal(auth.role, 'hr')
  assert.equal(auth.csrfToken, 'a'.repeat(64))
  assert.equal(auth.avatar, 'safe-avatar.png')
  assert.equal(auth.initialized, true)
  assert.equal(auth.initializing, false)
  await auth.initialize()
  assert.equal(calls, 1)
})
test('network and forbidden errors preserve auth; invalid session clears it', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  globalThis.fetch = async () => {
    throw new TypeError('offline')
  }
  await assert.rejects(auth.initialize({ force: true }), { status: 0 })
  assert.equal(auth.authenticated, true)
  const { api } = await import('../services/api.js')
  globalThis.fetch = async () => response(null, 403, { auth: 'forbidden' })
  await assert.rejects(api.get('protected'), { status: 403 })
  assert.equal(auth.authenticated, true)
  globalThis.fetch = async () => response(null, 403, { auth: 'invalid_session' })
  await assert.rejects(api.get('protected'), { status: 403 })
  assert.equal(auth.authenticated, false)
})
test('logout sends CSRF and delayed restore cannot resurrect identity', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  let finish
  globalThis.fetch = (url, options) => {
    if (url.includes('route=session'))
      return new Promise((r) => {
        finish = r
      })
    assert.equal(options.headers.get('X-CSRF-Token'), 'a'.repeat(64))
    assert.equal(options.credentials, 'include')
    return Promise.resolve(response(null))
  }
  const restore = auth.initialize({ force: true })
  await auth.logout()
  finish(response(data()))
  await restore
  assert.equal(auth.authenticated, false)
  assert.equal(auth.csrfToken, null)
})
test('logout network failure keeps identity so retry is possible', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  globalThis.fetch = async () => {
    throw new TypeError('offline')
  }
  await assert.rejects(auth.logout(), { status: 0 })
  assert.equal(auth.authenticated, true)
  assert.equal(auth.loading, false)
})

test('an expired session returned as anonymous clears identity and notifies the protected view', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  globalThis.fetch = async () =>
    response({ authenticated: false, identity: null, company: null, csrf_token: 'b'.repeat(64) })
  await auth.initialize({ force: true })
  assert.equal(auth.authenticated, false)
  assert.equal(auth.invalidationVersion, 1)
  assert.equal(auth.csrfToken, 'b'.repeat(64), 'new anonymous nonce remains usable for login')
})

test('malformed session data is retryable and cannot falsely log out a known account', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  for (const invalid of [{ unexpected: true }, { ...data(), csrf_token: ['a'.repeat(64)] }]) {
    globalThis.fetch = async () => response(invalid)
    await assert.rejects(auth.initialize({ force: true }), { status: 502 })
  }
  assert.equal(auth.authenticated, true)
  assert.equal(auth.initialized, false)
})

test('a delayed error from an older login cannot revoke the new authenticated context', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  const { api } = await import('../services/api.js')
  let finish
  globalThis.fetch = () =>
    new Promise((r) => {
      finish = r
    })
  const oldRequest = api.get('protected')
  globalThis.fetch = async () => response(data('admin'))
  await auth.login({ username: 'admin', password: 'Demo@123' })
  finish(response(null, 403, { auth: 'invalid_session' }))
  await assert.rejects(oldRequest, { status: 403 })
  assert.equal(auth.role, 'admin')
  assert.equal(auth.authenticated, true)
})

test('DB/server failure preserves identity and CSRF failure can refresh the token before retry', async () => {
  const auth = store()
  globalThis.fetch = async () => response(data())
  await auth.initialize()
  globalThis.fetch = async () => response(null, 500)
  await assert.rejects(auth.initialize({ force: true }), { status: 500 })
  assert.equal(auth.authenticated, true)
  globalThis.fetch = async () => response(null, 403, { auth: 'csrf' })
  await assert.rejects(auth.logout(), { status: 403 })
  assert.equal(auth.authenticated, true)
  assert.equal(auth.csrfToken, null)
  globalThis.fetch = async (url, options) => {
    if (url.includes('route=session')) return response({ ...data(), csrf_token: 'c'.repeat(64) })
    assert.equal(options.headers.get('X-CSRF-Token'), 'c'.repeat(64))
    return response(null)
  }
  assert.equal(await auth.logout(), true)
  assert.equal(auth.authenticated, false)
})
