import { onScopeDispose, ref, watch } from 'vue'
import { ApiError, isSessionError } from '../services/api.js'

export const companySettingsServiceKey = Symbol('company-settings-service')
export const companySettingsFields = [
  'name',
  'work_start',
  'work_end',
  'break_start',
  'break_end',
  'work_days',
  'late_grace_minutes',
  'annual_leave_days',
]

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/

export function prepareCompanySettings(draft) {
  const errors = {}
  const name = draft.name.trim()
  if (!name) errors.name = 'Hãy nhập tên công ty.'
  else if ([...name].length > 100) errors.name = 'Không nhập quá 100 ký tự.'

  const { work_start, work_end } = draft
  const break_start = draft.break_start || null
  const break_end = draft.break_end || null
  if (!work_start) errors.work_start = 'Hãy nhập giờ bắt đầu.'
  else if (!timePattern.test(work_start)) errors.work_start = 'Giờ không hợp lệ.'
  if (!work_end) errors.work_end = 'Hãy nhập giờ kết thúc.'
  else if (!timePattern.test(work_end)) errors.work_end = 'Giờ không hợp lệ.'
  else if (!errors.work_start && work_end <= work_start)
    errors.work_end = 'Giờ kết thúc phải sau giờ bắt đầu.'

  const validWorkHours = !errors.work_start && !errors.work_end
  if (break_end && !break_start) errors.break_start = 'Hãy nhập giờ bắt đầu nghỉ trưa.'
  else if (break_start && !timePattern.test(break_start)) errors.break_start = 'Giờ không hợp lệ.'
  else if (break_start && validWorkHours && (break_start < work_start || break_start >= work_end))
    errors.break_start = 'Giờ nghỉ trưa phải nằm trong giờ làm.'

  if (break_start && !break_end) errors.break_end = 'Hãy nhập giờ kết thúc nghỉ trưa.'
  else if (
    break_end &&
    (!timePattern.test(break_end) ||
      (!errors.break_start && break_end <= break_start) ||
      (validWorkHours && break_end > work_end))
  )
    errors.break_end = 'Giờ nghỉ trưa không hợp lệ.'

  const workDays = draft.work_days
  if (!Array.isArray(workDays) || !workDays.length)
    errors.work_days = 'Hãy chọn ít nhất 1 ngày làm việc.'
  else if (workDays.some((day) => !Number.isInteger(day) || day < 1 || day > 7))
    errors.work_days = 'Ngày làm việc không hợp lệ.'

  const grace = Number(draft.late_grace_minutes)
  if (draft.late_grace_minutes === '' || draft.late_grace_minutes == null)
    errors.late_grace_minutes = 'Hãy nhập số phút.'
  else if (!Number.isInteger(grace) || grace < 0 || grace > 60)
    errors.late_grace_minutes = 'Số phút phải từ 0 đến 60.'

  const leave = Number(draft.annual_leave_days)
  if (draft.annual_leave_days === '' || draft.annual_leave_days == null)
    errors.annual_leave_days = 'Hãy nhập số ngày phép.'
  else if (!Number.isInteger(leave * 2) || leave < 0 || leave > 30)
    errors.annual_leave_days = 'Số ngày phép từ 0 đến 30, bước 0,5.'

  if (Object.keys(errors).length) return { errors, payload: null }
  return {
    errors,
    payload: {
      name,
      work_start,
      work_end,
      break_start,
      break_end,
      work_days: [...new Set(workDays)].sort((a, b) => a - b),
      late_grace_minutes: grace,
      annual_leave_days: leave,
    },
  }
}

