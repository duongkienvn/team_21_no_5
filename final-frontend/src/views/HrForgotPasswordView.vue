<script setup>
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { hrForgotSuccess, useHrForgotPassword } from '@/composables/hr-forgot-password'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'

const { email, state, preparing, ready, busy, fieldError, error, retryAfter, submit, retry } =
  useHrForgotPassword()
const status = ref(null)
let active = true
onBeforeUnmount(() => {
  active = false
})
async function send(retrying = false) {
  if (retrying) await retry()
  else await submit()
  await nextTick()
  if (!active) return
  if (fieldError.value) document.getElementById('forgot-email')?.focus()
  else if (state.value !== 'initial') status.value?.focus()
}
</script>

<template>
  <AuthLayout>
    <p class="login-eyebrow">Tài khoản HR</p>
    <h1>Quên mật khẩu</h1>
    <p class="subtitle">
      Nhập email đã đăng ký. Quản trị viên sẽ xác nhận yêu cầu và cấp lại mật khẩu cho bạn.
    </p>
    <div ref="status" class="forgot-status" tabindex="-1">
      <BaseLoading v-if="preparing" label="Đang chuẩn bị biểu mẫu…" />
      <BaseAlert v-else-if="state === 'success'" variant="success">{{ hrForgotSuccess }}</BaseAlert>
      <BaseAlert v-else-if="error" :variant="state === 'limited' ? 'warning' : 'danger'">
        <p>{{ error }}</p>
        <p v-if="retryAfter" class="field-hint">Thử lại sau khoảng {{ retryAfter }} giây.</p>
      </BaseAlert>
    </div>
    <form
      v-if="state !== 'success'"
      class="login-form forgot-form"
      method="post"
      novalidate
      :aria-busy="busy || preparing"
      @submit.prevent="send()"
    >
      <fieldset class="login-fields" :disabled="busy || preparing || !ready">
        <BaseInput
          id="forgot-email"
          v-model="email"
          name="email"
          type="email"
          label="Email"
          required
          autocomplete="email"
          autocapitalize="none"
          spellcheck="false"
          :error="fieldError"
        />
        <BaseButton type="submit" class="login-submit" :loading="busy" :disabled="preparing">{{
          busy ? 'Đang gửi…' : 'Gửi yêu cầu'
        }}</BaseButton>
      </fieldset>
      <BaseButton
        v-if="state === 'error'"
        class="forgot-retry"
        variant="secondary"
        :disabled="busy || preparing"
        @click="send(true)"
        >Thử lại</BaseButton
      >
    </form>
    <p class="login-footer"><RouterLink to="/login">Đến trang đăng nhập</RouterLink></p>
    <p class="field-hint forgot-guidance">Nhân viên quên mật khẩu cần liên hệ HR của công ty.</p>
  </AuthLayout>
</template>

<style scoped>
.forgot-status {
  margin-top: 24px;
}
.forgot-status:empty {
  display: none;
}
.forgot-retry {
  margin-top: 16px;
}
.forgot-guidance {
  margin-top: 12px;
}
</style>
