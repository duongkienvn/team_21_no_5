import { computed, onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'

const operations = {
  lock: {
    label: 'Khóa',
    title: 'Khóa tài khoản',
    message: (email) => `Bạn có chắc chắn muốn khóa tài khoản ${email}?`,
    description: 'HR và nhân viên của công ty sẽ mất quyền truy cập khi tài khoản bị khóa.',
  },
  unlock: {
    label: 'Mở khóa',
    title: 'Mở khóa tài khoản',
    message: (email) => `Mở khóa tài khoản ${email}?`,
    description: 'HR và nhân viên đủ điều kiện có thể đăng nhập lại bằng thông tin hiện có.',
  },
  delete: {
    label: 'Xóa',
    title: 'Xóa tài khoản',
    message: (email) => `Bạn có chắc chắn muốn xóa tài khoản ${email}?`,
    description:
      'Thao tác này xóa tài khoản, phòng ban và công ty. Chỉ được xóa khi không có bất kỳ nhân viên nào, kể cả người đã nghỉ.',
  },
}
export function companyAccountActions(row) {
  return [...(row.status === 1 ? ['lock'] : row.status === 2 ? ['unlock'] : []), 'delete']
}
export function useCompanyAccountActions({ sessionKey, refresh, client = api }) {
  const target = ref(null)
  const busy = ref(false)
  const error = ref('')
  const notice = ref('')
  const warning = ref(false)
  let controller,
    generation = 0,
    disposed = false
  const confirmation = computed(() =>
    target.value
      ? {
          ...operations[target.value.action],
          message: operations[target.value.action].message(target.value.email),
          danger: target.value.action !== 'unlock',
        }
      : null,
  )
  function clear() {
    generation++
    controller?.abort()
    controller = undefined
    target.value = null
    busy.value = false
    error.value = notice.value = ''
    warning.value = false
  }
  function open(action, row) {
    if (
      disposed ||
      busy.value ||
      !sessionKey() ||
      !companyAccountActions(row).includes(action) ||
      !Number.isInteger(row.id) ||
      row.id < 1
    )
      return
    target.value = { action, id: row.id, email: row.email }
    error.value = ''
    notice.value = ''
  }
  function cancel() {
    if (busy.value) return false
    target.value = null
    error.value = ''
    return true
  }
  async function confirm() {
    if (busy.value || !target.value || error.value || !sessionKey() || disposed) return false
    const snapshot = { ...target.value },
      current = generation
    controller = new AbortController()
    busy.value = true
    notice.value = ''
    try {
      const route =
        snapshot.action === 'delete'
          ? 'admin-company-account'
          : `admin-company-account-${snapshot.action}`
      const response =
        snapshot.action === 'delete'
          ? await client.delete(route, { body: { id: snapshot.id }, signal: controller.signal })
          : await client.post(route, { id: snapshot.id }, { signal: controller.signal })
      if (current !== generation) return false
      const data = response.data
      if (
        data?.id !== snapshot.id ||
        (snapshot.action === 'delete'
          ? data.deleted !== true ||
            !['none', 'missing', 'removed', 'retained', 'pending'].includes(data.avatar_cleanup)
          : data.status !== (snapshot.action === 'lock' ? 2 : 1))
      )
        throw new Error('Unconfirmed operation response')
      warning.value = data.avatar_cleanup === 'pending'
      notice.value = warning.value
        ? 'Đã xóa tài khoản công ty. Ảnh đại diện chưa được dọn; quản trị viên cần kiểm tra lưu trữ.'
        : {
            lock: 'Đã khóa tài khoản công ty.',
            unlock: 'Đã mở khóa tài khoản công ty.',
            delete: 'Đã xóa tài khoản công ty.',
          }[snapshot.action]
      target.value = null
      // The write is confirmed. A failed list reload must not turn it into a failed/uncertain write.
      try {
        await refresh()
      } catch {
        if (current === generation) {
          warning.value = true
          notice.value += ' Hãy tải lại danh sách để xem trạng thái mới.'
        }
      }
      return current === generation
    } catch (cause) {
      if (current !== generation) return false
      if (cause.status === 409 && cause.errors?.reason === 'has_employees') {
        error.value = 'Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.'
      } else if (cause.status === 409) {
        error.value =
          'Dữ liệu tài khoản đã thay đổi hoặc đang được xử lý. Hãy tải lại danh sách trước khi thao tác lại.'
      } else if (cause.status === 404) {
        error.value = 'Tài khoản không tồn tại hoặc đã bị xóa. Hãy tải lại danh sách.'
      } else if (cause.status === 403) {
        error.value =
          cause.errors?.auth === 'csrf'
            ? 'Phiên bảo mật đã thay đổi. Hãy tải lại danh sách trước khi xác nhận lại.'
            : 'Bạn không có quyền thực hiện thao tác này. Hãy kiểm tra phiên đăng nhập.'
      } else {
        error.value =
          'Chưa xác định được kết quả thao tác. Hãy tải lại danh sách để kiểm tra trước khi thao tác lại.'
      }
      return false
    } finally {
      if (current === generation) {
        busy.value = false
        controller = undefined
      }
    }
  }
  watch(sessionKey, clear, { flush: 'sync' })
  onScopeDispose(() => {
    disposed = true
    clear()
  })
  return { target, busy, error, notice, warning, confirmation, open, cancel, confirm }
}
