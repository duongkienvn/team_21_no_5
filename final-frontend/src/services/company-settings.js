import { api, ApiError } from './api.js'
import { companySettingsFields } from '../composables/company-settings.js'

const settingsRoute = 'company-settings'
const validateRoute = 'company-settings-validate'
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const isTime = (value) => typeof value === 'string' && timePattern.test(value)
const editable = (data) =>
  Object.fromEntries(companySettingsFields.map((field) => [field, data[field]]))

function readSettings(response, includeCode) {
  const data = response?.data
  if (
    !data ||
    (includeCode && (typeof data.code !== 'string' || !data.code)) ||
    typeof data.name !== 'string' ||
    !isTime(data.work_start) ||
    !isTime(data.work_end) ||
    !(
      (data.break_start === null && data.break_end === null) ||
      (isTime(data.break_start) && isTime(data.break_end))
    ) ||
    !Array.isArray(data.work_days) ||
    !data.work_days.length ||
    data.work_days.some(
      (day, index) => !Number.isInteger(day) || day <= (data.work_days[index - 1] ?? 0) || day > 7,
    ) ||
    !Number.isInteger(data.late_grace_minutes) ||
    data.late_grace_minutes < 0 ||
    data.late_grace_minutes > 60 ||
    !Number.isFinite(data.annual_leave_days)
  ) {
    throw new ApiError('Phản hồi cấu hình công ty không hợp lệ.', 502)
  }
  return includeCode ? { code: data.code, ...editable(data) } : editable(data)
}

export function createCompanySettingsService(client = api) {
  return {
    async load(signal) {
      return readSettings(await client.get(settingsRoute, { signal }), true)
    },
    async validate(payload, signal) {
      return readSettings(await client.post(validateRoute, editable(payload), { signal }), false)
    },
    async save(payload, signal) {
      return readSettings(await client.post(settingsRoute, editable(payload), { signal }), true)
    },
  }
}

export const companySettingsService = createCompanySettingsService()
