import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, ref } from 'vue'
import { ApiError } from '../services/api.js'
import { useEmployeeProfile } from './employee-profile.js'

const data = (phone = '0123456789', avatar = 'saved.png') => ({
  authenticated: true,
  identity: { role: 'employee', company_id: 1, code: 'NV01' },
  profile: { company: { id: 1 }, code: 'NV01', skills: [], phone, avatar },
  avatar,
})
const settle = () => new Promise((resolve) => setImmediate(resolve))

test('employee profile reset, validation, overlapping save and canonical session update', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const sessions = []
  let finish
  const saves = []
  const view = scope.run(() =>
    useEmployeeProfile({
      sessionKey: () => 'employee:1:1',
      onSession: (value) => sessions.push(value),
      service: {
        load: async () => data(),
        save: (phone, file) => {
          saves.push([phone, file])
          return new Promise((resolve) => {
            finish = resolve
          })
        },
      },
    }),
  )
  await settle()
  view.phone.value = 'bad'
  await view.save()
  assert.ok(view.errors.value.phone)
  assert.equal(saves.length, 0)
  view.selectAvatar(new File(['x'], 'bad.gif', { type: 'image/gif' }))
  assert.ok(view.errors.value.avatar)
  view.resetDraft()
  assert.equal(view.phone.value, '0123456789')
  assert.deepEqual(view.errors.value, {})
  const avatar = new File(['preview'], 'good.png', { type: 'image/png' })
  view.selectAvatar(avatar)
  assert.match(view.preview.value, /^blob:/)
  view.phone.value = ' 09876543210 '
  const save = view.save()
  await view.save()
  assert.deepEqual(saves, [['09876543210', avatar]])
  finish(data('09876543210', 'new.png'))
  await save
  assert.equal(view.preview.value, '')
  assert.equal(view.phone.value, '09876543210')
  assert.equal(sessions.at(-1).avatar, 'new.png')
})

test('rejected saves preserve the draft, while CSRF and unknown outcomes require a canonical read', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  let canonical = data()
  let calls = 0
  const view = scope.run(() =>
    useEmployeeProfile({
      sessionKey: () => 'employee:1:1',
      onSession: () => {},
      service: {
        load: async () => canonical,
        save: async () => {
          calls++
          if (calls === 1) throw new ApiError('Invalid phone', 422, { phone: 'Invalid phone' })
          if (calls === 2) throw new ApiError('Invalid CSRF', 403, { auth: 'csrf' })
          canonical = data('0111111111')
          throw new ApiError('Lost response')
        },
      },
    }),
  )
  await settle()
  view.phone.value = '0111111111'
  view.selectAvatar(new File(['preview'], 'good.png', { type: 'image/png' }))
  const preview = view.preview.value
  await view.save()
  assert.equal(view.preview.value, preview)
  assert.equal(view.phone.value, '0111111111')
  assert.equal(view.errors.value.phone, 'Invalid phone')
  await view.save()
  assert.equal(view.needsReload.value, true)
  await view.save()
  assert.equal(calls, 2)
  await view.load()
  assert.equal(view.phone.value, '0123456789')
  assert.equal(view.needsReload.value, false)
  await view.save()
  assert.equal(view.needsReload.value, true)
  await view.load()
  assert.equal(view.phone.value, '0111111111')
})

test('an expired session clears the draft and ignores a stale mutation response', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const owner = ref('employee:1:1')
  const sessions = []
  let finish
  const view = scope.run(() =>
    useEmployeeProfile({
      sessionKey: () => owner.value,
      onSession: (value) => sessions.push(value),
      service: {
        load: async () => data(),
        save: () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      },
    }),
  )
  await settle()
  view.phone.value = '0999999999'
  const save = view.save()
  owner.value = null
  finish(data('0999999999', 'stale.png'))
  await save
  assert.equal(view.profile.value, null)
  assert.equal(view.phone.value, '')
  assert.equal(sessions.length, 1)
})
