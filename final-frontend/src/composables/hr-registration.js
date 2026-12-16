import { onScopeDispose, ref } from 'vue'
import { createHrRegistrationService } from '../services/hr-registration.js'

const emptyDraft = () => ({
  company_name: '',
  company_code: '',
  email: '',
  password: '',
  password_confirmation: '',
  name: '',
})
const asciiTrim = (value) => value.replace(/^[ \t\n\r\v]+|[ \t\n\r\v]+$/g, '')
function normalized(values) {
  return Object.fromEntries(
    Object.keys(emptyDraft()).map((field) => [
      field,
      typeof values[field] !== 'string'
        ? ''
        : field.startsWith('password')
          ? values[field]
          : ['company_code', 'email'].includes(field)
            ? asciiTrim(values[field])
            : values[field].trim(),
    ]),
  )
}

export function validateRegistration(input) {
  const values = normalized(input),
    errors = {}
  const required = {
    company_name: 'Hãy nhập tên công ty.',
    company_code: 'Hãy nhập mã công ty.',
    email: 'Hãy nhập email.',
    password: 'Hãy nhập mật khẩu.',
    password_confirmation: 'Hãy nhập lại mật khẩu.',
    name: 'Hãy nhập tên hiển thị.',
  }
  for (const [field, message] of Object.entries(required)) {
    if (
      input[field] !== undefined &&
      (typeof input[field] !== 'string' || input[field].includes('\0'))
    )
      errors[field] = 'Giá trị phải là chuỗi văn bản hợp lệ.'
    else if (!values[field]) errors[field] = message
  }
  for (const [field, max] of [
    ['company_name', 100],
    ['name', 50],
    ['email', 100],
  ]) {
    if (!errors[field] && [...values[field]].length > max)
      errors[field] = `Không nhập quá ${max} ký tự.`
  }
  if (!errors.company_code) {
    if (values.company_code.length < 3 || values.company_code.length > 20)
      errors.company_code = 'Mã công ty từ 3 đến 20 ký tự.'
    else if (!/^[a-z0-9-]+$/.test(values.company_code))
      errors.company_code = 'Mã công ty chỉ gồm chữ thường, số và dấu gạch ngang.'
  }
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))
    errors.email = 'Email không đúng định dạng.'
  if (!errors.password) {
    const length = [...values.password].length
    if (length < 8 || length > 32) errors.password = 'Mật khẩu từ 8 đến 32 ký tự.'
    else if (!/\p{L}/u.test(values.password) || !/[0-9]/.test(values.password))
      errors.password = 'Mật khẩu phải có cả chữ và số.'
  }
  if (!errors.password_confirmation && values.password !== values.password_confirmation)
    errors.password_confirmation = 'Mật khẩu nhập lại không khớp.'
  return errors
}

