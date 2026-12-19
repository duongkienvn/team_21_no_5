import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { attendanceMonth, useAttendance } from './attendance.js'
import { ApiError } from '../services/api.js'

test('the default month rolls over at midnight in the application timezone', () => {
  assert.equal(attendanceMonth(new Date('2026-11-30T16:59:59Z')), '2026-11')
  assert.equal(attendanceMonth(new Date('2026-11-30T17:00:00Z')), '2026-12')
})

test('attendance loads, paginates the applied month and resets on submit', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const calls = []
  const view = scope.run(() =>
    useAttendance(async (route, { params }) => {
      calls.push({ route, ...params })
      return {
        data: {
          month: params.month,
          items: [
            {
              days: [
                {
                  date: '2026-11-30',
                  employee_code: 'NV0018',
                  check_in: '08:45:00',
                  check_out: null,
                  late_minutes: 15,
                  early_minutes: 0,
                  work_minutes: 0,
                },
              ],
            },
          ],
          pagination: { page: params.page, per_page: 20, total: 25 },
        },
      }
    }, '2026-11'),
  )
  const firstLoad = view.load()
  assert.equal(view.loading.value, true)
  await firstLoad
  assert.equal(view.loading.value, false)
  assert.equal(view.rows.value[0].days[0].check_in, '08:45:00')
  assert.equal(view.rows.value[0].days[0].check_out, null)
  assert.equal(view.rows.value[0].days[0].work_minutes, 0)
  view.draftMonth.value = '2026-10'
  await view.changePage({ page: 2 })
  assert.equal(view.month.value, '2026-11')
  await view.submit()
  assert.equal(view.month.value, '2026-10')
  assert.equal(view.pagination.value.page, 1)
  assert.deepEqual(calls, [
    { route: 'attendance-grid', month: '2026-11', page: 1 },
    { route: 'attendance-grid', month: '2026-11', page: 2 },
    { route: 'attendance-grid', month: '2026-10', page: 1 },
  ])
})

test('attendance distinguishes errors and empty results and retries the failed request', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const calls = []
  const view = scope.run(() =>
    useAttendance(async (_, { params }) => {
      calls.push(params)
      if (calls.length === 1) throw new ApiError('Offline')
      if (calls.length === 2) throw new ApiError('Check the month', 422, { month: 'Invalid month' })
      return { data: { month: params.month, items: [], pagination: { total: 0 } } }
    }, '2026-11'),
  )
  await view.load()
  assert.equal(view.error.value.message, 'Offline')
  view.draftMonth.value = '2026-10'
  await view.load()
  assert.deepEqual(calls[1], calls[0])
  assert.equal(view.error.value.month, 'Invalid month')
  await view.submit()
  assert.equal(view.error.value, null)
  assert.deepEqual(view.rows.value, [])
  assert.equal(view.pagination.value.total, 0)
})

test('leaving the attendance view aborts an outstanding request', async () => {
  const scope = effectScope()
  const view = scope.run(() =>
    useAttendance(
      (_, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
      '2026-11',
    ),
  )
  const pending = view.load()
  scope.stop()
  await pending
  assert.equal(view.error.value, null)
  assert.deepEqual(view.rows.value, [])
})

test('grid waits for the server month and clears on identity change', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const view = scope.run(() =>
    useAttendance(async (_, { params }) => {
      assert.deepEqual(params, { page: 1 })
      return { data: { month: '2024-02', items: [{ id: 1 }], pagination: { total: 1 } } }
    }),
  )
  assert.equal(view.pagination.value, null)
  await view.load()
  assert.equal(view.draftMonth.value, '2024-02')
  view.clear()
  assert.deepEqual(view.rows.value, [])
})
