import { onScopeDispose, reactive, ref, watch } from 'vue'
import { API_BASE_URL, createApi } from '../services/api.js'

export const invalidLinkMessage =
  'Liên kết không hợp lệ hoặc đã hết hạn. Vui lòng liên hệ HR để được cấp lại liên kết.'
export const passwordMessages = {
  password: [
    'Hãy nhập mật khẩu.',
    'Mật khẩu từ 8 đến 32 ký tự.',
    'Mật khẩu phải có cả chữ và số.',
    'Giá trị phải là chuỗi văn bản hợp lệ.',
  ],
  password_confirmation: [
    'Hãy nhập lại mật khẩu.',
    'Mật khẩu nhập lại không khớp.',
    'Giá trị phải là chuỗi văn bản hợp lệ.',
  ],
}

export function passwordToken(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null
}

export function validateEmployeePassword(form) {
  const errors = {}
  for (const field of ['password', 'password_confirmation']) {
    if (typeof form[field] !== 'string' || form[field].includes('\0'))
      errors[field] = passwordMessages[field].at(-1)
    else if (!form[field]) errors[field] = passwordMessages[field][0]
  }
  if (!errors.password) {
    const length = [...form.password].length
    if (length < 8 || length > 32) errors.password = passwordMessages.password[1]
    else if (!/\p{L}/u.test(form.password) || !/[0-9]/.test(form.password))
      errors.password = passwordMessages.password[2]
  }
  if (!errors.password_confirmation && form.password_confirmation !== form.password)
    errors.password_confirmation = passwordMessages.password_confirmation[1]
  return errors
}

const identityFields = [
  'company_name',
  'company_code',
  'employee_code',
  'employee_name',
  'employee_email',
]
function readIdentity(data) {
  if (!data || !identityFields.every((field) => typeof data[field] === 'string' && data[field]))
    throw new Error('Invalid account response')
  return Object.fromEntries(identityFields.map((field) => [field, data[field]]))
}

// A private client reuses the API envelope/cookies without mutating the global auth store.
export function useEmployeePassword(tokenSource, client = createApi(API_BASE_URL)) {
  const state = ref('loading')
  const identity = ref(null)
  const form = reactive({ password: '', password_confirmation: '' })
  const errors = ref({})
  const error = ref('')
  const saving = ref(false)
  const needsRecheck = ref(false)
  let version = 0
  let controller
  let csrf = ''

  function clearPassword() {
    form.password = form.password_confirmation = ''
  }
  async function load() {
    const current = ++version
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    csrf = ''
    identity.value = null
    errors.value = {}
    error.value = ''
    saving.value = needsRecheck.value = false
    clearPassword()
    const token = passwordToken(tokenSource.value)
    state.value = token ? 'loading' : 'invalid'
    if (!token) return
    try {
      const bootstrap = await client.get('employee-password', { signal })
      if (current !== version) return
      if (!passwordToken(bootstrap.data?.csrf_token)) throw new Error('Invalid security response')
      csrf = bootstrap.data.csrf_token
      const result = await client.post(
        'employee-password-info',
        { token },
        {
          signal,
          headers: { 'X-CSRF-Token': csrf },
        },
      )
      if (current !== version) return
      identity.value = readIdentity(result.data)
      state.value = 'valid'
    } catch (cause) {
      if (current !== version || cause.name === 'AbortError') return
      state.value = cause.status === 404 && cause.errors?.link === 'invalid' ? 'invalid' : 'error'
      error.value = 'Không thể kiểm tra liên kết lúc này. Vui lòng thử lại.'
    }
  }

  async function submit() {
    if (state.value !== 'valid' || saving.value || needsRecheck.value) return false
    errors.value = validateEmployeePassword(form)
    error.value = ''
    if (Object.keys(errors.value).length) return false
    const current = version
    saving.value = true
    try {
      const result = await client.post(
        'employee-password',
        {
          token: passwordToken(tokenSource.value),
          password: form.password,
          password_confirmation: form.password_confirmation,
        },
        { signal: controller.signal, headers: { 'X-CSRF-Token': csrf } },
      )
      if (current !== version) return false
      identity.value = readIdentity(result.data)
      state.value = 'success'
      clearPassword()
      return true
    } catch (cause) {
      if (current !== version || cause.name === 'AbortError') return false
      if (cause.status === 404 && cause.errors?.link === 'invalid') {
        identity.value = null
        state.value = 'invalid'
        clearPassword()
      } else if (cause.status === 422) {
        for (const field of Object.keys(passwordMessages)) {
          const message = cause.errors?.[field]
          if (passwordMessages[field].includes(message)) errors.value[field] = message
        }
        error.value = 'Vui lòng kiểm tra mật khẩu.'
      } else {
        // A lost POST acknowledgement may follow a committed update. Recheck; never retry the write.
        needsRecheck.value = true
        error.value =
          cause.status === 403 && cause.errors?.auth === 'csrf'
            ? 'Phiên bảo mật đã thay đổi. Hãy kiểm tra lại liên kết trước khi lưu.'
            : 'Chưa xác định được kết quả lưu. Hãy kiểm tra lại liên kết trước khi gửi lại.'
        clearPassword()
      }
      return false
    } finally {
      if (current === version) saving.value = false
    }
  }

  watch(tokenSource, load, { immediate: true, flush: 'sync' })
  onScopeDispose(() => {
    version++
    controller?.abort()
    csrf = ''
    clearPassword()
    identity.value = null
  })
  return { state, identity, form, errors, error, saving, needsRecheck, load, submit }
}
