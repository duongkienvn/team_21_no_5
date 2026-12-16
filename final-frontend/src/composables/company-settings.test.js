import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { prepareCompanySettings, useCompanySettings } from './company-settings.js'
import { ApiError } from '../services/api.js'

const draft = {
  code: 'DEMO',
  name: '  Công ty mẫu  ',
  work_start: '08:00',
  work_end: '17:00',
  break_start: '',
  break_end: '',
  work_days: [7, 1, 7, 3],
  late_grace_minutes: '0',
  annual_leave_days: '0.5',
}

test('normalizes only editable fields for the API', () => {
  assert.deepEqual(prepareCompanySettings(draft), {
    errors: {},
    payload: {
      name: 'Công ty mẫu',
      work_start: '08:00',
      work_end: '17:00',
      break_start: null,
      break_end: null,
      work_days: [1, 3, 7],
      late_grace_minutes: 0,
      annual_leave_days: 0.5,
    },
  })
})

test('reports invalid time ranges and numbers without rounding', () => {
  const { errors, payload } = prepareCompanySettings({
    ...draft,
    name: 'ắ'.repeat(101),
    work_end: '08:00',
    break_end: '12:00',
    work_days: [0, 1],
    late_grace_minutes: '1.5',
    annual_leave_days: '0.25',
  })
  assert.equal(payload, null)
  assert.deepEqual(Object.keys(errors).sort(), [
    'annual_leave_days',
    'break_start',
    'late_grace_minutes',
    'name',
    'work_days',
    'work_end',
  ])
})

test('accepts a break on the work boundaries and rejects one outside', () => {
  const input = { ...draft, break_start: '08:00', break_end: '17:00' }
  assert.deepEqual(prepareCompanySettings(input).errors, {})
  const { errors } = prepareCompanySettings({ ...input, break_end: '17:01' })
  assert.equal(errors.break_end, 'Giờ nghỉ trưa không hợp lệ.')
})

const editable = prepareCompanySettings(draft).payload
const saved = { code: draft.code, ...editable }
const settled = () => new Promise(setImmediate)

function setup(t, service) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const session = ref('hr:1')
  const state = scope.run(() => useCompanySettings({ service, sessionKey: () => session.value }))
  return { state, session }
}

test('confirm is read-only, edit preserves input and save field errors restore the input', async (t) => {
  const sent = []
  const { state } = setup(t, {
    load: async () => saved,
    validate: async (payload) => {
      sent.push(['validate', payload])
      return { ...payload }
    },
    save: async (payload) => {
      sent.push(['save', payload])
      if (sent.filter(([action]) => action === 'save').length === 1)
        throw new ApiError('Kiểm tra lại.', 422, { name: 'Tên không hợp lệ.' })
      return { code: saved.code, ...payload }
    },
  })
  await settled()
  state.draft.value.name = '  Tên mới  '
  await state.confirm()
  assert.equal(state.step.value, 2)
  assert.equal(state.review.value.name, 'Tên mới')
  assert.ok(Object.isFrozen(state.review.value))
  assert.deepEqual(sent, [['validate', { ...editable, name: 'Tên mới' }]])
  state.edit()
  assert.equal(state.draft.value.name, '  Tên mới  ')
  await state.confirm()
  await state.save()
  assert.equal(state.step.value, 1)
  assert.equal(state.errors.value.name, 'Tên không hợp lệ.')
  assert.equal(state.draft.value.name, '  Tên mới  ')
  await state.confirm()
  await state.save()
  assert.equal(state.step.value, 3)
})

test('an uncertain save blocks repeated writes and a fresh matching read completes it', async (t) => {
  let db = saved
  let writes = 0
  const { state } = setup(t, {
    load: async () => db,
    validate: async (payload) => payload,
    save: async (payload) => {
      writes++
      db = { code: saved.code, ...payload }
      throw new ApiError('Không thể kết nối.')
    },
  })
  await settled()
  state.draft.value.name = 'Tên đã gửi'
  await state.confirm()
  await Promise.all([state.save(), state.save()])
  await state.save()
  assert.equal(state.uncertain.value, true)
  assert.equal(writes, 1)
  await state.checkSaved()
  assert.equal(state.step.value, 3)
  assert.equal(writes, 1)
})

test('a response from the previous tenant cannot populate the new tenant draft', async (t) => {
  let respond, previousSignal
  let reads = 0
  const { state, session } = setup(t, {
    load(signal) {
      if (reads++ > 0) return Promise.resolve({ ...saved, code: 'NEW', name: 'Công ty B' })
      previousSignal = signal
      return new Promise((resolve) => {
        respond = resolve
      })
    },
  })
  session.value = 'hr:2'
  await nextTick()
  respond(saved)
  await settled()
  assert.ok(previousSignal.aborted)
  assert.equal(state.draft.value.code, 'NEW')
  assert.equal(state.draft.value.name, 'Công ty B')
})
