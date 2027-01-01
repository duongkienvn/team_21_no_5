import { onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'

export const employeeProfileService = {
  load: async () => (await api.get('employee-profile')).data,
  save: async (phone, avatar) => {
    const form = new FormData()
    form.append('phone', phone)
    if (avatar) form.append('avatar', avatar)
    return (await api.post('employee-profile-update', form)).data
  },
}

export function useEmployeeProfile({ sessionKey, onSession, service = employeeProfileService }) {
  const profile = ref(null)
  const phone = ref('')
  const preview = ref('')
  const pending = ref('')
  const errors = ref({})
  const alert = ref('')
  const success = ref('')
  const warning = ref('')
  const needsReload = ref(false)
  let avatar = null
  let avatarError = ''
  let revision = 0

  function selectAvatar(file) {
    if (preview.value) URL.revokeObjectURL(preview.value)
    avatar = null
    preview.value = avatarError = ''
    delete errors.value.avatar
    success.value = ''
    if (!file) return
    if (
      !file.size ||
      file.size > 2 * 1024 * 1024 ||
      !/\.(?:jpe?g|png)$/i.test(file.name) ||
      (file.type && !['image/jpeg', 'image/png'].includes(file.type))
    ) {
      errors.value.avatar = avatarError = 'Ảnh phải là jpg, jpeg, png và không quá 2MB.'
      return
    }
    avatar = file
    preview.value = URL.createObjectURL(file)
  }

  function resetDraft() {
    errors.value = {}
    alert.value = warning.value = ''
    phone.value = profile.value?.phone ?? ''
    selectAvatar(null)
  }

  async function request(action, send) {
    const owner = sessionKey()
    const current = ++revision
    pending.value = action
    alert.value = success.value = warning.value = ''
    try {
      const data = await send()
      if (current !== revision || sessionKey() !== owner) return
      if (
        !data?.authenticated ||
        data.identity?.role !== 'employee' ||
        !data.profile ||
        data.profile.code !== data.identity.code ||
        data.profile.company?.id !== data.identity.company_id ||
        !Array.isArray(data.profile.skills) ||
        (data.profile.phone !== null && typeof data.profile.phone !== 'string')
      ) {
        throw new Error('Phản hồi hồ sơ không hợp lệ. Hãy tải lại hồ sơ.')
      }
      onSession(data)
      if (current !== revision || sessionKey() !== owner) return
      profile.value = data.profile
      resetDraft()
      if (action === 'save') {
        success.value = 'Đã cập nhật hồ sơ.'
        warning.value = data.warning || ''
      } else if (needsReload.value) {
        success.value = 'Đã tải hồ sơ hiện tại. Hãy kiểm tra thông tin trước khi cập nhật.'
      }
      needsReload.value = false
    } catch (error) {
      if (current !== revision || sessionKey() !== owner) return
      alert.value = error.message
      if (action === 'save') {
        errors.value = error.errors || {}
        needsReload.value =
          error.errors?.auth === 'csrf' ||
          error.status === 409 ||
          !error.status ||
          (error.status >= 200 && error.status < 300) ||
          (error.status >= 500 &&
            error.errors?.reason !== 'profile_unavailable' &&
            !error.errors?.avatar)
      }
    } finally {
      if (current === revision) pending.value = ''
    }
  }

  function load() {
    if (!pending.value && sessionKey()) return request('load', () => service.load())
  }

  function save() {
    if (pending.value || needsReload.value || !profile.value || !sessionKey()) return
    const value = phone.value.trim()
    errors.value = {}
    alert.value = success.value = warning.value = ''
    if (/\p{Cc}/u.test(phone.value) || (value && !/^0[0-9]{9,10}$/.test(value)))
      errors.value.phone = 'Số điện thoại không hợp lệ.'
    if (avatarError) errors.value.avatar = avatarError
    if (Object.keys(errors.value).length) return
    return request('save', () => service.save(value, avatar))
  }

  watch(
    sessionKey,
    () => {
      revision++
      profile.value = null
      pending.value = ''
      needsReload.value = false
      resetDraft()
      void load()
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    revision++
    selectAvatar(null)
  })
  return {
    profile,
    phone,
    preview,
    pending,
    errors,
    alert,
    success,
    warning,
    needsReload,
    load,
    save,
    selectAvatar,
    resetDraft,
  }
}
