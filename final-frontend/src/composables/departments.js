import { computed, onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'

export const departmentRequestKey = Symbol('departmentRequest')

export function useDepartments(request = api.get, sessionKey, initial = {}) {
  const selection = ref({ page: 1, per_page: 10, ...initial })
  const keyword = ref(initial.q ?? '')
  const result = ref(null)
  const loading = ref(false)
  const error = ref(false)
  let pending
  let disposed = false

  const pagination = computed(() => result.value?.pagination)
  const rows = computed(() => {
    if (!result.value) return []
    const { items, pagination } = result.value
    const offset = (pagination.page - 1) * pagination.per_page
    return items.map((item, index) => ({
      ...item,
      position: offset + index + 1,
      manager_name: item.manager_name ?? '—',
    }))
  })

  function clear() {
    pending?.abort()
    pending = undefined
    result.value = null
    loading.value = false
    error.value = false
  }

  async function load() {
    if (disposed || (sessionKey && !sessionKey())) return
    clear()
    const controller = new AbortController()
    pending = controller
    loading.value = true
    try {
      const { data } = await request('departments', {
        params: { ...selection.value },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!Array.isArray(data?.items) || !data.pagination)
        throw new Error('Invalid department list')
      const lastPage = Math.max(1, data.pagination.total_pages)
      if (selection.value.page > lastPage && !data.items.length) {
        selection.value.page = lastPage
        return load()
      }
      result.value = data
      selection.value = {
        ...selection.value,
        page: data.pagination.page,
        per_page: data.pagination.per_page,
      }
    } catch {
      if (!controller.signal.aborted) error.value = true
    } finally {
      if (pending === controller) {
        pending = undefined
        loading.value = false
      }
    }
  }

  function changePage({ page, perPage }) {
    selection.value = {
      ...selection.value,
      page: perPage !== selection.value.per_page ? 1 : page,
      per_page: perPage,
    }
    return load()
  }

  function search() {
    const q = keyword.value.trim()
    const { per_page } = selection.value
    selection.value = { page: 1, per_page, ...(q ? { q } : {}) }
    return load()
  }

  if (sessionKey) {
    watch(
      sessionKey,
      (key) => {
        clear()
        selection.value = { page: 1, per_page: 10 }
        keyword.value = ''
        if (key) load()
      },
      { flush: 'sync' },
    )
  }
  onScopeDispose(() => {
    disposed = true
    clear()
  })

  const filters = computed(() => selection.value)
  return { pagination, rows, loading, error, keyword, filters, load, changePage, search }
}
