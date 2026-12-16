import test from 'node:test'
import assert from 'node:assert/strict'
import { createHrRegistrationService } from './hr-registration.js'

test('public registration service bootstraps CSRF and maps only explicit multipart fields for both operations', async () => {
  const requests = [],
    csrf = 'a'.repeat(64)
  const fields = {
    company_name: 'Company',
    company_code: 'company',
    email: 'hr@example.test',
    password: 'Fixture9',
    password_confirmation: 'Fixture9',
    name: 'HR',
    role: 'admin',
  }
  const file = new File(['bytes'], 'avatar.gif', { type: 'image/gif' })
  const client = {
    get: async (route) => {
      requests.push({ route })
      return { data: { csrf_token: csrf } }
    },
    post: async (route, body, options) => {
      requests.push({ route, body, options })
      return {
        data: route.endsWith('validate')
          ? {
              company_name: fields.company_name,
              company_code: fields.company_code,
              email: fields.email,
              name: fields.name,
              avatar: 'gif',
            }
          : { registered: true, email: fields.email, avatar_cleanup: 'none' },
      }
    },
  }
  const service = createHrRegistrationService(client)
  await service.validate(fields, file)
  await service.register(fields, file)
  assert.deepEqual(
    requests.map(({ route }) => route),
    ['hr-register', 'hr-register-validate', 'hr-register', 'hr-register'],
  )
  for (const { body, options } of requests.filter(({ body }) => body)) {
    assert.ok(body instanceof FormData)
    assert.deepEqual(
      [...body.keys()],
      [
        'company_name',
        'company_code',
        'email',
        'password',
        'password_confirmation',
        'name',
        'avatar',
      ],
    )
    assert.equal(body.get('password'), fields.password)
    assert.equal(body.get('avatar').name, file.name)
    assert.equal(options.headers['X-CSRF-Token'], csrf)
    assert.equal(options.headers['Content-Type'], undefined)
  }
})

test('invalid CSRF or unconfirmed successful responses never produce completion', async () => {
  let writes = 0
  const noNonce = createHrRegistrationService({
    get: async () => ({ data: {} }),
    post: async () => {
      writes++
    },
  })
  await assert.rejects(() => noNonce.register({}, null), /security/i)
  assert.equal(writes, 0)
  const unconfirmed = createHrRegistrationService({
    get: async () => ({ data: { csrf_token: 'a'.repeat(64) } }),
    post: async () => ({ data: { registered: false } }),
  })
  await assert.rejects(() => unconfirmed.register({}, null), /confirm/i)
})
