import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createApi, ApiError } from './api.js'

const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})
const envelope = (data = null) => ({ success: true, code: 200, message: 'OK', data, errors: {} })

test('sends JSON with credentials and returns the starter envelope', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'http://localhost:8000/index.php?route=health')
    assert.equal(options.credentials, 'include')
    assert.equal(options.method, 'POST')
    assert.equal(options.headers.get('Content-Type'), 'application/json')
    assert.deepEqual(JSON.parse(options.body), { name: 'Kiểm tra' })
    return Response.json(envelope({ database: 'ok' }))
  }
  assert.deepEqual(
    await createApi('http://localhost:8000').post('health', { name: 'Kiểm tra' }),
    envelope({ database: 'ok' }),
  )
})

test('preserves validation fields and HTTP status', async () => {
  globalThis.fetch = async () =>
    Response.json(
      { success: false, code: 422, message: 'Invalid', data: null, errors: { email: 'Required' } },
      { status: 422 },
    )
  await assert.rejects(
    createApi('').get('health'),
    (e) => e instanceof ApiError && e.status === 422 && e.errors.email === 'Required',
  )
})

test('rejects HTTP, application, malformed JSON and network failures', async () => {
  for (const response of [
    new Response('Bad gateway', { status: 502 }),
    Response.json({ ...envelope(), success: false, message: 'Denied' }),
    Response.json({ message: 'wrong contract' }),
  ]) {
    globalThis.fetch = async () => response
    await assert.rejects(createApi('').get('health'), ApiError)
  }
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(
    createApi('').get('health'),
    (e) => e.status === 0 && e.cause instanceof TypeError,
  )
})

test('FormData keeps browser boundary and attaches CSRF only to mutations', async () => {
  const client = createApi('', { getCsrfToken: () => 'test-token' })
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.has('Content-Type'), false)
    assert.equal(options.headers.get('X-CSRF-Token'), 'test-token')
    assert.ok(options.body instanceof FormData)
    return Response.json(envelope())
  }
  await client.post('upload', new FormData())
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.has('X-CSRF-Token'), false)
    assert.equal(options.body, undefined)
    return Response.json(envelope())
  }
  await client.get('health')
})

test('notifies session expiry and preserves abort cancellation', async () => {
  let expired = false
  globalThis.fetch = async () => Response.json({ ...envelope(), success: false }, { status: 401 })
  await assert.rejects(
    createApi('', {
      onUnauthorized: () => {
        expired = true
      },
    }).get('health'),
    ApiError,
  )
  assert.equal(expired, true)
  globalThis.fetch = async () => {
    throw new DOMException('Cancelled', 'AbortError')
  }
  await assert.rejects(createApi('').get('health'), { name: 'AbortError' })
})

test('CSV credentials, malformed files, JSON errors and session expiry', async () => {
  let expired = 0
  const client = createApi('http://localhost', { onUnauthorized: () => expired++ })
  const read = () => client.get('attendance-export', { csv: true })
  const headers = { 'Content-Type': 'text/csv; charset=UTF-8' }
  const body = '\uFEFFMã,"Họ và tên","Phòng ban",1,2\r\n'
  globalThis.fetch = async (_, options) => {
    assert.equal(options.credentials, 'include')
    return new Response(body, { headers })
  }
  assert.equal((await read()).size, new Blob([body]).size)
  for (const response of [
    Response.json(envelope()),
    new Response('partial', { headers }),
    new Response(body, { headers: { ...headers, 'Content-Length': '900' } }),
  ]) {
    globalThis.fetch = async () => response
    await assert.rejects(read, ApiError)
  }
  globalThis.fetch = async () =>
    Response.json(
      { ...envelope(), code: 403, success: false, errors: { auth: 'invalid_session' } },
      { status: 403 },
    )
  await assert.rejects(read, { status: 403 })
  assert.equal(expired, 1)
})
