import { test } from 'node:test'
import assert from 'node:assert/strict'

const base = process.env.API_TEST_URL || 'http://127.0.0.1:8000'
test('health traverses PHP and MySQL with the starter contract', async () => {
  const response = await fetch(`${base}/index.php?route=health`, { headers: { Origin: 'http://127.0.0.1:5173' } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), 'http://127.0.0.1:5173')
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { success: true, code: 200, message: 'Foundation connected.', data: { php: 'ok', database: 'ok' }, errors: {} })
})

test('untrusted origins, wrong methods and unknown routes are rejected', async () => {
  for (const [suffix, options, status] of [
    ['health', { headers: { Origin: 'https://untrusted.example' } }, 403],
    ['health', { method: 'POST' }, 405],
    ['announcement', {}, 404],
    ['mail', {}, 404],
  ]) {
    const response = await fetch(`${base}/index.php?route=${suffix}`, options)
    assert.equal(response.status, status)
    const data = await response.json()
    assert.equal(data.success, false)
    assert.equal(data.code, status)
    assert.deepEqual(data.errors, {})
  }
})

test('credentialed preflight completes and private files cannot be served', async () => {
  const preflight = await fetch(`${base}/index.php?route=health`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET' } })
  assert.equal(preflight.status, 204)
  assert.equal(await preflight.text(), '')
  for (const path of ['/config.local.php', '/config.example.php', '/app/common/db.php', '/app/common/auth.php', '/app/common/mail.php', '/app/controller/employee_password.php', '/app/model/employee_password.php', '/composer.json', '/composer.lock', '/vendor/autoload.php', '/tests/employee-password-fixture.php', '/tests/mail-smoke.php', '/tests/session-fixture.php', '/database/seed.sql', '/docs/specifications/assigne_list.md']) {
    const response = await fetch(base + path)
    assert.equal(response.status, 404, path)
    assert.doesNotMatch(await response.text(), /DB_PASSWORD|<\?php|password_hash/)
  }
})

test('database failure returns 503 without leaking configuration', async () => {
  const response = await fetch(`${process.env.API_DOWN_TEST_URL || 'http://127.0.0.1:8001'}/index.php?route=health`)
  assert.equal(response.status, 503)
  const data = await response.json()
  assert.deepEqual(data, { success: false, code: 503, message: 'Database unavailable.', data: { php: 'ok', database: 'unavailable' }, errors: {} })
})
