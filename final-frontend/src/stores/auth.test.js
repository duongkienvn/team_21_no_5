import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from './auth.js'
import { validateLogin } from '../utils/login.js'

const originalFetch = globalThis.fetch
const bootstrap = () =>
  Response.json({
    success: true,
    code: 200,
    message: 'Session ready',
    data: { authenticated: false, identity: null, company: null, csrf_token: 'b'.repeat(64) },
    errors: {},
  })
afterEach(() => {
  globalThis.fetch = originalFetch
})
test('login validation follows No1 and never requires company for HR/Admin', () => {
  assert.deepEqual(Object.keys(validateLogin({})).sort(), ['password', 'username'])
  assert.deepEqual(
    Object.keys(
      validateLogin({ company_code: 'x'.repeat(21), username: 'abc', password: '12345' }),
    ).sort(),
    ['company_code', 'password', 'username'],
  )
  assert.deepEqual(validateLogin({ company_code: '', username: 'abcd', password: '123456' }), {})
})
test('auth store sends real API request and retains only returned identity/company', async () => {
  setActivePinia(createPinia())
  const data = {
    authenticated: true,
    identity: { id: 1, login_id: 'admin', role: 'admin', logged_in_at: '2026-12-10 13:00:00' },
    company: null,
    csrf_token: 'a'.repeat(64),
  }
  globalThis.fetch = async (url, options) => {
    if (url.includes('route=session')) return bootstrap()
    assert.match(url, /route=login/)
    assert.equal(options.credentials, 'include')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.get('X-CSRF-Token'), 'b'.repeat(64))
    assert.deepEqual(JSON.parse(options.body), {
      company_code: '',
      username: 'admin',
      password: 'Demo@123',
    })
    return Response.json({ success: true, code: 200, message: 'OK', data, errors: {} })
  }
  const store = useAuthStore()
  store.connect()
  const result = await store.login({ company_code: '', username: 'admin', password: 'Demo@123' })
  assert.deepEqual(result, data)
  assert.deepEqual(store.identity, data.identity)
  assert.equal(store.company, null)
  assert.equal(store.csrfToken, data.csrf_token)
  assert.equal(store.loading, false)
  assert.equal(JSON.stringify(store.$state).includes('Demo@123'), false)
})
test('validation and network errors remain visible without authenticated state', async () => {
  setActivePinia(createPinia())
  const store = useAuthStore()
  store.connect()
  globalThis.fetch = async (url) =>
    url.includes('route=session')
      ? bootstrap()
      : Response.json(
          {
            success: false,
            code: 422,
            message: 'Kiểm tra dữ liệu',
            data: null,
            errors: { username: 'Required' },
          },
          { status: 422 },
        )
  await assert.rejects(store.login({}), { status: 422 })
  assert.equal(store.fieldErrors.username, 'Required')
  assert.equal(store.identity, null)
  globalThis.fetch = async () => {
    throw new TypeError('Network failure')
  }
  await assert.rejects(store.login({}), { status: 0 })
  assert.match(store.error, /kết nối/)
  assert.deepEqual(store.fieldErrors, {})
  assert.equal(store.loading, false)
})
test('pending login prevents duplicate requests', async () => {
  setActivePinia(createPinia())
  const store = useAuthStore()
  store.connect()
  globalThis.fetch = async () => bootstrap()
  await store.initialize()
  let finish
  let requestStarted
  const started = new Promise((resolve) => {
    requestStarted = resolve
  })
  let calls = 0
  globalThis.fetch = () => {
    calls++
    requestStarted()
    return new Promise((resolve) => {
      finish = resolve
    })
  }
  const pending = store.login({ username: 'admin', password: 'Demo@123' })
  assert.equal(store.loading, true)
  assert.equal(await store.login({}), null)
  await started
  assert.equal(calls, 1)
  finish(
    Response.json(
      { success: false, code: 401, message: 'Sai thông tin', data: null, errors: {} },
      { status: 401 },
    ),
  )
  await assert.rejects(pending, { status: 401 })
  assert.equal(store.identity, null)
})
