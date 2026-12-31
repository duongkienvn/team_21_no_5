export class ApiError extends Error {
  constructor(message, status = 0, errors = {}, options = {}) {
    super(message, options)
    this.name = 'ApiError'
    this.status = status
    this.errors = errors
  }
}

export function isSessionError(error) {
  return (
    error.status === 401 ||
    (error.status === 403 && ['unauthenticated', 'invalid_session'].includes(error.errors?.auth))
  )
}

export function createApi(baseUrl, { getCsrfToken, getAuthVersion, onUnauthorized } = {}) {
  async function request(
    route,
    { method = 'GET', body, params = {}, headers, signal, csv = false } = {},
  ) {
    method = method.toUpperCase()
    const requestHeaders = new Headers(headers)
    requestHeaders.set('Accept', csv ? 'text/csv, application/json' : 'application/json')
    const isFormData = body instanceof FormData
    if (body !== undefined && !isFormData) requestHeaders.set('Content-Type', 'application/json')
    const token = !['GET', 'HEAD', 'OPTIONS'].includes(method) ? getCsrfToken?.() : null
    const context = { route, method, authVersion: getAuthVersion?.() }
    if (token) requestHeaders.set('X-CSRF-Token', token)
    const query = new URLSearchParams({ ...params, route })
    let response
    try {
      response = await fetch(`${baseUrl.replace(/\/$/, '')}/index.php?${query}`, {
        method,
        credentials: 'include',
        headers: requestHeaders,
        body: body === undefined || isFormData ? body : JSON.stringify(body),
        signal,
      })
    } catch (cause) {
      if (cause.name === 'AbortError') throw cause
      throw new ApiError(
        'Không thể kết nối máy chủ. Hãy kiểm tra kết nối và thử lại.',
        0,
        {},
        { cause },
      )
    }
    if (response.status === 401) onUnauthorized?.({ status: 401, errors: {} }, context)
    if (csv && response.ok) {
      if (
        response.status !== 200 ||
        !/^text\/csv(?:;|$)/i.test(response.headers.get('Content-Type') || '')
      ) {
        throw new ApiError('Máy chủ không trả về tệp CSV hợp lệ.', response.status)
      }
      const blob = await response.blob()
      const length = response.headers.get('Content-Length')
      const prefix = new Uint8Array(await blob.slice(0, 3).arrayBuffer())
      if (
        (length !== null && blob.size !== Number(length)) ||
        prefix[0] !== 239 ||
        prefix[1] !== 187 ||
        prefix[2] !== 191 ||
        !(await blob.slice(3, 64).text()).startsWith('Mã,"Họ và tên","Phòng ban",1,') ||
        (await blob.slice(-2).text()) !== '\r\n'
      ) {
        throw new ApiError('Tệp CSV không đầy đủ.', response.status)
      }
      return blob
    }
    if (response.status === 204 && response.ok) return null
    let payload
    try {
      payload = await response.json()
    } catch (cause) {
      throw new ApiError('Máy chủ trả về nội dung không hợp lệ.', response.status, {}, { cause })
    }
    if (
      !payload ||
      typeof payload.success !== 'boolean' ||
      typeof payload.message !== 'string' ||
      !Number.isInteger(payload.code) ||
      !payload.errors ||
      typeof payload.errors !== 'object' ||
      Array.isArray(payload.errors) ||
      !Object.hasOwn(payload, 'data')
    ) {
      throw new ApiError('Phản hồi không đúng định dạng API.', response.status)
    }
    if (!response.ok || !payload.success) {
      const error = new ApiError(payload.message, response.status, payload.errors)
      error.data = payload.data
      if (response.status !== 401 && isSessionError(error)) onUnauthorized?.(error, context)
      throw error
    }
    return payload
  }
  return {
    request,
    get: (route, options) => request(route, options),
    post: (route, body, options) => request(route, { ...options, method: 'POST', body }),
    put: (route, body, options) => request(route, { ...options, method: 'PUT', body }),
    delete: (route, options) => request(route, { ...options, method: 'DELETE' }),
  }
}

let authHooks = {}
export function configureApiAuth(hooks) {
  authHooks = hooks
}
export const API_BASE_URL = import.meta.env?.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
export const api = createApi(API_BASE_URL, {
  getCsrfToken: () => authHooks.getCsrfToken?.(),
  getAuthVersion: () => authHooks.getAuthVersion?.(),
  onUnauthorized: (error, context) => authHooks.onUnauthorized?.(error, context),
})
