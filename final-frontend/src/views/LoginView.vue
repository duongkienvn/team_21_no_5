<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { safeAuthRedirect } from '@/router/auth-guard'
import { homePathForRole } from '@/navigation/workspace'
import { useAuthStore } from '@/stores/auth'
import { validateLogin } from '@/utils/login'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const companyCode = ref('')
const username = ref('')
const password = ref('')
const visible = ref(false)
const localErrors = ref({})
const errorAlert = ref(null)
const errors = computed(() => ({ ...auth.fieldErrors, ...localErrors.value }))
const hrRegistrationVisible = computed(
  () => !companyCode.value.trim() && (!username.value.trim() || username.value.includes('@')),
)
const notice = computed(
  () =>
    ({
      forbidden: 'Bạn không có quyền truy cập chức năng này. Hãy đăng nhập bằng tài khoản phù hợp.',
      expired: 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.',
    })[route.query.reason],
)
onMounted(async () => {
  try {
    await auth.initialize()
  } catch {
    /* Auth store exposes the retryable network error. */
  }
})

async function focusErrors() {
  await nextTick()
  const field = ['company_code', 'username', 'password'].find((key) => errors.value[key])
  if (field) document.getElementById(`login-${field}`)?.focus()
  else errorAlert.value?.$el.focus()
}
async function submit() {
  if (auth.loading || auth.initializing) return
  auth.error = ''
  auth.fieldErrors = {}
  localErrors.value = validateLogin({
    company_code: companyCode.value,
    username: username.value,
    password: password.value,
  })
  if (Object.keys(localErrors.value).length) {
    password.value = ''
    visible.value = false
    await focusErrors()
    return
  }
  try {
    const result = await auth.login({
      company_code: companyCode.value.trim(),
      username: username.value.trim(),
      password: password.value,
    })
    if (result)
      await router.replace(
        safeAuthRedirect(route.query.redirect, homePathForRole(result.identity.role)),
      )
  } catch {
    await focusErrors()
  } finally {
    password.value = ''
    visible.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <p class="login-eyebrow">Chào mừng trở lại</p>
    <h1>Đăng nhập</h1>
    <p class="subtitle">Nhập thông tin tài khoản để vào hệ thống.</p>
    <BaseAlert v-if="notice && !auth.error" variant="warning" class="login-notice">{{
      notice
    }}</BaseAlert>
    <BaseButton
      v-if="auth.authenticated && route.query.reason === 'forbidden'"
      variant="secondary"
      class="login-notice"
      @click="router.replace(homePathForRole(auth.role))"
      >Về trang chủ của bạn</BaseButton
    >
    <form
      class="login-form"
      method="post"
      novalidate
      :aria-busy="auth.loading || auth.initializing"
      @submit.prevent="submit"
    >
      <BaseAlert
        v-if="auth.error"
        ref="errorAlert"
        variant="danger"
        class="login-error"
        tabindex="-1"
        >{{ auth.error }}</BaseAlert
      >
      <fieldset :disabled="auth.loading || auth.initializing" class="login-fields">
        <BaseInput
          id="login-company_code"
          v-model="companyCode"
          name="company_code"
          label="Mã công ty"
          placeholder="Ví dụ: technova"
          maxlength="20"
          autocomplete="organization"
          autocapitalize="none"
          spellcheck="false"
          hint="Chỉ nhân viên cần nhập mã công ty. HR và Admin để trống."
          :error="errors.company_code"
        />
        <BaseInput
          id="login-username"
          v-model="username"
          name="username"
          label="Người dùng"
          placeholder="Email hoặc login ID"
          required
          minlength="4"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          :error="errors.username"
        />
        <div class="login-password">
          <BaseInput
            id="login-password"
            v-model="password"
            name="password"
            label="Mật khẩu"
            placeholder="Nhập mật khẩu"
            :type="visible ? 'text' : 'password'"
            required
            minlength="6"
            autocomplete="current-password"
            :error="errors.password"
          /><BaseButton
            class="password-toggle"
            variant="ghost"
            icon-only
            :aria-label="visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'"
            :aria-pressed="visible"
            aria-controls="login-password"
            @click="visible = !visible"
            ><BaseIcon :name="visible ? 'eye-off' : 'eye'"
          /></BaseButton>
        </div>
        <BaseButton type="submit" class="login-submit" :loading="auth.loading || auth.initializing"
          ><template #icon><BaseIcon name="arrow" /></template
          >{{
            auth.initializing
              ? 'Đang kiểm tra phiên…'
              : auth.loading
                ? 'Đang đăng nhập…'
                : 'Đăng nhập'
          }}</BaseButton
        >
      </fieldset>
      <div class="login-future">
        <RouterLink v-if="hrRegistrationVisible" to="/register">Đăng ký công ty (HR)</RouterLink>
        <RouterLink to="/forgot-password">Quên mật khẩu HR?</RouterLink>
      </div>
    </form>
    <p class="login-footer">
      Nhân viên quên mật khẩu? Liên hệ HR của công ty để được cấp lại link đặt mật khẩu.
    </p>
  </AuthLayout>
</template>
