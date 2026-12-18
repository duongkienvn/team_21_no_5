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

export function useAttendance(request = api.get, initialMonth = '', filters = {}) {
  const draftMonth = ref(initialMonth)
  const department = ref(filters.department_id || '')
  const keyword = ref(filters.q || '')
  const currentMonth = ref('')
  const departments = ref([])
  const params = (page) => ({
    ...(draftMonth.value && { month: draftMonth.value }),
    ...(department.value && { department_id: department.value }),
    ...(keyword.value && { q: keyword.value }),
    page,
  })
  const selection = ref(params(filters.page || 1))
  const result = ref(null)
  const loading = ref(false)
  const error = ref(null)
  const lifetime = new AbortController()
  onScopeDispose(() => lifetime.abort())

  const pagination = computed(() => result.value?.pagination ?? null)
  const rows = computed(() => result.value?.items ?? [])
  function clear() {
    lifetime.abort()
    departments.value = []
    result.value = null
  }

  async function load(next = selection.value) {
    if (loading.value || lifetime.signal.aborted) return
    result.value = null
    selection.value = next
    loading.value = true
    error.value = null
    try {
      const { data } = await request('attendance-grid', { params: next, signal: lifetime.signal })
      if (!lifetime.signal.aborted) {
        result.value = data
        selection.value = { ...next, month: data.month }
        if (!draftMonth.value) draftMonth.value = data.month
        currentMonth.value = data.current_month
        departments.value = data.departments || []
      }
    } catch (cause) {
      if (!lifetime.signal.aborted) {
        if (cause.status === 403 || cause.status === 401) clear()
        error.value = {
          ...cause.errors,
          month: cause.errors?.month || '',
          message:
            cause.status === 0 || cause.status === 404 || cause.status === 422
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
    department,
    keyword,
    currentMonth,
    departments,
    selection,
    result,
    clear,
    month: computed(() => selection.value.month),
    pagination,
    rows,
    loading,
    error,
    load,
    submit: () => load(params(1)),
    changePage: ({ page }) => load({ ...selection.value, page }),
  }
}
