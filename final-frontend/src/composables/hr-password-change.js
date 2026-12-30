import { onScopeDispose, reactive, ref, watch } from 'vue'
import { api } from '../services/api.js'

export const hrPasswordChangeServiceKey = Symbol('hr-password-change')
export const hrPasswordChangeService = {
  change: async (values) => (await api.post('hr-password-change', values)).data,
}
const required = {
  current_password: 'Hãy nhập mật khẩu hiện tại.',
  new_password: 'Hãy nhập mật khẩu mới.',
  confirm_password: 'Hãy nhập lại mật khẩu mới.',
}

export function validateHrPasswordChange(values) {
  const errors = {}
  for (const [field, message] of Object.entries(required)) {
    const value = values[field]
    if (
      typeof value !== 'string' ||
      value.length > 4096 ||
      value.includes('\0') ||
      /\p{Cs}/u.test(value)
    )
      errors[field] = 'Giá trị phải là chuỗi văn bản hợp lệ.'
    else if (!value) errors[field] = message
  }
  if (!errors.new_password) {
    const length = [...values.new_password].length
    if (length < 8 || length > 32) errors.new_password = 'Mật khẩu từ 8 đến 32 ký tự.'
    else if (!/\p{L}/u.test(values.new_password) || !/[0-9]/.test(values.new_password))
      errors.new_password = 'Mật khẩu phải có cả chữ và số.'
    else if (values.new_password === values.current_password)
      errors.new_password = 'Mật khẩu mới phải khác mật khẩu hiện tại.'
  }
  if (!errors.confirm_password && values.confirm_password !== values.new_password)
    errors.confirm_password = 'Mật khẩu nhập lại không khớp.'
  return errors
}

export function useHrPasswordChange({ service = hrPasswordChangeService, sessionKey, onSession }) {
  const form = reactive({ current_password: '', new_password: '', confirm_password: '' })
  const errors = ref({}),
    alert = ref(''),
    success = ref(''),
    saving = ref(false),
    blocked = ref(false)
  let version = 0
  function clear() {
    for (const field of Object.keys(required)) form[field] = ''
  }
  function reset() {
    version++
    clear()
    errors.value = {}
    alert.value = success.value = ''
    saving.value = blocked.value = false
  }
  async function submit() {
    if (!sessionKey() || saving.value || blocked.value) return
    errors.value = validateHrPasswordChange(form)
    alert.value = success.value = ''
    if (Object.keys(errors.value).length) return
    const owner = sessionKey(),
      request = version
    const payload = Object.fromEntries(Object.keys(required).map((field) => [field, form[field]]))
    saving.value = true
    try {
      const data = await service.change(payload)
      if (request !== version || sessionKey() !== owner) return
      if (!data?.authenticated || data.identity?.role !== 'hr')
        throw new Error('Invalid session response')
      onSession(data)
      clear()
      success.value = 'Đã đổi mật khẩu.'
    } catch (error) {
      if (request !== version || sessionKey() !== owner) return
      if (error.status === 422) {
        errors.value = Object.fromEntries(
          Object.keys(required)
            .filter((field) => typeof error.errors?.[field] === 'string')
            .map((field) => [field, error.errors[field]]),
        )
        alert.value = 'Vui lòng kiểm tra mật khẩu.'
      } else if (
        error.status === 429 ||
        (error.status === 503 && error.errors?.reason === 'password_change_unavailable')
      ) {
        alert.value = error.message
      } else {
        // Includes unreadable/malformed 2xx acknowledgements. A session GET cannot prove which password won.
        blocked.value = true
        clear()
        alert.value =
          'Chưa xác định được kết quả đổi mật khẩu. Không gửi lại; hãy đăng nhập lại để kiểm tra.'
      }
    } finally {
      for (const field of Object.keys(payload)) payload[field] = ''
      if (request === version) saving.value = false
    }
  }
  watch(sessionKey, reset, { immediate: true, flush: 'sync' })
  onScopeDispose(reset)
  return { form, errors, alert, success, saving, blocked, submit }
}
