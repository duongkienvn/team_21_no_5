<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '../common/BaseAlert.vue'
import BaseButton from '../common/BaseButton.vue'
import BaseCard from '../common/BaseCard.vue'
import BaseIcon from '../common/BaseIcon.vue'
import BaseInput from '../common/BaseInput.vue'
import {
  hrPasswordChangeServiceKey,
  hrPasswordChangeService,
  useHrPasswordChange,
} from '../../composables/hr-password-change.js'
import {
  employeePasswordChangeService,
  employeePasswordChangeServiceKey,
  useEmployeePasswordChange,
} from '../../composables/employee-password-change.js'
import { useAuthStore } from '../../stores/auth.js'

const props = defineProps({
  role: { type: String, default: 'hr' },
  disabled: Boolean,
})
const emit = defineEmits(['busy'])
const auth = useAuthStore(),
  router = useRouter()
const session = computed(() => {
  if (auth.role !== props.role) return null
  const { id, company_id, logged_in_at } = auth.identity
  if (props.role === 'employee') {
    // A failed logout or CSRF refresh must not unlock an unconfirmed change.
    return JSON.stringify([id, company_id, logged_in_at, auth.invalidationVersion])
  }
  return auth.loading ? null : `${id}:${company_id}:${auth.csrfToken}:${auth.invalidationVersion}`
})
const sessionOptions = {
  sessionKey: () => session.value,
  onSession: (data) => auth.applyProfileSession(data),
}
const { form, errors, alert, success, saving, blocked, submit } =
  props.role === 'employee'
    ? useEmployeePasswordChange({
        ...sessionOptions,
        service: inject(employeePasswordChangeServiceKey, employeePasswordChangeService),
        getSession: () => auth,
      })
    : useHrPasswordChange({
        ...sessionOptions,
        service: inject(hrPasswordChangeServiceKey, hrPasswordChangeService),
      })
watch(saving, (busy) => emit('busy', busy), { flush: 'sync' })
const visible = ref(false),
  formElement = ref(null),
  feedback = ref(null)
const fields = [
  { key: 'current_password', label: 'Mật khẩu hiện tại', autocomplete: 'current-password' },
  {
    key: 'new_password',
    label: 'Mật khẩu mới',
    autocomplete: 'new-password',
    hint: 'Từ 8 đến 32 ký tự, có cả chữ và số.',
  },
  { key: 'confirm_password', label: 'Nhập lại mật khẩu mới', autocomplete: 'new-password' },
]
watch([session, success, blocked], () => {
  visible.value = false
})
async function save() {
  if (props.disabled || auth.loading || saving.value || blocked.value) return
  await submit()
  await nextTick()
  ;(formElement.value?.querySelector('[aria-invalid="true"]') || feedback.value)?.focus()
}
async function reauthenticate() {
  try {
    if (await auth.logout()) await router.replace({ name: 'login' })
  } catch {
    alert.value = 'Không thể đăng xuất lúc này. Hãy kiểm tra kết nối và thử lại.'
  }
}
</script>

<template>
  <BaseCard
    title="Đổi mật khẩu"
    :description="role === 'hr' ? 'Đổi mật khẩu độc lập với thông tin tài khoản ở trên.' : ''"
  >
    <form ref="formElement" class="stack" novalidate :aria-busy="saving" @submit.prevent="save">
      <div ref="feedback" class="stack" tabindex="-1">
        <BaseAlert v-if="alert" variant="danger">{{ alert }}</BaseAlert>
        <BaseAlert v-if="success" variant="success">{{ success }}</BaseAlert>
        <BaseAlert v-if="blocked" variant="warning">
          Đăng xuất rồi thử đăng nhập bằng mật khẩu mới; nếu chưa đổi, dùng mật khẩu cũ. Không gửi
          lại yêu cầu đổi mật khẩu.
        </BaseAlert>
      </div>
      <BaseInput
        v-for="field in fields"
        :id="`${role}-${field.key}`"
        :key="field.key"
        v-model="form[field.key]"
        :label="field.label"
        :autocomplete="field.autocomplete"
        :hint="field.hint"
        :type="visible ? 'text' : 'password'"
        :error="errors[field.key]"
        :disabled="saving || blocked"
        required
        spellcheck="false"
        autocapitalize="none"
      />
      <div class="sample-row password-actions">
        <BaseButton
          variant="ghost"
          :disabled="saving || blocked"
          :aria-pressed="visible"
          :aria-controls="fields.map(({ key }) => `${role}-${key}`).join(' ')"
          @click="visible = !visible"
        >
          <template #icon><BaseIcon :name="visible ? 'eye-off' : 'eye'" /></template>
          {{ visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu' }}
        </BaseButton>
        <BaseButton
          v-if="blocked"
          variant="secondary"
          :loading="auth.loading"
          :disabled="disabled"
          @click="reauthenticate"
          >Đăng nhập lại</BaseButton
        >
        <BaseButton v-else type="submit" :loading="saving" :disabled="disabled">{{
          saving ? 'Đang đổi mật khẩu…' : 'Đổi mật khẩu'
        }}</BaseButton>
      </div>
    </form>
  </BaseCard>
</template>

<style scoped>
.password-actions {
  justify-content: space-between;
  border-top: 1px solid var(--line);
  padding-top: var(--space-4);
}
@media (max-width: 600px) {
  .password-actions {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
