<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseAvatar from '../components/common/BaseAvatar.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseField from '../components/common/BaseField.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import PasswordChangeForm from '../components/profile/PasswordChangeForm.vue'
import { useEmployeeProfile } from '../composables/employee-profile.js'
import { workspaceAvatar } from '../navigation/workspace.js'
import { API_BASE_URL } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'

const auth = useAuthStore()
const sessionKey = () => {
  const owner = auth.identity
  return owner?.role === 'employee'
    ? [owner.id, owner.company_id, owner.logged_in_at, auth.invalidationVersion].join(':')
    : null
}
const {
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
} = useEmployeeProfile({
  sessionKey,
  onSession: (data) => auth.applyProfileSession(data),
})

const avatar = computed(() => workspaceAvatar('employee', profile.value?.avatar, API_BASE_URL))
const details = computed(() => {
  const person = profile.value
  if (!person) return []
  return [
    ['Công ty', `${person.company.name} (${person.company.code})`],
    ['Mã nhân viên', person.code],
    ['Họ và tên', person.name],
    ['Email đăng nhập', person.email],
    ['Phòng ban', person.department],
    ['Chức danh', person.job_title],
    ['Cấp bậc', person.level],
    ['Kỹ năng', person.skills.join(', ')],
    ['Loại hợp đồng', person.contract_type],
    ['Ngày vào làm', person.join_date?.split('-').reverse().join('/')],
  ]
})

const form = ref(null)
const feedback = ref(null)
const picker = ref(null)
const changingPassword = ref(false)
function clearPicker() {
  if (picker.value) picker.value.value = ''
}
watch(profile, clearPicker)
function cancel() {
  resetDraft()
  clearPicker()
  form.value?.querySelector('#employee-profile-phone')?.focus()
}
async function submit() {
  if (auth.loading || pending.value || changingPassword.value) return
  await save()
  await nextTick()
  const target = form.value?.querySelector('[aria-invalid="true"]') || feedback.value
  target?.focus()
}
async function reload() {
  if (auth.loading || changingPassword.value) return
  await load()
  await nextTick()
  feedback.value?.focus()
}
</script>

<template>
  <PageHeader title="Hồ sơ của tôi" />
  <div class="stack employee-profile">
    <div ref="feedback" class="stack" tabindex="-1">
      <BaseAlert v-if="alert" variant="danger">{{ alert }}</BaseAlert>
      <BaseAlert v-if="success" variant="success">{{ success }}</BaseAlert>
      <BaseAlert v-if="warning" variant="warning">{{ warning }}</BaseAlert>
      <BaseAlert v-if="needsReload" variant="warning">
        Hãy tải lại hồ sơ để kiểm tra thông tin trước khi cập nhật tiếp.
      </BaseAlert>
    </div>
    <BaseCard v-if="!profile">
      <BaseLoading v-if="pending" label="Đang tải hồ sơ…" />
      <BaseButton v-else variant="secondary" @click="reload">Tải lại hồ sơ</BaseButton>
    </BaseCard>
    <template v-else>
      <BaseCard title="Thông tin công việc" description="Thông tin do HR quản lý.">
        <dl class="profile-details">
          <div v-for="[label, value] in details" :key="label">
            <dt>{{ label }}</dt>
            <dd>{{ value || '—' }}</dd>
          </div>
        </dl>
      </BaseCard>
      <BaseCard title="Thông tin liên hệ và ảnh đại diện">
        <form ref="form" class="stack" novalidate :aria-busy="!!pending" @submit.prevent="submit">
          <BaseInput
            id="employee-profile-phone"
            v-model="phone"
            type="tel"
            inputmode="numeric"
            autocomplete="tel"
            label="Số điện thoại"
            hint="Không bắt buộc. Nhập 10–11 chữ số, bắt đầu bằng 0."
            :disabled="!!pending || needsReload"
            :error="errors.phone"
          />
          <div class="profile-avatar-row">
            <BaseAvatar
              :src="preview || avatar.avatar"
              :fallback-src="preview ? '' : avatar.avatarFallback"
              :size="80"
              :alt="preview ? 'Xem trước ảnh đại diện' : 'Ảnh đại diện hồ sơ'"
            />
            <BaseField
              id="employee-profile-avatar"
              label="Ảnh đại diện"
              :error="errors.avatar"
              hint="JPG, JPEG hoặc PNG, tối đa 2MB. Bỏ trống để giữ ảnh hiện tại."
            >
              <template #default="{ describedBy, invalid }">
                <input
                  id="employee-profile-avatar"
                  ref="picker"
                  type="file"
                  accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                  :disabled="!!pending || needsReload"
                  :aria-describedby="describedBy"
                  :aria-invalid="invalid || undefined"
                  @change="selectAvatar($event.target.files?.[0])"
                />
              </template>
            </BaseField>
          </div>
          <div class="sample-row profile-actions">
            <BaseButton
              v-if="needsReload"
              variant="secondary"
              :loading="pending === 'load'"
              :disabled="auth.loading || changingPassword"
              @click="reload"
              >Tải lại hồ sơ</BaseButton
            >
            <template v-else>
              <BaseButton variant="secondary" :disabled="!!pending" @click="cancel">Hủy</BaseButton>
              <BaseButton
                type="submit"
                :loading="pending === 'save'"
                :disabled="auth.loading || changingPassword"
              >
                Cập nhật
              </BaseButton>
            </template>
          </div>
        </form>
      </BaseCard>
      <PasswordChangeForm role="employee" :disabled="!!pending" @busy="changingPassword = $event" />
    </template>
  </div>
</template>

<style scoped>
.employee-profile {
  max-width: 48rem;
}
.profile-details {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4) var(--space-6);
  margin: 0;
}
.profile-details dt {
  font-weight: 600;
}
.profile-details dd {
  margin: var(--space-1) 0 0;
  overflow-wrap: anywhere;
}
.profile-avatar-row {
  display: flex;
  align-items: center;
  gap: var(--space-5);
}
.profile-avatar-row .field {
  min-width: 0;
}
.profile-avatar-row input {
  max-width: 100%;
}
.profile-actions {
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  padding-top: var(--space-4);
}
@media (max-width: 600px) {
  .profile-details {
    grid-template-columns: minmax(0, 1fr);
  }
  .profile-avatar-row {
    align-items: flex-start;
    flex-direction: column;
  }
  .profile-actions :deep(button) {
    width: 100%;
  }
}
</style>
