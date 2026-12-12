import { computed, onScopeDispose, ref } from 'vue'
import { api } from '../services/api.js'

export const employeePageSize = 20
export const employeeRequestKey = Symbol('employeeRequest')

export function useEmployees(request = api.get) {
  const result = ref(null)
  const loading = ref(false)
  const error = ref(false)
  const lifetime = new AbortController()
  let requestedPage = 1
  onScopeDispose(() => lifetime.abort())

  const pagination = computed(() => result.value?.pagination)
  const rows = computed(() => {
    if (!result.value || error.value) return []
    const offset = (pagination.value.page - 1) * employeePageSize
    return result.value.items.map((employee, index) => ({
      ...employee,
      number: offset + index + 1,
      skills: employee.skills.join(', ') || '—',
    }))
  })

  async function load(page = requestedPage) {
    if (loading.value || lifetime.signal.aborted) return
    requestedPage = page
    loading.value = true
    error.value = false
    try {
      const { data } = await request('employees', { params: { page }, signal: lifetime.signal })
      if (!lifetime.signal.aborted) result.value = data
    } catch {
      if (!lifetime.signal.aborted) error.value = true
    } finally {
      loading.value = false
    }
  }

  function changePage(page) {
    if (page >= 1 && page <= pagination.value?.total_pages && page !== pagination.value.page) {
      return load(page)
    }
  }

  return { pagination, rows, loading, error, load, changePage }
}
