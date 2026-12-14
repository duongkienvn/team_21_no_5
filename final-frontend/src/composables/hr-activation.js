import { onScopeDispose, ref, watch } from 'vue'
import { API_BASE_URL, createApi } from '../services/api.js'

export const activationMessages = {
  success: 'Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.',
  invalid: 'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.',
  expired: 'Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.',
}
export const activationToken = (value) =>
  typeof value === 'string' && /^[a-f0-9]{64}$/.test(value) ? value : null

// Public client: reuse cookies/envelope without invoking global auth invalidation or changing identity.
export function useHrActivation(tokenSource, client = createApi(API_BASE_URL)) {
  const state = ref('loading')
  const error = ref('')
  let version = 0,
    controller,
    disposed = false

  async function activate() {
    if (disposed) return
    const current = ++version
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal,
      token = activationToken(tokenSource.value)
    state.value = token ? 'loading' : 'invalid'
    error.value = ''
    if (!token) return
    let submitted = false
    try {
      const bootstrap = await client.get('hr-activation', { signal })
      if (current !== version) return
      const csrf = activationToken(bootstrap.data?.csrf_token)
      if (!csrf) throw new Error('Invalid activation security response')
      submitted = true
      const result = await client.post(
        'hr-activation',
        { token },
        { signal, headers: { 'X-CSRF-Token': csrf } },
      )
      if (current !== version) return
      if (result.data?.activated !== true) throw new Error('Unconfirmed activation response')
      state.value = 'success'
    } catch (cause) {
      if (current !== version || cause.name === 'AbortError') return
      if (cause.status === 404 && cause.errors?.link === 'invalid') state.value = 'invalid'
      else if (cause.status === 410 && cause.errors?.link === 'expired') state.value = 'expired'
      else {
        state.value = 'error'
        error.value = submitted
          ? 'Chưa xác định được kết quả kích hoạt. Bạn có thể thử lại; nếu thao tác trước đã hoàn tất, liên kết sẽ không còn dùng được.'
          : 'Không thể kết nối để kích hoạt lúc này. Vui lòng thử lại.'
      }
    }
  }
  function retry() {
    if (state.value === 'error' && !disposed) return activate()
  }
  watch(tokenSource, activate, { immediate: true, flush: 'sync' })
  onScopeDispose(() => {
    disposed = true
    version++
    controller?.abort()
  })
  return { state, error, retry }
}