export function useHrRegistration(service = createHrRegistrationService(), urls = URL) {
  const draft = ref(emptyDraft()),
    avatar = ref(null),
    preview = ref(''),
    review = ref(null)
  const step = ref(1),
    busy = ref(false),
    errors = ref({}),
    error = ref(''),
    uncertain = ref(false)
  const completedEmail = ref(''),
    cleanupPending = ref(false),
    redirect = ref('')
  let confirmed,
    controller,
    version = 0,
    disposed = false,
    avatarProblem = ''
  function revokePreview() {
    if (preview.value) urls.revokeObjectURL(preview.value)
    preview.value = ''
  }
  function clearPasswords() {
    draft.value.password = draft.value.password_confirmation = ''
    if (confirmed) confirmed.password = confirmed.password_confirmation = ''
  }
  function clearSensitive() {
    clearPasswords()
    confirmed = undefined
    avatar.value = null
    revokePreview()
  }
  function selectAvatar(file) {
    if (busy.value || disposed) return
    revokePreview()
    avatar.value = null
    avatarProblem = ''
    if (file) {
      if (file.size > 2 * 1024 * 1024) avatarProblem = 'Avatar không vượt quá 2MB.'
      else if (
        !file.size ||
        !/\.(?:jpe?g|png|gif)$/i.test(file.name) ||
        /[\\/:]/.test(file.name) ||
        [...file.name].some((character) => character.charCodeAt(0) < 32)
      )
        avatarProblem = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.'
      else {
        avatar.value = file
        preview.value = urls.createObjectURL(file)
      }
    }
    const next = { ...errors.value }
    delete next.avatar
    if (avatarProblem) next.avatar = avatarProblem
    errors.value = next
  }
  function showFailure(cause, writing) {
    if (cause.status === 403 && cause.errors?.auth === 'authenticated') {
      clearSensitive()
      if (/^\/(admin|hr|employee)\/home$/.test(cause.errors.redirect || ''))
        redirect.value = cause.errors.redirect
      error.value = cause.message
      return
    }
    if (
      cause.status === 403 &&
      ['csrf', 'invalid_session', 'unauthenticated'].includes(cause.errors?.auth)
    ) {
      clearPasswords()
      confirmed = undefined
      review.value = null
      step.value = 1
      error.value = 'Phiên bảo mật đã thay đổi. Vui lòng nhập lại mật khẩu và xác nhận thông tin.'
      return
    }
    if (cause.status === 422) {
      errors.value = cause.errors || {}
      step.value = 1
      confirmed = undefined
      review.value = null
      error.value = cause.message
      return
    }
    const definitelyRejected =
      cause.errors?.reason === 'registration_unavailable' ||
      (cause.errors?.reason === 'registration_mail_failed' &&
        cause.errors.mail_outcome === 'not_submitted')
    if (writing && cause.registrationSubmitted !== false && !definitelyRejected) {
      uncertain.value = true
      clearPasswords()
      error.value =
        'Chưa xác định được kết quả đăng ký. Hãy kiểm tra email và liên hệ quản trị viên trước khi đăng ký lại.'
      if (cause.errors?.reason === 'registration_mail_failed' && cause.message)
        error.value = `${cause.message} ${error.value}`
    } else error.value = cause.message || 'Không thể xử lý lúc này. Vui lòng thử lại.'
  }
  async function confirm() {
    if (disposed || busy.value || step.value !== 1 || uncertain.value) return false
    errors.value = validateRegistration(draft.value)
    if (avatarProblem) errors.value.avatar = avatarProblem
    error.value = ''
    if (Object.keys(errors.value).length) return false
    const current = ++version,
      submitted = normalized(draft.value),
      selected = avatar.value
    controller?.abort()
    controller = new AbortController()
    busy.value = true
    try {
      const data = await service.validate(submitted, selected, { signal: controller.signal })
      if (disposed || current !== version) return false
      confirmed = submitted
      review.value = Object.freeze({ ...data })
      step.value = 2
      return true
    } catch (cause) {
      if (!disposed && current === version && cause.name !== 'AbortError') showFailure(cause, false)
      return false
    } finally {
      if (!disposed && current === version) busy.value = false
    }
  }
  function edit() {
    if (disposed || busy.value || uncertain.value || step.value !== 2) return
    confirmed = undefined
    review.value = null
    step.value = 1
    error.value = ''
  }
  async function register() {
    if (disposed || busy.value || uncertain.value || step.value !== 2 || !confirmed) return false
    const current = ++version
    controller?.abort()
    controller = new AbortController()
    busy.value = true
    error.value = ''
    try {
      const data = await service.register(confirmed, avatar.value, { signal: controller.signal })
      if (disposed || current !== version) return false
      if (data?.registered !== true || typeof data.email !== 'string')
        throw new Error('Registration not confirmed')
      completedEmail.value = data.email
      cleanupPending.value = data.avatar_cleanup === 'pending'
      clearSensitive()
      review.value = null
      draft.value = emptyDraft()
      step.value = 3
      return true
    } catch (cause) {
      if (!disposed && current === version && cause.name !== 'AbortError') showFailure(cause, true)
      return false
    } finally {
      if (!disposed && current === version) busy.value = false
    }
  }
  onScopeDispose(() => {
    disposed = true
    version++
    controller?.abort()
    clearSensitive()
    draft.value = emptyDraft()
  })
  return {
    draft,
    avatar,
    preview,
    review,
    step,
    busy,
    errors,
    error,
    uncertain,
    completedEmail,
    cleanupPending,
    redirect,
    selectAvatar,
    confirm,
    edit,
    register,
  }
}
