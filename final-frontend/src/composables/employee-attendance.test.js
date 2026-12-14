import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import {
  formatWorkMinutes,
  useAttendanceClock,
  useEmployeeAttendance,
} from './employee-attendance.js'

function setup(t, route = 'employee-attendance') {
  const key = ref('tenant1/employee1/session1')
  const calls = []
  const request = (name, options) =>
    new Promise((resolve, reject) =>
      calls.push({
        name,
        ...options,
        reject,
        reply: (data) => resolve({ data }),
      }),
    )
  const scope = effectScope()
  const state = scope.run(() => useEmployeeAttendance(route, () => key.value, request))
  t.after(() => scope.stop())
  return { key, calls, state, scope }
}

test('history starts from the server month and can show a month with no rows', async (t) => {
  const { calls, state } = setup(t)
  assert.equal(state.loading.value, true)
  assert.equal(state.draftMonth.value, '')
  assert.deepEqual(calls[0].params, {})
  calls[0].reply({ current_month: '2024-03', month: '2024-03', days: [] })
  await nextTick()
  assert.equal(state.currentMonth.value, '2024-03')
  assert.equal(state.draftMonth.value, '2024-03')
  assert.deepEqual(state.data.value.days, [])
  assert.equal(state.loading.value, false)
})

test('latest month wins even when an aborted transport still resolves', async (t) => {
  const { calls, state } = setup(t)
  calls[0].reply({ current_month: '2024-04', month: '2024-04' })
  await nextTick()
  state.draftMonth.value = '2024-02'
  const february = state.submit()
  state.draftMonth.value = '2024-03'
  const march = state.submit()
  await state.submit()
  assert.equal(calls.length, 3)
  assert.equal(calls[1].signal.aborted, true)
  assert.deepEqual(calls[2].params, { month: '2024-03' })
  calls[2].reply({ current_month: '2024-04', month: '2024-03', summary: { work_days: 3.5 } })
  await march
  calls[1].reply({ current_month: '2024-04', month: '2024-02' })
  await february
  assert.equal(state.data.value.month, '2024-03')
  assert.equal(state.data.value.summary.work_days, 3.5)
  assert.equal(state.draftMonth.value, '2024-03')
})

test('error is cleared on retry and retry preserves the selected month', async (t) => {
  const { calls, state } = setup(t)
  calls[0].reply({ current_month: '2024-04', month: '2024-04' })
  await nextTick()
  state.draftMonth.value = '2024-02'
  const view = state.submit()
  calls[1].reject(new Error('Network unavailable'))
  await view
  assert.equal(state.error.value.message, 'Network unavailable')
  assert.equal(state.data.value, null)
  const retry = state.load()
  assert.equal(state.error.value, null)
  assert.deepEqual(calls[2].params, { month: '2024-02' })
  calls[2].reply({ current_month: '2024-04', month: '2024-02' })
  await retry
  assert.equal(state.data.value.month, '2024-02')
})

test('validation errors expose server field feedback', async (t) => {
  const { calls, state } = setup(t)
  calls[0].reply({ current_month: '2024-04', month: '2024-04' })
  await nextTick()
  state.draftMonth.value = '2024-05'
  const invalid = state.submit()
  calls[1].reject({ message: 'Sai tháng', errors: { month: 'Không chọn tháng tương lai.' } })
  await invalid
  assert.equal(state.error.value.month, 'Không chọn tháng tương lai.')
  assert.equal(state.currentMonth.value, '2024-04')
})

test('Home uses the same request lifecycle and drops data on logout, role change or unmount', async (t) => {
  const { key, calls, state, scope } = setup(t, 'employee-attendance-overview')
  assert.equal(calls[0].name, 'employee-attendance-overview')
  key.value = 'tenant2/employee2/session2'
  await nextTick()
  assert.equal(calls[0].signal.aborted, true)
  calls[0].reply({ current_month: '2024-03', leave: { pending_count: 42 } })
  calls[1].reply({ current_month: '2024-03', leave: { pending_count: 2 } })
  await nextTick()
  assert.equal(state.data.value.leave.pending_count, 2)
  const refresh = state.load()
  key.value = null
  await nextTick()
  calls[2].reply({ current_month: '2024-03', leave: { pending_count: 13 } })
  await refresh
  assert.equal(state.data.value, null)
  assert.equal(state.loading.value, false)
  key.value = 'tenant1/employee1/session3'
  await nextTick()
  scope.stop()
  assert.equal(calls[3].signal.aborted, true)
  calls[3].reply({ current_month: '2024-03' })
  await nextTick()
  assert.equal(state.data.value, null)
})

test('format work minutes preserves missing and zero values', () => {
  assert.equal(formatWorkMinutes(null), '—')
  assert.equal(formatWorkMinutes(0), '0 giờ 0 phút')
  assert.equal(formatWorkMinutes(443), '7 giờ 23 phút')
})

test('refresh after a punch supersedes a current-month read without replacing an unsent month', async (t) => {
  const { calls, state } = setup(t)
  calls[0].reply({ current_month: '2024-04', month: '2024-04' })
  await nextTick()
  const old = state.load()
  state.draftMonth.value = '2024-02'
  const refresh = state.refreshCurrentMonth('2024-04', '2024-04')
  assert.equal(calls[1].signal.aborted, true)
  calls[2].reply({ current_month: '2024-04', month: '2024-04', summary: { work_days: 1 } })
  await refresh
  calls[1].reply({ current_month: '2024-04', month: '2024-04', summary: { work_days: 0 } })
  await old
  assert.equal(state.data.value.summary.work_days, 1)
  assert.equal(state.draftMonth.value, '2024-02')
  const past = state.submit()
  assert.equal(calls[3].signal.aborted, false)
  await state.refreshCurrentMonth('2024-04', '2024-04')
  assert.equal(calls.length, 4)
  calls[3].reply({ current_month: '2024-04', month: '2024-02' })
  await past
  assert.equal(state.data.value.month, '2024-02')
  assert.equal(state.draftMonth.value, '2024-02')
})

test('a mounted clock uses elapsed time since the server read, refreshes once at midnight and cleans up', () => {
  const source = ref({ server_time: '2024-04-30T23:59:58+07:00', today: { date: '2024-04-30' } })
  const scope = effectScope()
  let elapsed = 1500
  let stopped = false
  let tick
  let refreshes = 0
  const clock = scope.run(() =>
    useAttendanceClock(
      () => source.value,
      () => 500,
      () => refreshes++,
      {
        elapsed: () => elapsed,
        everySecond(callback) {
          tick = callback
          return 10
        },
        stop(timer) {
          assert.equal(timer, 10)
          stopped = true
        },
      },
    ),
  )
  assert.equal(clock.value, '23:59:59')
  elapsed = 2500
  tick()
  tick()
  assert.equal(clock.value, '00:00:00')
  assert.equal(refreshes, 1)
  scope.stop()
  assert.equal(stopped, true)
})
