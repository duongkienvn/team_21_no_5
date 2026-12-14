import { computed, onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'

export function employeeAttendanceSession(auth) {
  const identity = auth.identity
  return identity?.role === 'employee'
    ? `${identity.company_id}/${identity.id}/${auth.csrfToken}`
    : null
}

export function useEmployeeAttendance(route, sessionKey, request = api.get) {
  const draftMonth = ref('')
  const currentMonth = ref('')
  const data = ref(null)
  const loading = ref(false)
  const error = ref(null)
  let selectedMonth = ''
  let pending = null

  async function load(month = selectedMonth) {
    const session = sessionKey()
    if (!session || (pending && month === selectedMonth)) return
    pending?.abort()
    selectedMonth = month
    const controller = new AbortController()
    pending = controller
    data.value = null
    error.value = null
    loading.value = true
    try {
      const result = await request(route, {
        params: month ? { month } : {},
        signal: controller.signal,
      })
      if (controller.signal.aborted || sessionKey() !== session) return
      data.value = result.data
      currentMonth.value = result.data.current_month
      if (!month) draftMonth.value = currentMonth.value
    } catch (cause) {
      if (controller.signal.aborted || sessionKey() !== session) return
      error.value = {
        month: cause.errors?.month,
        message: cause.message || 'Không thể tải dữ liệu chấm công.',
      }
    } finally {
      if (pending === controller) {
        pending = null
        loading.value = false
      }
    }
  }

  function clear() {
    pending?.abort()
    pending = null
    selectedMonth = ''
    draftMonth.value = ''
    currentMonth.value = ''
    data.value = null
    error.value = null
    loading.value = false
  }

  watch(
    sessionKey,
    (session) => {
      clear()
      if (session) void load()
    },
    { immediate: true },
  )
  onScopeDispose(clear)

  return {
    data,
    loading,
    error,
    draftMonth,
    currentMonth: computed(() => currentMonth.value),
    submit: () => load(draftMonth.value),
    load,
  }
}

export const attendanceStatuses = {
  gray: 'Không có lịch làm việc',
  P: 'Nghỉ phép cả ngày',
  '½P': 'Nghỉ phép nửa ngày',
  KL: 'Nghỉ không lương',
  '•': 'Đã vào, chưa ra hôm nay',
  T: 'Thiếu giờ ra',
  M: 'Đi muộn',
  S: 'Về sớm',
  MS: 'Đi muộn và về sớm',
  '✓': 'Đủ giờ vào, giờ ra và đúng giờ',
  V: 'Vắng mặt',
}

export const attendanceWeekdays = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ nhật',
]

export function formatWorkMinutes(minutes) {
  if (minutes == null) return '—'
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`
}
