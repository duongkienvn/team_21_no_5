import { API_BASE_URL, ApiError, createApi } from './api.js'

const fields = [
  'company_name',
  'company_code',
  'email',
  'password',
  'password_confirmation',
  'name',
]
const cleanupStates = ['none', 'missing', 'removed', 'retained', 'pending']

// Private public-session client: registration never invalidates or replaces the shared auth store.
export function createHrRegistrationService(client = createApi(API_BASE_URL)) {
  async function send(route, input, avatar, signal) {
    let submitted = false
    try {
      const bootstrap = await client.get('hr-register', { signal })
      const csrf = bootstrap.data?.csrf_token
      if (typeof csrf !== 'string' || !/^[a-f0-9]{64}$/.test(csrf))
        throw new ApiError('Invalid registration security response')
      const body = new FormData()
      for (const field of fields) body.append(field, input[field] ?? '')
      if (avatar) body.append('avatar', avatar, avatar.name)
      submitted = true
      const response = await client.post(route, body, { signal, headers: { 'X-CSRF-Token': csrf } })
      return response.data
    } catch (error) {
      error.registrationSubmitted = submitted
      throw error
    }
  }
  return {
    async validate(input, avatar, { signal } = {}) {
      const data = await send('hr-register-validate', input, avatar, signal)
      if (
        !data ||
        ['company_name', 'company_code', 'email', 'name'].some(
          (field) => typeof data[field] !== 'string',
        ) ||
        ![null, 'jpg', 'png', 'gif'].includes(data.avatar)
      )
        throw new ApiError('Unconfirmed registration validation response')
      return Object.fromEntries(
        ['company_name', 'company_code', 'email', 'name', 'avatar'].map((field) => [
          field,
          data[field],
        ]),
      )
    },
    async register(input, avatar, { signal } = {}) {
      const data = await send('hr-register', input, avatar, signal)
      if (
        data?.registered !== true ||
        typeof data.email !== 'string' ||
        !cleanupStates.includes(data.avatar_cleanup)
      ) {
        const error = new ApiError('Unconfirmed registration response')
        error.registrationSubmitted = true
        throw error
      }
      return data
    },
  }
}
