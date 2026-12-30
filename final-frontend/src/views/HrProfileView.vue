<script setup>
import { computed, inject, nextTick, ref } from 'vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseAvatar from '../components/common/BaseAvatar.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseField from '../components/common/BaseField.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import HrPasswordChangeForm from '../components/profile/HrPasswordChangeForm.vue'
import { hrProfileServiceKey, hrProfileService, useHrProfile } from '../composables/hr-profile.js'
import { workspaceAvatar } from '../navigation/workspace.js'
import { API_BASE_URL } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'

const auth = useAuthStore()
const session = computed(() =>
  auth.role === 'hr' && !auth.loading
    ? `${auth.identity.id}:${auth.identity.company_id}:${auth.csrfToken}:${auth.invalidationVersion}`
    : null,
)
const {
  profile,
  name,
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
} = useHrProfile({
  service: inject(hrProfileServiceKey, hrProfileService),
  sessionKey: () => session.value,
  onSession: (data) => auth.applyProfileSession(data),
})
const form = ref(null)
const feedback = ref(null)
const picker = ref(null)
async function submit() {
  await save()
  await nextTick()
  if (success.value && picker.value) picker.value.value = ''
  ;(form.value?.querySelector('[aria-invalid="true"]') || feedback.value)?.focus()
}
async function reload() {
  await load()
  if (!uncertain.value && picker.value) picker.value.value = ''
}
</script>

<template>
  <PageHeader
    eyebrow="Tài khoản"
    title="Hồ sơ HR"
    description="Xem và cập nhật thông tin tài khoản của bạn."
  />
  <div class="stack hr-profile-sections">
    <div ref="feedback" class="stack" tabindex="-1">
      <BaseAlert v-if="alert" variant="danger">{{ alert }}</BaseAlert>
      <BaseAlert v-if="success" variant="success">{{ success }}</BaseAlert>
      <BaseAlert v-if="warning" variant="warning">{{ warning }}</BaseAlert>
      <BaseAlert v-if="uncertain" variant="warning">
        Hãy tải lại hồ sơ để xác nhận thông tin đã lưu trước khi cập nhật tiếp.
      </BaseAlert>
    </div>
    <BaseCard title="Thông tin tài khoản" description="Email đăng nhập được giữ nguyên.">
      <BaseLoading v-if="pending === 'load'" label="Đang tải hồ sơ…" />
      <form
        v-else-if="profile"
        ref="form"
        class="stack"
        novalidate
        :aria-busy="pending === 'save'"
        @submit.prevent="submit"
      >
        <BaseInput id="profile-email" :model-value="profile.email" label="Email" readonly />
        <BaseInput
          id="profile-name"
          v-model="name"
          label="Tên hiển thị"
          required
          hint="Tối đa 50 ký tự."
          :error="errors.name"
          :disabled="!!pending || uncertain"
          autocomplete="name"
        />
        <div class="profile-avatar-row">
          <BaseAvatar
            :src="preview || workspaceAvatar('hr', profile.avatar, API_BASE_URL).avatar"
            :size="80"
            alt="Ảnh đại diện hồ sơ"
          />
          <BaseField
            id="profile-avatar"
            label="Avatar"
            :error="errors.avatar"
            hint="JPG, JPEG, PNG hoặc GIF. Tối đa 2MB. Bỏ trống để giữ ảnh hiện tại."
          >
            <template #default="{ describedBy, invalid }">
              <input
                id="profile-avatar"
                ref="picker"
                type="file"
                accept=".jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif"
                :disabled="!!pending || uncertain"
                :aria-describedby="describedBy"
                :aria-invalid="invalid || undefined"
                @change="selectFile($event.target.files?.[0])"
              />
            </template>
          </BaseField>
        </div>
        <div class="sample-row profile-actions">
          <BaseButton v-if="uncertain" variant="secondary" @click="reload"
            >Tải lại hồ sơ</BaseButton
          >
          <BaseButton v-else type="submit" :loading="pending === 'save'">{{
            pending === 'save' ? 'Đang cập nhật…' : 'Cập nhật'
          }}</BaseButton>
        </div>
      </form>
      <BaseButton v-else variant="secondary" @click="reload">Tải lại hồ sơ</BaseButton>
    </BaseCard>
    <HrPasswordChangeForm />
  </div>
</template>

<style scoped>
.hr-profile-sections {
  max-width: 48rem;
}
.profile-avatar-row {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  min-width: 0;
}
.profile-avatar-row .field {
  min-width: 0;
  flex: 1;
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
  .profile-avatar-row {
    align-items: flex-start;
    flex-direction: column;
  }
  .profile-actions :deep(button) {
    width: 100%;
  }
}
</style>
