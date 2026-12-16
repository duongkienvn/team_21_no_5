<script setup>
import { ref } from 'vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseField from '@/components/common/BaseField.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
import BaseAvatar from '@/components/common/BaseAvatar.vue'

defineProps({
  errors: { type: Object, default: () => ({}) },
  preview: { type: String, default: '' },
  avatarName: { type: String, default: '' },
})
const draft = defineModel({ type: Object, required: true })
const emit = defineEmits(['avatar'])
const visible = ref({ password: false, password_confirmation: false })
const fileInput = ref(null)
const passwordFields = [
  { id: 'password', label: 'Mật khẩu' },
  { id: 'password_confirmation', label: 'Nhập lại mật khẩu' },
]
function removeAvatar() {
  if (fileInput.value) fileInput.value.value = ''
  emit('avatar', null)
}
</script>

<template>
  <fieldset class="registration-group">
    <legend>Công ty</legend>
    <BaseInput
      id="register-company_name"
      v-model="draft.company_name"
      name="company_name"
      label="Tên công ty"
      autocomplete="organization"
      required
      :error="errors.company_name"
    />
    <BaseInput
      id="register-company_code"
      v-model="draft.company_code"
      name="company_code"
      label="Mã công ty"
      autocapitalize="none"
      spellcheck="false"
      required
      hint="3–20 chữ thường, số hoặc dấu gạch ngang. Mã này không thay đổi sau khi đăng ký."
      :error="errors.company_code"
    />
  </fieldset>
  <fieldset class="registration-group">
    <legend>Tài khoản HR</legend>
    <BaseInput
      id="register-email"
      v-model="draft.email"
      name="email"
      label="Email"
      type="email"
      autocomplete="username"
      autocapitalize="none"
      spellcheck="false"
      required
      :error="errors.email"
    />
    <div v-for="field in passwordFields" :key="field.id" class="login-password">
      <BaseInput
        :id="`register-${field.id}`"
        v-model="draft[field.id]"
        :name="field.id"
        :label="field.label"
        :type="visible[field.id] ? 'text' : 'password'"
        autocomplete="new-password"
        required
        :error="errors[field.id]"
      />
      <BaseButton
        class="password-toggle"
        variant="ghost"
        icon-only
        :aria-label="`${visible[field.id] ? 'Ẩn' : 'Hiện'} ${field.label.toLowerCase()}`"
        :aria-pressed="visible[field.id]"
        :aria-controls="`register-${field.id}`"
        @click="visible[field.id] = !visible[field.id]"
      >
        <BaseIcon :name="visible[field.id] ? 'eye-off' : 'eye'" />
      </BaseButton>
    </div>
    <p class="field-hint">Mật khẩu từ 8 đến 32 ký tự, có ít nhất một chữ và một số.</p>
    <BaseInput
      id="register-name"
      v-model="draft.name"
      name="name"
      label="Tên hiển thị"
      autocomplete="name"
      required
      :error="errors.name"
    />
    <BaseField
      id="register-avatar"
      label="Avatar"
      hint="JPG, JPEG, PNG hoặc GIF · Tối đa 2 MB."
      :error="errors.avatar"
    >
      <template #default="{ describedBy, invalid }">
        <input
          id="register-avatar"
          ref="fileInput"
          class="control registration-file"
          type="file"
          name="avatar"
          accept=".jpg,.jpeg,.png,.gif,image/jpeg,image/png,image/gif"
          :aria-describedby="describedBy"
          :aria-invalid="invalid"
          @change="emit('avatar', $event.target.files?.[0] || null)"
        />
      </template>
    </BaseField>
    <div v-if="preview" class="registration-avatar">
      <BaseAvatar :src="preview" :size="64" alt="Ảnh đại diện đã chọn" preview />
      <div>
        <p class="registration-filename">Ảnh đã chọn: {{ avatarName }}</p>
        <BaseButton variant="ghost" size="sm" @click="removeAvatar">Bỏ ảnh</BaseButton>
      </div>
    </div>
  </fieldset>
</template>

<style scoped>
.registration-group {
  display: grid;
  gap: var(--space-4);
}
.registration-group + .registration-group {
  margin-top: var(--space-6);
}
.registration-group legend {
  margin-bottom: var(--space-4);
  font-weight: 700;
  color: var(--ink);
}
.registration-file {
  padding: var(--space-2);
  height: auto;
}
.registration-avatar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}
.registration-filename {
  overflow-wrap: anywhere;
  font-size: var(--font-helper);
  color: var(--muted);
}
</style>
