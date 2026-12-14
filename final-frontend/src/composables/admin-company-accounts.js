import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { api, API_BASE_URL } from '../services/api.js'

export const companyAccountStatuses = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: '0', label: 'Chưa kích hoạt', variant: 'warning' },
  { value: '1', label: 'Hoạt động', variant: 'success' },
  { value: '2', label: 'Bị khóa', variant: 'danger' },
]
export function companyAccountAvatar(filename, base = API_BASE_URL) {
  return typeof filename === 'string' &&
    filename.length <= 250 &&
    filename.trim() === filename &&
    /^[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|gif)$/i.test(filename)
    ? `${base.replace(/\/+$/, '')}/avatar/${encodeURIComponent(filename)}`
    : ''
}
const defaults = () => ({ status: '', q: '', reset_requested: false })

export function useAdminCompanyAccounts(request = api.get, sessionKey) {
  const filters = reactive(defaults())
  const selection = ref({ status: '', q: '', reset_requested: '0', page: 1, per_page: 10 })
  const result = ref(null)
  const loading = ref(false)
  const error = ref('')
  const fieldError = ref('')
  let pending, pendingKey
  let disposed = false
  const pagination = computed(() => result.value?.pagination)
  const rows = computed(() => {
    if (!result.value) return []
    const offset = (pagination.value.page - 1) * pagination.value.per_page
    return result.value.items.map((item, index) => ({
      ...item,
      position: offset + index + 1,
      avatarUrl: companyAccountAvatar(item.avatar),
      statusLabel:
        companyAccountStatuses.find((status) => status.value === String(item.status))?.label || '—',
      statusVariant:
        companyAccountStatuses.find((status) => status.value === String(item.status))?.variant ||
        'neutral',
    }))
  })
  function clear() {
    pending?.abort()
    pending = pendingKey = undefined
    result.value = null
    loading.value = false
    error.value = ''
  }
  async function load({ force = false } = {}) {
    if (disposed || (sessionKey && !sessionKey())) return
    const key = JSON.stringify(selection.value)
    if (pending && pendingKey === key && !force) return
    clear()
    const controller = new AbortController()
    pending = controller
    pendingKey = key
    loading.value = true
    try {
      const { data } = await request('admin-company-accounts', {
        params: { ...selection.value },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (
        !Array.isArray(data?.items) ||
        data.items.some(
          (item) =>
            !Number.isInteger(item?.id) ||
            item.id < 1 ||
            typeof item.name !== 'string' ||
            typeof item.email !== 'string' ||
            ![0, 1, 2].includes(item.status) ||
            ![0, 1].includes(item.reset_requested) ||
            typeof item.created !== 'string' ||
            !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(item.created),
        ) ||
        !data.pagination ||
        data.pagination.page !== selection.value.page ||
        data.pagination.per_page !== selection.value.per_page ||
        !Number.isInteger(data.pagination.total) ||
        data.pagination.total < 0 ||
        data.pagination.total_pages !==
          Math.max(1, Math.ceil(data.pagination.total / data.pagination.per_page))
      ) {
        throw new Error('Invalid company-account list')
      }
      result.value = data
    } catch (cause) {
      if (!controller.signal.aborted) {
        error.value =
          cause.status === 403
            ? 'Bạn không có quyền xem danh sách tài khoản công ty.'
            : 'Không tải được danh sách tài khoản công ty. Vui lòng thử lại.'
      }
    } finally {
      if (pending === controller) {
        pending = pendingKey = undefined
        loading.value = false
      }
    }
  }
  function applyFilters() {
    fieldError.value =
      [...filters.q].length > 100 || filters.q.includes('\0')
        ? 'Từ khóa không được vượt quá 100 ký tự và phải hợp lệ.'
        : ''
    if (fieldError.value) return
    selection.value = {
      ...selection.value,
      page: 1,
      status: filters.status,
      q: filters.q.replace(/^[ \t\n\r\v]+|[ \t\n\r\v]+$/g, ''),
      reset_requested: filters.reset_requested ? '1' : '0',
    }
    return load()
  }
  function resetFilters() {
    Object.assign(filters, defaults())
    fieldError.value = ''
    selection.value = { status: '', q: '', reset_requested: '0', page: 1, per_page: 10 }
    return load()
  }
  function changePage({ page, perPage }) {
    if (![10, 20].includes(perPage) || !Number.isInteger(page) || page < 1 || page > 1000000) return
    const next = {
      ...selection.value,
      page: perPage !== selection.value.per_page ? 1 : page,
      per_page: perPage,
    }
    if (JSON.stringify(next) === JSON.stringify(selection.value)) return
    selection.value = next
    return load()
  }
  async function refreshAfterAction() {
    await load({ force: true })
    if (
      pagination.value &&
      selection.value.page > 1 &&
      (selection.value.page > pagination.value.total_pages || result.value.items.length === 0)
    ) {
      selection.value = {
        ...selection.value,
        page: Math.max(1, Math.min(pagination.value.total_pages, selection.value.page - 1)),
      }
      await load({ force: true })
    }
  }
  if (sessionKey)
    watch(
      sessionKey,
      (key) => {
        clear()
        Object.assign(filters, defaults())
        fieldError.value = ''
        selection.value = { status: '', q: '', reset_requested: '0', page: 1, per_page: 10 }
        if (key) void load()
      },
      { flush: 'sync' },
    )
  onScopeDispose(() => {
    disposed = true
    clear()
  })
  return {
    filters,
    selection,
    pagination,
    rows,
    loading,
    error,
    fieldError,
    load,
    applyFilters,
    resetFilters,
    changePage,
    refreshAfterAction,
  }
}
