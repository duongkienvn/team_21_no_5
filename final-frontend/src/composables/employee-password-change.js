import { usePasswordChange } from './password-change.js'
import { api } from '../services/api.js'

export const employeePasswordChangeServiceKey = Symbol('employee-password-change')
export const employeePasswordChangeService = {
  async change(values) {
    const response = await api.post('employee-password-change', values)
    if (response?.code !== 200) throw new Error('Invalid password change response')
    return response.data
  },
}

export function useEmployeePasswordChange({
  service = employeePasswordChangeService,
  sessionKey,
  getSession,
  onSession,
}) {
  return usePasswordChange({
    service,
    sessionKey,
    role: 'employee',
    onSession(data) {
      const { identity, company, csrfToken } = getSession()
      if (
        data.authenticated !== true ||
        data.role !== 'employee' ||
        data.identity.id !== identity.id ||
        data.identity.company_id !== identity.company_id ||
        data.identity.logged_in_at !== identity.logged_in_at ||
        data.logged_in_at !== identity.logged_in_at ||
        data.company?.id !== identity.company_id ||
        data.company.code !== company?.code ||
        typeof data.company.name !== 'string' ||
        typeof data.identity.name !== 'string' ||
        typeof data.identity.code !== 'string' ||
        data.display_name !== data.identity.name ||
        data.employee_code !== data.identity.code ||
        (data.avatar !== null && typeof data.avatar !== 'string') ||
        !/^[a-f0-9]{64}$/.test(data.csrf_token) ||
        data.csrf_token !== csrfToken
      ) {
        throw new Error('Invalid password change session response')
      }
      onSession(data)
    },
  })
}
