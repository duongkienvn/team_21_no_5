import { defineStore } from 'pinia'
import { onScopeDispose, ref, watch } from 'vue'
import {
  useEmployeeAttendance,
  employeeAttendanceSession,
} from '../composables/employee-attendance.js'
import { api } from '../services/api.js'
import { useAuthStore } from './auth.js'

function samePunches(a, b) {
  return a?.date === b?.date && a?.check_in === b?.check_in && a?.check_out === b?.check_out
}

export function useAttendancePunches(sessionKey, { get = api.get, post = api.post } = {}) {
  const overview = useEmployeeAttendance('employee-attendance-overview', sessionKey, get)
  const receivedAt = ref(0)
  watch(
    overview.data,
    (data) => {
      receivedAt.value = data ? performance.now() : 0
    },
    { flush: 'sync' },
  )
  const submitting = ref(false)
  const feedback = ref(null)
  const lastChange = ref(null)
  let mutation = null
  let recovery = null

  function notify(snapshot, date = snapshot.today.date) {
    lastChange.value = { month: date.slice(0, 7), serverMonth: snapshot.current_month }
  }

  function reconcile(session) {
    const snapshot = overview.data.value
    if (!snapshot || !recovery || sessionKey() !== session) return
    if (!samePunches(recovery, snapshot.today)) notify(snapshot, recovery.date)
    recovery = null
  }

  async function refresh() {
    if (mutation) return
    const session = sessionKey()
    await overview.load()
    reconcile(session)
  }

  async function punch(observed) {
    const session = sessionKey()
    const today = overview.data.value?.today
    if (!session || mutation || recovery || !observed?.action) return
    if (
      overview.loading.value ||
      !samePunches(observed, today) ||
      observed.action !== today?.action
    ) {
      feedback.value = {
        error: true,
        message: 'Dữ liệu chấm công đã thay đổi. Hãy kiểm tra giờ đã lưu.',
      }
      return
    }

    const checkout = observed.action !== 'check-in'
    const body = { expected_date: observed.date }
    if (checkout) {
      body.expected_check_in = observed.check_in
      body.expected_check_out = observed.check_out
    }
    const controller = new AbortController()
    mutation = controller
    submitting.value = true
    feedback.value = null
    overview.cancel()
    const owned = () => mutation === controller && sessionKey() === session
    try {
      const { data, message } = await post(
        checkout ? 'employee-attendance-check-out' : 'employee-attendance-check-in',
        body,
        { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) },
      )
      if (!owned()) return
      if (!data?.today || typeof data.recorded_date !== 'string') {
        throw new Error('Phản hồi ghi công thiếu dữ liệu.')
      }
      overview.data.value = data
      feedback.value = { error: false, message }
      notify(data, data.recorded_date)
    } catch (error) {
      if (!owned()) return
      const unknown = !(error.status >= 400 && error.status < 500)
      feedback.value = {
        error: true,
        message: unknown
          ? 'Chưa xác nhận được kết quả ghi công. Hãy kiểm tra trạng thái đã lưu trước khi thao tác lại.'
          : error.message,
      }
      // The next write must start from a fresh GET, even when the POST outcome was lost.
      recovery = observed
      await overview.load()
      reconcile(session)
    } finally {
      if (owned()) {
        mutation = null
        submitting.value = false
      }
    }
  }

  function clear() {
    mutation?.abort()
    overview.cancel()
    overview.data.value = null
    mutation = null
    recovery = null
    submitting.value = false
    feedback.value = null
    lastChange.value = null
  }

  watch(sessionKey, clear, { flush: 'sync' })
  onScopeDispose(clear)
  return {
    data: overview.data,
    loading: overview.loading,
    error: overview.error,
    submitting,
    receivedAt,
    feedback,
    lastChange,
    refresh,
    punch,
  }
}

export const useEmployeeAttendanceStore = defineStore('employeeAttendance', () => {
  const auth = useAuthStore()
  return useAttendancePunches(() => employeeAttendanceSession(auth))
})
