import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { useEmployeeRegistration } from './employee-registration.js'
import { createAppRoutes } from '../router/routes.js'

function setup(api) {
  const scope = effectScope()
  const identity = ref('hr-1')
  const revoked = []
  const form = scope.run(() =>
    useEmployeeRegistration({
      client: api,
      identity,
      urls: {
        createObjectURL: () => 'blob:preview',
        revokeObjectURL: (url) => revoked.push(url),
      },
    }),
  )
  return { form, scope, identity, revoked }
}

const png = new File(['local picture'], 'avatar.png', { type: 'image/png' })
const defaults = { data: { defaults: { leave_days_per_year: 14.5 } } }

test('registration inherits the HR guard and employee navigation', () => {
  const hr = createAppRoutes({ statusView: {} }).find(({ name }) => name === 'hr-workspace')
  const route = hr.children.find(({ name }) => name === 'hr-employee-registration')
  assert.equal(route.path, 'employees/new')
  assert.deepEqual(route.meta.roles, ['hr'])
  assert.equal(route.meta.requiresAuth, true)
  assert.equal(route.meta.navId, 'employees')
})

test('confirmed data is retained on edit and final save posts it with the original avatar', async (t) => {
  const posted = []
  const { form, scope, revoked } = setup({
    async get() {
      return defaults
    },
    async post(route, body) {
      posted.push({ route, body })
      if (route === 'employee-registration-validate') {
        return {
          data: {
            name: body.get('name').trim(),
            email: 'test@example.test',
            skills: body.getAll('skills[]'),
            avatar: 'png',
          },
        }
      }
      return {
        data: { id: 1, code: 'NV0001', email: 'test@example.test', email_delivery: 'failed' },
      }
    },
  })
  t.after(() => scope.stop())
  await form.load()
  assert.equal(form.draft.value.leave_days_per_year, 14.5)
  form.draft.value.name = ' Ánh '
  form.draft.value.skills = ['PHP', 'JS']
  form.selectAvatar(png)
  await form.confirm()
  assert.equal(form.step.value, 2)
  assert.equal(form.review.value.name, 'Ánh')
  assert.equal(posted.length, 1)
  form.edit()
  assert.equal(form.draft.value.name, ' Ánh ')
  assert.equal(form.preview.value, 'blob:preview')
  await form.confirm()
  form.draft.value.name = 'unreviewed change'
  await form.register()
  assert.equal(posted.at(-1).route, 'employees')
  assert.equal(posted.at(-1).body.get('name'), 'Ánh')
  assert.deepEqual(posted.at(-1).body.getAll('skills[]'), ['PHP', 'JS'])
  assert.equal(await posted.at(-1).body.get('avatar').text(), 'local picture')
  assert.equal(form.step.value, 3)
  assert.equal(form.result.value.email_delivery, 'failed')
  assert.deepEqual(revoked, ['blob:preview'])
})

test('save revalidation restores the draft and field errors, while an unknown outcome blocks resubmission', async (t) => {
  let writes = 0
  const { form, scope } = setup({
    async get() {
      return defaults
    },
    async post(route) {
      if (route === 'employee-registration-validate')
        return { data: { email: 'test@example.test' } }
      if (++writes === 1)
        throw { status: 422, errors: { email: 'Email đã được dùng cho nhân viên khác.' } }
      throw { status: 0 }
    },
  })
  t.after(() => scope.stop())
  await form.load()
  form.draft.value.email = 'test@example.test'
  await form.confirm()
  await form.register()
  assert.equal(form.step.value, 1)
  assert.equal(form.draft.value.email, 'test@example.test')
  assert.ok(form.errors.value.email)
  await form.confirm()
  await Promise.all([form.register(), form.register()])
  assert.equal(writes, 2)
  assert.equal(form.uncertain.value, true)
  form.edit()
  assert.equal(form.step.value, 2)
  assert.equal(await form.register(), false)
  assert.equal(writes, 2)
})

test('identity changes abort requests and discard late outcomes and private draft information', async (t) => {
  let finish, signal
  const { form, scope, identity, revoked } = setup({
    async get() {
      return defaults
    },
    post(_route, _body, options) {
      signal = options.signal
      return new Promise((resolve) => (finish = resolve))
    },
  })
  t.after(() => scope.stop())
  await form.load()
  form.draft.value.name = 'Private'
  form.selectAvatar(png)
  const pending = form.confirm()
  identity.value = 'hr-2'
  assert.equal(signal.aborted, true)
  finish({ data: { name: 'Private' } })
  assert.equal(await pending, false)
  assert.equal(form.step.value, 1)
  assert.equal(form.draft.value.name, '')
  assert.deepEqual(revoked, ['blob:preview'])
})
