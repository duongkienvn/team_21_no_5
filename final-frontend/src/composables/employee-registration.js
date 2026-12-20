import { onScopeDispose, ref, watch } from 'vue'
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

function multipart(values, avatar) {
  const payload = new FormData()
  for (const key of Object.keys(emptyDraft())) {
    const value = values[key]
    if (Array.isArray(value)) value.forEach((skill) => payload.append('skills[]', skill))
    else if (value != null) payload.append(key, value)
  }
  if (avatar) payload.append('avatar', avatar)
  return payload
}

export function useEmployeeRegistration({ client = api, identity, urls = URL } = {}) {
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
      if (
        saving &&
        ![400, 403, 409, 413, 415, 422].includes(cause.status) &&
        reason !== 'registration_unavailable' &&
        !errors.value.avatar
      ) {
        uncertain.value = true
        error.value =
          'Chưa xác định được kết quả đăng ký. Hãy kiểm tra email đăng nhập này trong danh sách nhân viên trước khi thử lại.'
      } else {
        error.value =
          cause.name === 'TimeoutError'
            ? 'Máy chủ phản hồi quá chậm. Vui lòng thử lại.'
            : cause.message || 'Không thể xử lý yêu cầu. Vui lòng thử lại.'
        if (
          saving &&
          (cause.status === 422 || errors.value.avatar || reason === 'registration_conflict')
        ) {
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
    if (!options.value || step.value !== 1) return false
    return request(
      (settings) =>
        client.post(
          'employee-registration-validate',
          multipart(draft.value, avatar.value),
          settings,
        ),
      (data) => {
        if (!data || typeof data.email !== 'string')
          throw new Error('Phản hồi xác nhận không hợp lệ.')
        review.value = data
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
    if (uncertain.value || step.value !== 2 || !review.value) return false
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
    selectAvatar,
    load,
    confirm,
    edit,
    register,
  }
}
