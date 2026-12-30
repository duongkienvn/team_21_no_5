import { onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'

export const hrProfileServiceKey = Symbol('hr-profile-service')
export const hrProfileService = {
  load: async () => (await api.get('hr-profile')).data,
  save: async (name, file) => {
    const form = new FormData()
    form.append('name', name)
    if (file) form.append('avatar', file)
    return (await api.post('hr-profile-update', form)).data
  },
}

export function profileNameError(value) {
  if (typeof value !== 'string' || !value.trim() || /[\p{Cc}\p{Cs}]/u.test(value))
    return 'Hãy nhập tên hiển thị.'
  return Array.from(value.trim()).length > 50 ? 'Không nhập quá 50 ký tự.' : ''
}

export function useHrProfile({ service = hrProfileService, sessionKey, onSession = () => {} }) {
  const profile = ref(null)
  const name = ref('')
  const file = ref(null)
  const preview = ref('')
  const pending = ref('')
  const errors = ref({})
  const alert = ref('')
  const success = ref('')
  const warning = ref('')
  const uncertain = ref(false)
  let version = 0
  let fileError = ''

  function clearFile() {
    if (preview.value) URL.revokeObjectURL(preview.value)
    preview.value = ''
    file.value = null
    fileError = ''
  }
  function selectFile(selected) {
    if (pending.value || uncertain.value) return
    clearFile()
    delete errors.value.avatar
    success.value = ''
    if (!selected) return
    if (selected.size > 2 * 1024 * 1024) errors.value.avatar = 'Avatar không vượt quá 2MB.'
    else if (
      !/\.(jpe?g|png|gif)$/i.test(selected.name) ||
      !['image/jpeg', 'image/png', 'image/gif'].includes(selected.type)
    )
      errors.value.avatar = 'Avatar phải là ảnh jpg, jpeg, png hoặc gif.'
    else {
      file.value = selected
      preview.value = URL.createObjectURL(selected)
    }
    fileError = errors.value.avatar || ''
  }
  function accept(data) {
    if (!data?.authenticated || data.identity?.role !== 'hr')
      throw new Error('Phản hồi hồ sơ không hợp lệ. Hãy tải lại hồ sơ.')
    onSession(data)
    profile.value = data.identity
    name.value = data.identity.name
    clearFile()
  }
  async function load() {
    if (pending.value || !sessionKey()) return
    const owner = sessionKey(),
      request = ++version
    pending.value = 'load'
    alert.value = success.value = warning.value = ''
    try {
      const data = await service.load()
      if (version !== request || sessionKey() !== owner) return
      const checking = uncertain.value
      accept(data)
      errors.value = {}
      uncertain.value = false
      if (checking)
        warning.value = 'Đã tải thông tin hiện có. Hãy kiểm tra trước khi cập nhật tiếp.'
    } catch (error) {
      if (version === request && sessionKey() === owner) alert.value = error.message
    } finally {
      if (version === request) pending.value = ''
    }
  }
  async function save() {
    if (pending.value || uncertain.value || !profile.value || !sessionKey()) return
    errors.value = { name: profileNameError(name.value), avatar: fileError }
    success.value = alert.value = warning.value = ''
    if (Object.values(errors.value).some(Boolean)) return
    const owner = sessionKey(),
      request = ++version
    pending.value = 'save'
    try {
      const data = await service.save(name.value.trim(), file.value)
      if (version !== request || sessionKey() !== owner) return
      accept(data)
      success.value = 'Đã cập nhật hồ sơ.'
      warning.value = data.warning || ''
    } catch (error) {
      if (version !== request || sessionKey() !== owner) return
      errors.value = error.errors || {}
      alert.value = error.message
      // A failed acknowledgement is never proof that the transaction failed.
      uncertain.value =
        (error.status >= 200 && error.status < 300) ||
        error.errors?.reason === 'outcome_unknown' ||
        !error.status ||
        (error.status >= 500 &&
          error.errors?.reason !== 'profile_unavailable' &&
          !error.errors?.avatar)
      if (error.errors?.auth === 'csrf') uncertain.value = true
    } finally {
      if (version === request) pending.value = ''
    }
  }
  watch(
    sessionKey,
    () => {
      version++
      clearFile()
      profile.value = null
      name.value = pending.value = alert.value = success.value = warning.value = ''
      errors.value = {}
      uncertain.value = false
      if (sessionKey()) void load()
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => {
    version++
    clearFile()
  })
  return {
    profile,
    name,
    file,
    preview,
    pending,
    errors,
    alert,
    success,
    warning,
    uncertain,
    load,
    save,
    selectFile,
  }
}
