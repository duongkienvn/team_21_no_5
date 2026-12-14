<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { activationMessages, useHrActivation } from '@/composables/hr-activation'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'

const route = useRoute()
const token = computed(() => route.query.token)
const { state, error, retry } = useHrActivation(token)
const status = ref(null)
let active = true
onBeforeUnmount(() => {
  active = false
})
watch(
  state,
  async (value) => {
    if (value === 'loading') return
    await nextTick()
    if (active && state.value === value) status.value?.focus()
  },
  { immediate: true, flush: 'post' },
)
</script>

<template>
  <AuthLayout>
    <p class="login-eyebrow">Tài khoản HR</p>
    <h1>Kích hoạt tài khoản</h1>
    <p class="subtitle">Xác nhận email đăng ký để sử dụng không gian làm việc của công ty.</p>
    <div ref="status" class="activation-status" tabindex="-1" :aria-busy="state === 'loading'">
      <BaseLoading v-if="state === 'loading'" label="Đang kích hoạt tài khoản…" />
      <BaseAlert v-else-if="state === 'success'" variant="success">{{
        activationMessages.success
      }}</BaseAlert>
      <BaseAlert v-else-if="state === 'invalid'" variant="warning">{{
        activationMessages.invalid
      }}</BaseAlert>
      <BaseAlert v-else-if="state === 'expired'" variant="warning">{{
        activationMessages.expired
      }}</BaseAlert>
      <BaseAlert v-else variant="danger">{{ error }}</BaseAlert>
    </div>
    <BaseButton v-if="state === 'error'" class="activation-retry" variant="secondary" @click="retry"
      >Thử lại</BaseButton
    >
    <div v-if="state === 'expired'" class="activation-registration">
      <span aria-disabled="true">Đăng ký lại · Chưa khả dụng</span>
      <p class="field-hint">
        Chức năng đăng ký công ty đang được hoàn thiện. Vui lòng quay lại khi chức năng được mở.
      </p>
    </div>
    <p v-if="state !== 'loading'" class="login-footer">
      <RouterLink to="/login">Đăng nhập</RouterLink>
      <span v-if="state === 'success'" class="activation-session-note"
        >Phiên đăng nhập hiện tại được giữ nguyên. Nếu đang dùng tài khoản khác, hãy đăng xuất trước
        khi đăng nhập tài khoản vừa kích hoạt.</span
      >
    </p>
  </AuthLayout>
</template>

<style scoped>
.activation-status {
  margin-top: var(--space-6);
}
.activation-retry,
.activation-registration {
  margin-top: var(--space-4);
}
.activation-session-note {
  display: block;
  margin-top: var(--space-3);
}
</style>
