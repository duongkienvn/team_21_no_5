import { computed, onScopeDispose, ref } from 'vue'
import { api } from '../services/api.js'

export function attendanceMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now)
  const year = parts.find(({ type }) => type === 'year').value
  const month = parts.find(({ type }) => type === 'month').value
  return `${year}-${month}`
}

export function useAttendance(request = api.get, initialMonth = attendanceMonth()) {
  const draftMonth = ref(initialMonth)
  const selection = ref({ month: initialMonth, page: 1 })
  const result = ref(null)
  const loading = ref(false)
  const error = ref(null)
  const lifetime = new AbortController()
  onScopeDispose(() => lifetime.abort())

  const pagination = computed(() =>
    result.value?.month === selection.value.month ? result.value.pagination : null,
  )
  const rows = computed(() =>
    pagination.value
      ? result.value.items.map((row) => ({
          ...row,
          key: `${row.work_date}/${row.employee_code}`,
          check_in: row.check_in?.slice(11) ?? '—',
          check_out: row.check_out?.slice(11) ?? '—',
          late_minutes: row.late_minutes ?? '—',
          early_minutes: row.early_minutes ?? '—',
          work_minutes: row.work_minutes ?? '—',
        }))
      : [],
  )

  async function load(next = selection.value) {
    if (loading.value || lifetime.signal.aborted) return
    selection.value = next
    loading.value = true
    error.value = null
    try {
      const { data } = await request('attendance', { params: next, signal: lifetime.signal })
      if (!lifetime.signal.aborted) result.value = data
    } catch (cause) {
      if (!lifetime.signal.aborted) {
        error.value = {
          month: cause.errors?.month || '',
          message:
            cause.status === 0
              ? cause.message
              : 'Không thể tải dữ liệu chấm công. Vui lòng thử lại.',
        }
      }
    } finally {
      loading.value = false
    }
  }

  return {
    draftMonth,
    month: computed(() => selection.value.month),
    pagination,
    rows,
    loading,
    error,
    load,
    submit: () => load({ month: draftMonth.value, page: 1 }),
    changePage: ({ page }) => load({ month: selection.value.month, page }),
  }
}
