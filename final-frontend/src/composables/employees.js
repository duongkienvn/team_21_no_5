import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { api } from '../services/api.js'

export const employeePageSizes = [10, 20]
export const employeeRequestKey = Symbol('employeeRequest')

function defaultFilters() {
  return { q: '', department: '', job_title: '', skill: [], status: [1] }
}

export function useEmployees(request = api.get, sessionKey) {
  const draft = reactive(defaultFilters())
  const result = ref(null)
  const loading = ref(false)
  const error = ref(false)
  const options = ref(null)
  const optionsLoading = ref(false)
  const optionsError = ref(false)
  let selection = { page: 1, per_page: employeePageSizes[0] }
  let applied = defaultFilters()
  let pendingList, pendingOptions
  let disposed = false
  let sessionChange = 0

  const pagination = computed(() => result.value?.pagination)
  const rows = computed(() => {
    if (!result.value) return []
    const offset = (pagination.value.page - 1) * pagination.value.per_page
    return result.value.items.map((employee, index) => ({
      ...employee,
      number: offset + index + 1,
      skills: employee.skills.join(', ') || '—',
    }))
  })

  async function load() {
    if (disposed || (sessionKey && !sessionKey())) return
    pendingList?.abort()
    const controller = new AbortController()
    pendingList = controller
    result.value = null
    loading.value = true
    error.value = false
    try {
      const { data } = await request('employees', {
        params: {
          ...applied,
          ...selection,
          skill: applied.skill.join(','),
          status: applied.status.join(','),
        },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (
        !Array.isArray(data?.items) ||
        !Number.isInteger(data.pagination?.total_pages) ||
        data.pagination.total_pages < 1
      ) {
        throw new Error('Invalid employee list')
      }
      if (selection.page > data.pagination.total_pages && !data.items.length) {
        selection.page = data.pagination.total_pages
        return load()
      }
      result.value = data
    } catch {
      if (!controller.signal.aborted) error.value = true
    } finally {
      if (pendingList === controller) {
        pendingList = undefined
        loading.value = false
      }
    }
  }

  async function loadOptions() {
    if (disposed || (sessionKey && !sessionKey())) return
    pendingOptions?.abort()
    const controller = new AbortController()
    pendingOptions = controller
    optionsLoading.value = true
    optionsError.value = false
    try {
      const { data } = await request('employee-filter-options', { signal: controller.signal })
      if (!controller.signal.aborted) options.value = data
    } catch {
      if (!controller.signal.aborted) optionsError.value = true
    } finally {
      if (pendingOptions === controller) {
        pendingOptions = undefined
        optionsLoading.value = false
      }
    }
  }

  function changePage(page, perPage = selection.per_page) {
    if (!employeePageSizes.includes(perPage)) return
    if (perPage !== selection.per_page) {
      selection = { page: 1, per_page: perPage }
    } else {
      if (
        !pagination.value ||
        !Number.isInteger(page) ||
        page < 1 ||
        page > pagination.value.total_pages ||
        page === selection.page
      )
        return
      selection.page = page
    }
    return load()
  }

  function search() {
    applied = {
      ...draft,
      q: draft.q.trim(),
      skill: [...draft.skill],
      status: [...draft.status],
    }
    selection.page = 1
    return load()
  }

  function clear() {
    Object.assign(draft, defaultFilters())
    return search()
  }

  function cancelRequests() {
    pendingList?.abort()
    pendingOptions?.abort()
    pendingList = pendingOptions = undefined
  }

  if (sessionKey) {
    watch(
      sessionKey,
      (key) => {
        const change = ++sessionChange
        cancelRequests()
        result.value = options.value = null
        loading.value = optionsLoading.value = error.value = optionsError.value = false
        applied = defaultFilters()
        Object.assign(draft, defaultFilters())
        selection = { page: 1, per_page: employeePageSizes[0] }
        if (key) {
          // Wait for the auth store to finish applying the session before making requests.
          queueMicrotask(() => {
            if (change === sessionChange && !disposed) {
              load()
              loadOptions()
            }
          })
        }
      },
      { flush: 'sync' },
    )
  }

  onScopeDispose(() => {
    disposed = true
    cancelRequests()
  })

  return {
    draft,
    pagination,
    rows,
    loading,
    error,
    load,
    changePage,
    search,
    clear,
    options,
    optionsLoading,
    optionsError,
    loadOptions,
  }
}
