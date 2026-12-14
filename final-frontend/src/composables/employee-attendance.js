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

  async function load(month = selectedMonth, { force = false, syncDraft = true } = {}) {
    const session = sessionKey()
    if (!session || (!force && pending && month === selectedMonth)) return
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
      if (!month && syncDraft) draftMonth.value = currentMonth.value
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

  function cancel() {
    pending?.abort()
    pending = null
    loading.value = false
  }

  function clear() {
    cancel()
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
    refreshCurrentMonth(month, serverMonth) {
      const visibleMonth = selectedMonth || currentMonth.value || serverMonth
      if (month !== serverMonth || visibleMonth !== serverMonth) return
      return load(selectedMonth, { force: true, syncDraft: !currentMonth.value })
    },
    cancel,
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

export function useAttendanceClock(
  snapshot,
  receivedAt,
  onDateChange,
  {
    elapsed = () => performance.now(),
    everySecond = (callback) => setInterval(callback, 1000),
    stop = clearInterval,
  } = {},
) {
  const clock = ref('')
  const zone = { timeZone: 'Asia/Ho_Chi_Minh' }
  const clockFormat = new Intl.DateTimeFormat('vi-VN', {
    ...zone,
    timeStyle: 'medium',
    hourCycle: 'h23',
  })
  const dayFormat = new Intl.DateTimeFormat('sv-SE', { ...zone, dateStyle: 'short' })
  watch(
    snapshot,
    (data, _, onCleanup) => {
      clock.value = ''
      if (!data) return
      const start = receivedAt()
      const instant = Date.parse(data.server_time)
      let advancedDate = false
      function tick() {
        const now = instant + elapsed() - start
        clock.value = clockFormat.format(now)
        if (!advancedDate && dayFormat.format(now) !== data.today.date) {
          advancedDate = true
          onDateChange()
        }
      }
      tick()
      const timer = everySecond(tick)
      onCleanup(() => stop(timer))
    },
    { immediate: true },
  )
  return clock
}
