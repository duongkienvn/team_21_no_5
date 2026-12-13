import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { api, ApiError, isSessionError } from '../services/api.js'

const emptyForm = () => ({ code: '', name: '', manager_id: '', description: '' })
const messages = {
  code: [
    'Hãy nhập mã phòng ban.',
    'Không nhập quá 10 ký tự.',
    'Mã chỉ gồm chữ in hoa và số.',
    'Mã phòng ban đã tồn tại.',
    'Mã phòng ban phải là văn bản.',
  ],
  name: ['Hãy nhập tên phòng ban.', 'Không nhập quá 100 ký tự.', 'Tên phòng ban phải là văn bản.'],
  description: ['Không nhập quá 500 ký tự.', 'Mô tả phải là văn bản.'],
  manager_id: ['Trưởng phòng không hợp lệ.'],
}

export function validateDepartment(form) {
  const errors = {}
  const department = {
    code: typeof form.code === 'string' ? form.code.trim() : null,
    name: typeof form.name === 'string' ? form.name.trim() : null,
    description:
      form.description == null
        ? null
        : typeof form.description === 'string'
          ? form.description.trim()
          : null,
    manager_id: form.manager_id === '' || form.manager_id == null ? null : Number(form.manager_id),
  }
  if (form.code != null && typeof form.code !== 'string') errors.code = messages.code[4]
  else if (!department.code) errors.code = messages.code[0]
  else if ([...department.code].length > 10) errors.code = messages.code[1]
  else if (!/^[A-Z0-9]+$/.test(department.code)) errors.code = messages.code[2]
  if (form.name != null && typeof form.name !== 'string') errors.name = messages.name[2]
  else if (!department.name) errors.name = messages.name[0]
  else if ([...department.name].length > 100) errors.name = messages.name[1]
  if (form.description != null && typeof form.description !== 'string')
    errors.description = messages.description[1]
  else if (department.description && [...department.description].length > 500)
    errors.description = messages.description[0]
  if (
    department.manager_id !== null &&
    (!['number', 'string'].includes(typeof form.manager_id) ||
      !/^[1-9][0-9]*$/.test(String(form.manager_id)) ||
      !Number.isSafeInteger(department.manager_id))
  )
    errors.manager_id = messages.manager_id[0]
  return { department, errors }
}

function publicError(error, fallback) {
  if (isSessionError(error)) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (error.errors?.auth === 'csrf') return 'Phiên bảo mật không hợp lệ. Vui lòng tải lại trang.'
  if (error.status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
  return fallback
}

export function useDepartmentCreate({ request = api, sessionKey, onCreated = () => {} } = {}) {
  const form = reactive(emptyForm())
  const errors = ref({})
  const saveError = ref('')
  const saving = ref(false)
  const uncertain = ref(false)
  const created = ref(null)
  const managers = ref([])
  const loadingManagers = ref(false)
  const managerError = ref('')
  const managerOptions = computed(() => [
    { value: '', label: 'Chưa chỉ định trưởng phòng' },
    ...managers.value.map(({ id, code, name }) => ({ value: id, label: `${code} – ${name}` })),
  ])
  let reading
  let epoch = 0
  let disposed = false
  const active = () => !disposed && (!sessionKey || !!sessionKey())

  async function refreshManagers() {
    if (!active()) return
    reading?.abort()
    const controller = new AbortController()
    reading = controller
    managers.value = []
    loadingManagers.value = true
    managerError.value = ''
    try {
      const { data } = await request.get('department-manager-options', {
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!Array.isArray(data?.items)) throw new Error('Invalid manager options')
      managers.value = data.items
    } catch (error) {
      if (!controller.signal.aborted)
        managerError.value = publicError(
          error,
          'Không thể tải danh sách trưởng phòng. Vui lòng tải lại danh sách.',
        )
    } finally {
      if (reading === controller) {
        reading = undefined
        loadingManagers.value = false
      }
    }
  }

  async function submit() {
    if (!active() || saving.value || uncertain.value || created.value) return false
    errors.value = {}
    saveError.value = ''
    const validated = validateDepartment(form)
    errors.value = validated.errors
    if (Object.keys(errors.value).length) return false
    const owner = epoch
    const current = () => active() && owner === epoch
    saving.value = true
    try {
      // A client abort cannot undo an INSERT. Let the POST finish; ignore it if its session left.
      const payload = await request.post('departments', validated.department)
      if (!current()) return false
      const data = payload?.data
      if (
        payload?.success !== true ||
        payload.code !== 201 ||
        !Number.isSafeInteger(data?.id) ||
        data.id < 1 ||
        data.code !== validated.department.code ||
        data.name !== validated.department.name
      ) {
        throw new ApiError('Unconfirmed create response', 502)
      }
      created.value = data
      errors.value = {}
      await onCreated(data)
      return true
    } catch (error) {
      if (!current()) return false
      if (created.value) return true // The write was confirmed even if navigation failed.
      if (error.status === 422) {
        for (const [field, message] of Object.entries(error.errors ?? {})) {
          if (Object.hasOwn(messages, field))
            errors.value[field] = messages[field].includes(message)
              ? message
              : 'Thông tin không hợp lệ.'
        }
      }
      uncertain.value =
        !error.status || error.status >= 500 || (error.status >= 200 && error.status < 300)
      saveError.value = uncertain.value
        ? 'Chưa thể xác nhận kết quả lưu. Hãy kiểm tra danh sách phòng ban trước khi lưu lại.'
        : publicError(error, 'Không thể lưu phòng ban. Vui lòng kiểm tra thông tin và thử lại.')
      return false
    } finally {
      if (current()) saving.value = false
    }
  }

  for (const field of Object.keys(emptyForm())) {
    watch(
      () => form[field],
      () => {
        delete errors.value[field]
        if (!uncertain.value) saveError.value = ''
      },
      { flush: 'sync' },
    )
  }
  function reset() {
    epoch++
    reading?.abort()
    reading = undefined
    managers.value = []
    loadingManagers.value = false
    managerError.value = ''
    saving.value = uncertain.value = false
    created.value = null
    errors.value = {}
    saveError.value = ''
    Object.assign(form, emptyForm())
  }
  if (sessionKey)
    watch(
      sessionKey,
      (key) => {
        reset()
        if (key) refreshManagers()
      },
      { flush: 'sync' },
    )
  onScopeDispose(() => {
    disposed = true
    reset()
  })

  return {
    form,
    errors,
    saveError,
    saving,
    uncertain,
    created,
    managers,
    managerOptions,
    loadingManagers,
    managerError,
    refreshManagers,
    submit,
  }
}
