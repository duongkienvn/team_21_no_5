import { prepareCompanySettings } from '../composables/company-settings.js'
import { ApiError } from '../services/api.js'

export function createCompanySettingsMock(scenario) {
  let company = {
    code: 'HRM-DEMO',
    name: 'Công ty TNHH An Bình',
    work_start: '08:30',
    work_end: '17:30',
    break_start: '12:00',
    break_end: '13:00',
    work_days: [1, 2, 3, 4, 5],
    late_grace_minutes: 10,
    annual_leave_days: 12,
  }
  let nextFailure = scenario

  function failOnce(mode) {
    if (nextFailure !== mode) return false
    nextFailure = null
    return true
  }

  async function pause(signal) {
    await new Promise((resolve) => setTimeout(resolve, scenario === 'slow' ? 1600 : 350))
    signal.throwIfAborted()
  }

  function check(payload) {
    const result = prepareCompanySettings(payload)
    if (!result.payload) throw new ApiError('Hãy kiểm tra lại thông tin.', 422, result.errors)
    return result.payload
  }

  return {
    async load(signal) {
      await pause(signal)
      if (failOnce('load-error')) throw new ApiError('Không thể tải cấu hình công ty.', 503)
      if (scenario === 'forbidden')
        throw new ApiError('Bạn không có quyền xem cấu hình công ty.', 403)
      return structuredClone(company)
    },
    async validate(payload, signal) {
      await pause(signal)
      if (failOnce('field-error'))
        throw new ApiError('Hãy kiểm tra lại thông tin.', 422, {
          name: 'Hãy kiểm tra lại tên công ty.',
        })
      if (failOnce('validate-error'))
        throw new ApiError('Không thể kiểm tra cấu hình. Hãy thử lại.', 503)
      return check(payload)
    },
    async save(payload, signal) {
      await pause(signal)
      if (failOnce('save-field-error')) {
        throw new ApiError('Hãy kiểm tra lại thông tin.', 422, {
          work_end: 'Hãy kiểm tra lại giờ kết thúc.',
        })
      }
      if (failOnce('save-error')) throw new ApiError('Không thể kết nối máy chủ.')
      company = { code: company.code, ...check(payload) }
      if (failOnce('save-committed')) throw new ApiError('Không thể kết nối máy chủ.')
      return structuredClone(company)
    },
  }
}
