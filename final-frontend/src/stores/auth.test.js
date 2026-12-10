import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from './auth.js'
import { validateLogin } from '../utils/login.js'

const originalFetch = globalThis.fetch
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
    identity: { id: 1, login_id: 'admin', role: 'admin', logged_in_at: '2026-12-10 13:00:00' },
    company: null,
  }
  globalThis.fetch = async (url, options) => {
    assert.match(url, /route=login/)
    assert.equal(options.credentials, 'include')
    assert.equal(options.method, 'POST')
    assert.deepEqual(JSON.parse(options.body), {
      company_code: '',
      username: 'admin',
      password: 'Demo@123',
    })
    return Response.json({ success: true, code: 200, message: 'OK', data, errors: {} })
  }
  const store = useAuthStore()
  const result = await store.login({ company_code: '', username: 'admin', password: 'Demo@123' })
  assert.deepEqual(result, data)
  assert.deepEqual(store.identity, data.identity)
  assert.equal(store.company, null)
  assert.equal(store.loading, false)
  assert.equal(JSON.stringify(store.$state).includes('Demo@123'), false)
})
test('validation and network errors remain visible without authenticated state', async () => {
  setActivePinia(createPinia())
  const store = useAuthStore()
  globalThis.fetch = async () =>
    Response.json(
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
  let finish
  let calls = 0
  globalThis.fetch = () => {
    calls++
    return new Promise((resolve) => {
      finish = resolve
    })
  }
  const store = useAuthStore()
  const pending = store.login({ username: 'admin', password: 'Demo@123' })
  assert.equal(store.loading, true)
  assert.equal(await store.login({}), null)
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
