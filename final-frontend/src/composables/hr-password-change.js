import { api } from '../services/api.js'
import { usePasswordChange } from './password-change.js'

export { validatePasswordChange as validateHrPasswordChange } from './password-change.js'

export const hrPasswordChangeServiceKey = Symbol('hr-password-change')
export const hrPasswordChangeService = {
  change: async (values) => (await api.post('hr-password-change', values)).data,
}

export function useHrPasswordChange({ service = hrPasswordChangeService, sessionKey, onSession }) {
  return usePasswordChange({ service, sessionKey, onSession, role: 'hr' })
}