export function useCompanySettings({ service, sessionKey, onSaved = () => {} }) {
  const step = ref(1)
  const operation = ref('')
  const draft = ref(null)
  const review = ref(null)
  const errors = ref({})
  const notice = ref('')
  const alert = ref('')
  const blocked = ref(false)
  const loginReason = ref('')
  const uncertain = ref(false)
  let controller

  async function run(name, request, onSuccess) {
    const owner = sessionKey()
    if (!owner || operation.value || blocked.value) return false
    const current = new AbortController()
    const active = () => !current.signal.aborted && owner === sessionKey()
    controller = current
    operation.value = name
    alert.value = notice.value = ''
    errors.value = {}
    try {
      const data = await request(current.signal)
      if (active()) onSuccess(data)
    } catch (error) {
      if (!active()) return false
      const denied = error.status === 403
      const expired = isSessionError(error)
      blocked.value = denied || expired
      loginReason.value = expired
        ? 'expired'
        : denied && error.errors?.auth !== 'csrf'
          ? 'forbidden'
          : ''
      if (error.status === 422) {
        for (const key of companySettingsFields) {
          const message = error.errors?.[key]
          if (typeof message === 'string' && message) errors.value[key] = message
        }
        if (name === 'save' && Object.keys(errors.value).length) step.value = 1
      }
      uncertain.value ||=
        name === 'save' && (!error.status || error.status >= 500 || error.status < 300)
      alert.value =
        (name === 'save' && uncertain.value
          ? 'Chưa xác định được kết quả cập nhật. Hãy kiểm tra cấu hình đã lưu trước khi thử lại.'
          : error.message) || 'Không thể thực hiện yêu cầu. Vui lòng thử lại.'
    } finally {
      if (active()) operation.value = ''
    }
    return active()
  }

  function load() {
    if (draft.value) return false
    return run('load', service.load, (data) => {
      draft.value = {
        ...data,
        work_days: [...data.work_days],
        break_start: data.break_start ?? '',
        break_end: data.break_end ?? '',
      }
    })
  }

  function confirm() {
    if (step.value !== 1 || !draft.value || operation.value || blocked.value) return false
    const { errors: fieldErrors, payload } = prepareCompanySettings(draft.value)
    if (!payload) {
      errors.value = fieldErrors
      alert.value = ['work_end', 'break_start', 'break_end'].some((field) => fieldErrors[field])
        ? 'Khung giờ làm việc không hợp lệ.'
        : ''
      return true
    }
    return run(
      'validate',
      (signal) => service.validate(payload, signal),
      (data) => {
        review.value = Object.freeze({ ...data, work_days: Object.freeze([...data.work_days]) })
        step.value = 2
      },
    )
  }

  function edit() {
    if (step.value !== 2 || operation.value || blocked.value || uncertain.value) return false
    step.value = 1
    alert.value = notice.value = ''
    return true
  }

  function matchesReview(data) {
    if (data.code !== draft.value.code) return false
    const { payload } = prepareCompanySettings(data)
    const current = prepareCompanySettings(review.value).payload
    return payload && JSON.stringify(payload) === JSON.stringify(current)
  }

  function complete(data) {
    uncertain.value = false
    step.value = 3
    onSaved(data)
  }

  function save() {
    if (step.value !== 2 || uncertain.value) return false
    return run(
      'save',
      (signal) => service.save(review.value, signal),
      (data) => {
        if (!matchesReview(data)) throw new ApiError('Không thể xác nhận cấu hình đã lưu.', 502)
        complete(data)
      },
    )
  }

  function checkSaved() {
    if (step.value !== 2 || !uncertain.value) return false
    return run('check', service.load, (data) => {
      if (matchesReview(data)) complete(data)
      else if (data.code === draft.value.code) {
        uncertain.value = false
        notice.value =
          'Cấu hình đã lưu khác với thông tin đang xác nhận. Bạn có thể kiểm tra và cập nhật lại.'
      } else {
        throw new ApiError('Không thể xác nhận cấu hình của công ty hiện tại.', 502)
      }
    })
  }

  watch(
    sessionKey,
    (owner) => {
      controller?.abort()
      step.value = 1
      operation.value = ''
      draft.value = review.value = null
      errors.value = {}
      alert.value = notice.value = loginReason.value = ''
      blocked.value = uncertain.value = false
      if (owner) load()
    },
    { immediate: true },
  )
  onScopeDispose(() => controller?.abort())

  return {
    step,
    operation,
    draft,
    review,
    errors,
    notice,
    alert,
    blocked,
    loginReason,
    uncertain,
    load,
    confirm,
    edit,
    save,
    checkSaved,
  }
}
