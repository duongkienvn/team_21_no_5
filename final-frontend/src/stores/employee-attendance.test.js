import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, nextTick, ref } from 'vue'
import { useAttendancePunches } from './employee-attendance.js'

const day = '2026-12-14'
const month = '2026-12'

function snapshot(action, checkIn = null, checkOut = null) {
  return {
    today: { date: day, action, check_in: checkIn, check_out: checkOut },
    current_month: month,
    server_time: `${day}T12:48:00+07:00`,
    schedule: {},
  }
}

function setup(t) {
  const session = ref('employee1')
  const scope = effectScope()
  const reads = []
  const writes = []
  const request =
    (calls) =>
    (route, ...args) =>
      new Promise((resolve, reject) => {
        calls.push({ route, args, resolve: (data) => resolve({ data, message: 'Saved' }), reject })
      })
  const state = scope.run(() =>
    useAttendancePunches(() => session.value, {
      get: request(reads),
      post: request(writes),
    }),
  )
  t.after(() => scope.stop())
  return { session, state, reads, writes }
}

test('one check-in uses the observed date and publishes confirmed state to both pages', async (t) => {
  const { state, reads, writes } = setup(t)
  reads[0].resolve(snapshot('check-in'))
  await nextTick()
  const today = state.data.value.today
  const save = state.punch(today)
  assert.equal(state.submitting.value, true)
  await state.punch(today)
  await state.refresh()
  assert.equal(writes.length, 1)
  assert.equal(reads.length, 1)
  assert.equal(writes[0].route, 'employee-attendance-check-in')
  assert.deepEqual(writes[0].args[0], { expected_date: day })
  writes[0].resolve({ ...snapshot('check-out', '12:48:03'), recorded_date: day })
  await save
  assert.equal(state.data.value.today.action, 'check-out')
  assert.equal(state.submitting.value, false)
  assert.deepEqual(state.lastChange.value, { month, serverMonth: month })
  assert.equal(state.feedback.value.error, false)
})

test('repeat checkout sends previous saved punches and an already stale dialog cannot write', async (t) => {
  const { state, reads, writes } = setup(t)
  const prior = snapshot('repeat-check-out', '09:15:00', '12:12:00')
  reads[0].resolve(prior)
  await nextTick()
  const save = state.punch(prior.today)
  assert.equal(writes[0].route, 'employee-attendance-check-out')
  assert.deepEqual(writes[0].args[0], {
    expected_date: day,
    expected_check_in: '09:15:00',
    expected_check_out: '12:12:00',
  })
  writes[0].resolve({ ...snapshot('repeat-check-out', '09:15:00', '12:48:01'), recorded_date: day })
  await save
  await state.punch(prior.today)
  assert.equal(writes.length, 1)
  assert.equal(state.feedback.value.error, true)
})

test('lost POST result blocks writes until a fresh GET, including when the first GET fails', async (t) => {
  const { state, reads, writes } = setup(t)
  const prior = snapshot('check-out', '08:30:22')
  reads[0].resolve(prior)
  await nextTick()
  const save = state.punch(prior.today)
  assert.equal(writes[0].args[0].expected_check_out, null)
  writes[0].reject(new Error('Response lost'))
  await nextTick()
  assert.equal(reads.length, 2)
  assert.equal(state.submitting.value, true)
  assert.equal(state.data.value, null)
  await state.punch(prior.today)
  assert.equal(writes.length, 1)
  reads[1].reject(new Error('Offline'))
  await save
  assert.equal(state.submitting.value, false)
  assert.equal(state.error.value.message, 'Offline')
  await state.punch(prior.today)
  assert.equal(writes.length, 1)
  const reload = state.refresh()
  reads[2].resolve(snapshot('repeat-check-out', '08:30:22', '12:48:00'))
  await reload
  assert.equal(state.data.value.today.check_out, '12:48:00')
  assert.deepEqual(state.lastChange.value, { month, serverMonth: month })
  assert.equal(writes.length, 1)
})

test('an auth change aborts a pending presentation and the next employee starts fresh', async (t) => {
  const { state, reads, writes, session } = setup(t)
  const prior = snapshot('check-in')
  reads[0].resolve(prior)
  await nextTick()
  const save = state.punch(prior.today)
  session.value = 'employee2'
  await nextTick()
  assert.equal(writes[0].args[1].signal.aborted, true)
  writes[0].resolve({ ...snapshot('check-out', '12:48:01'), recorded_date: day })
  reads[1].resolve(prior)
  await save
  assert.equal(state.submitting.value, false)
  assert.equal(state.data.value.today.check_in, null)
  assert.equal(state.lastChange.value, null)
})
