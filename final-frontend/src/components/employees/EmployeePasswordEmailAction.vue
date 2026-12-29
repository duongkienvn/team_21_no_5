<script setup>
import { computed, nextTick, onScopeDispose, ref } from 'vue'
import { api } from '../../services/api.js'
import BaseAlert from '../common/BaseAlert.vue'
import BaseButton from '../common/BaseButton.vue'
import BaseModal from '../common/BaseModal.vue'

const props = defineProps({
  employee: { type: Object, required: true },
  draft: { type: Object, required: true },
  version: { type: String, default: '' },
  reload: { type: Function, required: true },
  disabled: Boolean,
})
const confirmation = ref(null)
const sending = ref(false)
const refreshNeeded = ref(false)
const feedback = ref(null)
const feedbackElement = ref(null)
const lifetime = new AbortController()
onScopeDispose(() => lifetime.abort())

const dirty = computed(
  () => props.draft.email !== props.employee.email || props.draft.status !== props.employee.status,
)
const blocked = computed(
  () =>
    props.disabled || dirty.value || !props.version || props.employee.status !== 1 || sending.value,
)
const label = computed(() =>
  props.employee.has_password ? 'Gửi email đặt lại mật khẩu' : 'Gửi lại email mời',
)
const description = computed(() => {
  const target = confirmation.value
  if (!target) return ''
  const password = target.reset
    ? ' Mật khẩu hiện tại vẫn dùng được cho đến khi lưu mật khẩu mới.'
    : ''
  return `Người nhận: ${target.email}. Liên kết cũ sẽ mất hiệu lực ngay khi cấp liên kết mới.${password}`
})

function open() {
  if (blocked.value || refreshNeeded.value) return
  confirmation.value = {
    id: props.employee.id,
    email: props.employee.email,
    reset: props.employee.has_password,
    version: props.version,
    title: label.value,
  }
}

async function refresh() {
  refreshNeeded.value = !(await props.reload())
}

async function send() {
  const target = confirmation.value
  if (!target || blocked.value || target.version !== props.version) return
  sending.value = true
  feedback.value = null
  try {
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(30000)])
    const { data, message } = await api.post(
      'employee-password-resend',
      { version: target.version },
      { params: { id: target.id }, signal },
    )
    if (
      data?.id !== target.id ||
      data.email !== target.email ||
      data.purpose !== (target.reset ? 'reset' : 'invite') ||
      !['sent', 'failed', 'unknown'].includes(data.email_delivery)
    ) {
      throw new Error()
    }
    feedback.value = { message, variant: data.email_delivery === 'sent' ? 'success' : 'warning' }
  } catch (error) {
    if (lifetime.signal.aborted) return
    if ([404, 409].includes(error.status)) {
      refreshNeeded.value = true
      feedback.value = { message: error.message, variant: 'warning' }
    } else if (
      [400, 403, 405, 413, 415, 422].includes(error.status) ||
      error.errors?.reason === 'issuance_failed'
    ) {
      feedback.value = { message: error.message, variant: 'danger' }
    } else {
      feedback.value = {
        message:
          'Chưa xác định được kết quả yêu cầu. Hãy kiểm tra email và dùng liên kết mới nhất.',
        variant: 'warning',
      }
    }
  } finally {
    sending.value = false
    confirmation.value = null
  }
  const metadataChanged = refreshNeeded.value
  if (metadataChanged) await refresh()
  await nextTick()
  if (metadataChanged) {
    feedbackElement.value?.$el?.focus()
  }
}
</script>

<template>
  <div class="password-email-action">
    <BaseAlert v-if="feedback" ref="feedbackElement" :variant="feedback.variant" tabindex="-1">
      {{ feedback.message }}
    </BaseAlert>
    <template v-if="employee.status === 1">
      <p v-if="dirty && !disabled" class="field-hint">
        Hãy lưu hồ sơ hoặc khôi phục email và trạng thái đã lưu trước khi gửi.
      </p>
      <BaseButton v-if="refreshNeeded" variant="secondary" :disabled="disabled" @click="refresh">
        Tải lại thông tin gửi email
      </BaseButton>
      <BaseButton v-else variant="secondary" :disabled="blocked" @click="open">
        {{ label }}
      </BaseButton>
    </template>
    <Teleport to="body">
      <BaseModal
        class="password-email-dialog"
        :model-value="confirmation !== null"
        :title="confirmation?.title ?? label"
        :description="description"
        confirm-text="Gửi email"
        :loading="sending"
        @confirm="send"
        @update:model-value="confirmation = null"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.password-email-action {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  overflow-wrap: anywhere;
}

.password-email-dialog {
  overflow-wrap: anywhere;
}
</style>
