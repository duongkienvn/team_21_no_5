import { onScopeDispose, ref, toValue, watch } from 'vue'
import { api } from '../services/api.js'

const emptyDraft = () => ({
  code: '',
  name: '',
  email: '',
  phone: '',
  birthday: '',
  gender: '',
  department_id: '',
  job_title: '',
  level: '',
  skills: [],
  contract_type: '',
  join_date: '',
  leave_days_per_year: '',
})

function multipart(values, avatar, snapshot) {
  const payload = new FormData()
  for (const key of Object.keys(emptyDraft())) {
    const value = values[key]
    if (Array.isArray(value)) value.forEach((skill) => payload.append('skills[]', skill))
    else if (value != null) payload.append(key, value)
  }
  if (avatar) payload.append('avatar', avatar)
  if (snapshot) {
    payload.append('snapshot', snapshot)
    payload.append('status', values.status)
    if (values.resign_date != null) payload.append('resign_date', values.resign_date)
  }
  return payload
}

export function useEmployeeRegistration({
  client = api,
  identity,
  employeeId,
  onMissing,
  urls = URL,
} = {}) {
  const draft = ref(emptyDraft())
  const avatar = ref(null)
  const preview = ref('')
  const options = ref(null)
  const step = ref(1)
  const busy = ref(false)
  const review = ref(null)
  const result = ref(null)
  const errors = ref({})
  const error = ref('')
  const uncertain = ref(false)
  const savedEmployee = ref(null)
  const passwordEmailVersion = ref('')
  const labels = ref(null)
  const stale = ref(false)
  let snapshot
  let active

  function selectAvatar(file) {
    if (preview.value) urls.revokeObjectURL(preview.value)
    avatar.value = file
    preview.value =
      file && file.size > 0 && file.size <= 2 * 1024 * 1024 && /\.(?:jpe?g|png)$/i.test(file.name)
        ? urls.createObjectURL(file)
        : ''
    const nextErrors = { ...errors.value }
    delete nextErrors.avatar
    errors.value = nextErrors
  }

  function reset() {
    active?.abort()
    active = undefined
    selectAvatar(null)
    options.value = null
    draft.value = emptyDraft()
    step.value = 1
    busy.value = false
    review.value = result.value = null
    error.value = ''
    errors.value = {}
    uncertain.value = false
    stale.value = false
    savedEmployee.value = labels.value = null
    passwordEmailVersion.value = ''
    snapshot = undefined
  }
  if (identity) watch(identity, reset, { flush: 'sync' })
  onScopeDispose(reset)

  async function request(operation, accept, saving = false) {
    if (busy.value) return false
    const controller = new AbortController()
    active = controller
    busy.value = true
    error.value = ''
    errors.value = {}
    try {
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(saving ? 30000 : 12000),
      ])
      const { data } = await operation({ signal })
      if (active !== controller) return false
      accept(data)
      return true
    } catch (cause) {
      if (active !== controller) return false
      errors.value = cause.errors || {}
      const reason = errors.value.reason
      if (toValue(employeeId) && (cause.status === 404 || errors.value.id)) {
        onMissing?.()
        return false
      }
      if (reason === 'stale_edit') {
        stale.value = true
      }
      if (
        saving &&
        ![400, 403, 409, 413, 415, 422].includes(cause.status) &&
        !['registration_unavailable', 'edit_unavailable'].includes(reason) &&
        !errors.value.avatar
      ) {
        uncertain.value = true
        error.value = toValue(employeeId)
          ? 'Chưa xác định được kết quả cập nhật. Hãy kiểm tra lại hồ sơ nhân viên.'
          : 'Chưa xác định được kết quả đăng ký. Hãy kiểm tra email đăng nhập này trong danh sách nhân viên trước khi thử lại.'
      } else {
        error.value =
          cause.name === 'TimeoutError'
            ? 'Máy chủ phản hồi quá chậm. Vui lòng thử lại.'
            : cause.message || 'Không thể xử lý yêu cầu. Vui lòng thử lại.'
        if (saving && (cause.status === 422 || errors.value.avatar || cause.status === 409)) {
          review.value = null
          step.value = 1
        }
      }
      return false
    } finally {
      if (active === controller) {
        active = undefined
        busy.value = false
      }
    }
  }

  function load() {
    const id = toValue(employeeId)
    if (id) {
      return request(
        (settings) => client.get('employee-edit', { ...settings, params: { id } }),
        (data) => {
          if (!snapshot) {
            const { employee } = data
            draft.value = Object.fromEntries(
              [...Object.keys(emptyDraft()), 'status', 'resign_date'].map((key) => [
                key,
                employee[key] ?? '',
              ]),
            )
            snapshot = data.snapshot
          } else if (data.snapshot !== snapshot) {
            stale.value = true
            error.value = 'Thông tin nhân viên đã thay đổi. Hãy kiểm tra hồ sơ mới nhất.'
          }
          savedEmployee.value = data.employee
          passwordEmailVersion.value = data.password_email_version
          options.value = data.options
        },
      )
    }
    return request(
      (settings) => client.get('employee-registration-options', settings),
      (data) => {
        if (draft.value.leave_days_per_year === '') {
          draft.value.leave_days_per_year = data.defaults.leave_days_per_year
        }
        options.value = data
      },
    )
  }

  function confirm() {
    if (!options.value || step.value !== 1 || stale.value) return false
    const id = toValue(employeeId)
    return request(
      (settings) =>
        client.post(
          id ? 'employee-edit-validate' : 'employee-registration-validate',
          multipart(draft.value, avatar.value, snapshot),
          id ? { ...settings, params: { id } } : settings,
        ),
      (data) => {
        const values = id ? data?.values : data
        if (!values || typeof values.email !== 'string')
          throw new Error('Phản hồi xác nhận không hợp lệ.')
        labels.value = id ? data.labels : null
        review.value = values
        step.value = 2
      },
    )
  }

  function edit() {
    if (busy.value || uncertain.value || step.value !== 2) return
    review.value = null
    error.value = ''
    step.value = 1
  }

  function register() {
    if (uncertain.value || stale.value || step.value !== 2 || !review.value) return false
    const id = toValue(employeeId)
    if (id) {
      return request(
        (settings) =>
          client.post('employee-edit', multipart(review.value, avatar.value, snapshot), {
            ...settings,
            params: { id },
          }),
        (data) => {
          if (data?.employee?.id !== Number(id)) throw new Error('Phản hồi cập nhật không hợp lệ.')
          result.value = data.employee
          savedEmployee.value = data.employee
          draft.value = emptyDraft()
          selectAvatar(null)
          review.value = null
          step.value = 3
        },
        true,
      )
    }
    return request(
      (settings) => client.post('employees', multipart(review.value, avatar.value), settings),
      (data) => {
        if (
          !Number.isInteger(data?.id) ||
          typeof data.code !== 'string' ||
          typeof data.email !== 'string' ||
          !['sent', 'failed'].includes(data.email_delivery)
        ) {
          throw new Error('Phản hồi đăng ký không hợp lệ.')
        }
        result.value = data
        draft.value = emptyDraft()
        selectAvatar(null)
        review.value = null
        step.value = 3
      },
      true,
    )
  }

  return {
    draft,
    avatar,
    preview,
    options,
    step,
    busy,
    review,
    result,
    errors,
    error,
    uncertain,
    stale,
    labels,
    savedEmployee,
    passwordEmailVersion,
    selectAvatar,
    load,
    confirm,
    edit,
    register,
  }
}
