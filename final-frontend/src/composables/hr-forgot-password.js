import { onScopeDispose, ref } from 'vue'
import { API_BASE_URL, createApi } from '../services/api.js'

export const hrForgotSuccess =
  'Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.'

export function normalizeHrEmail(value) {
  return typeof value === 'string' ? value.replace(/^[ \t\n\r\v]+|[ \t\n\r\v]+$/g, '') : null
}

export function validateHrEmail(value) {
  const email = normalizeHrEmail(value)
  if (email === '') return 'Hãy nhập email.'
  if (email === null || [...email].length > 100 || !/^[^\s@\0]+@[^\s@\0]+\.[^\s@\0]+$/.test(email))
    return 'Email không đúng định dạng.'
  return ''
}

export function useHrForgotPassword(client = createApi(API_BASE_URL)) {
  const email = ref('')
  const state = ref('initial')
  const preparing = ref(true)
  const ready = ref(false)
  const busy = ref(false)
  const fieldError = ref('')
  const error = ref('')
  const retryAfter = ref(0)
  let version = 0
  let csrf = ''
  let controller

  async function prepare() {
    const current = ++version
    controller?.abort()
    controller = new AbortController()
    csrf = ''
    ready.value = false
    preparing.value = true
    state.value = 'initial'
    error.value = fieldError.value = ''
    try {
      const response = await client.get('hr-forgot-password', { signal: controller.signal })
      if (current !== version) return
      if (!/^[a-f0-9]{64}$/.test(response.data?.csrf_token ?? ''))
        throw new Error('Invalid security response')
      csrf = response.data.csrf_token
      ready.value = true
    } catch (cause) {
      if (current !== version || cause.name === 'AbortError') return
      state.value = 'error'
      error.value = 'Không thể chuẩn bị biểu mẫu. Vui lòng thử lại.'
    } finally {
      if (current === version) preparing.value = false
    }
  }

  async function submit() {
    if (busy.value || preparing.value || !csrf || state.value === 'success') return false
    fieldError.value = validateHrEmail(email.value)
    error.value = ''
    retryAfter.value = 0
    if (fieldError.value) {
      state.value = 'initial'
      return false
    }
    const current = version
    busy.value = true
    try {
      const response = await client.post(
        'hr-forgot-password',
        { email: normalizeHrEmail(email.value) },
        {
          signal: controller.signal,
          headers: { 'X-CSRF-Token': csrf },
        },
      )
      if (current !== version) return false
      if (response.data !== null || response.message !== hrForgotSuccess)
        throw new Error('Invalid success response')
      state.value = 'success'
      email.value = ''
      return true
    } catch (cause) {
      if (current !== version || cause.name === 'AbortError') return false
      if (
        cause.status === 422 &&
        ['Hãy nhập email.', 'Email không đúng định dạng.'].includes(cause.errors?.email)
      ) {
        fieldError.value = cause.errors.email
        state.value = 'initial'
      } else if (cause.status === 429) {
        state.value = 'limited'
        error.value = 'Vui lòng thử lại sau.'
        const seconds = cause.errors?.retry_after
        retryAfter.value = Number.isInteger(seconds) && seconds >= 1 && seconds <= 600 ? seconds : 0
      } else {
        state.value = 'error'
        error.value =
          cause.status === 0
            ? 'Chưa xác định được kết quả gửi. Bạn có thể thử lại; mỗi lần gửi được tính vào giới hạn.'
            : 'Không thể gửi yêu cầu lúc này. Vui lòng thử lại.'
        if (cause.status === 403 && cause.errors?.auth === 'csrf') {
          csrf = ''
          ready.value = false
        }
      }
      return false
    } finally {
      if (current === version) busy.value = false
    }
  }

  function retry() {
    if (busy.value || preparing.value) return
    return csrf ? submit() : prepare()
  }
  void prepare()
  onScopeDispose(() => {
    version++
    controller?.abort()
    csrf = ''
    email.value = ''
  })
  return { email, state, preparing, ready, busy, fieldError, error, retryAfter, submit, retry }
}
