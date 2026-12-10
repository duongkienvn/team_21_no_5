<script setup>
import { nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { safeAuthRedirect } from '@/router/auth-guard'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const alert = ref(null)
async function perform(action) {
  try {
    await action()
  } catch {
    await nextTick()
    alert.value?.$el.focus()
  }
}
async function logout() {
  await perform(async () => {
    if (await auth.logout()) await router.replace({ name: 'login' })
  })
}
</script>
<template>
  <AuthLayout>
    <div v-if="route.name === 'auth-unavailable'" class="stack">
      <p class="login-eyebrow">Kết nối hệ thống</p>
      <h1>Chưa thể kiểm tra phiên</h1>
      <BaseAlert variant="danger">{{
        auth.error || 'Không thể kết nối máy chủ. Hãy thử lại.'
      }}</BaseAlert>
      <div class="login-actions">
        <BaseButton
          :loading="auth.initializing"
          @click="router.replace(safeAuthRedirect(route.query.redirect))"
          >Thử lại</BaseButton
        >
        <BaseButton
          variant="secondary"
          :disabled="auth.initializing"
          @click="router.replace({ name: 'login' })"
          >Về đăng nhập</BaseButton
        >
      </div>
    </div>
    <div v-else-if="auth.identity" class="stack">
      <p class="login-eyebrow">Kết quả xác thực từ máy chủ</p>
      <h1>Phiên đăng nhập</h1>
      <BaseAlert variant="success"
        >Đã tạo phiên
        {{ { admin: 'Admin', hr: 'HR', employee: 'Nhân viên' }[auth.identity.role] }}.</BaseAlert
      >
      <dl class="login-identity">
        <dt>Tài khoản</dt>
        <dd>{{ auth.identity.name || auth.identity.login_id }}</dd>
        <template v-if="auth.company"
          ><dt>Công ty</dt>
          <dd>{{ auth.company.name }} · {{ auth.company.code }}</dd></template
        >
        <dt>Thời điểm</dt>
        <dd class="tabular">{{ auth.identity.logged_in_at }}</dd>
      </dl>
      <BaseAlert v-if="auth.error" ref="alert" variant="danger" tabindex="-1">{{
        auth.error
      }}</BaseAlert>
      <div class="login-actions">
        <BaseButton
          variant="secondary"
          :loading="auth.initializing"
          :disabled="auth.loading"
          @click="perform(() => auth.initialize({ force: true }))"
          >Kiểm tra phiên</BaseButton
        >
        <BaseButton :loading="auth.loading" :disabled="auth.initializing" @click="logout"
          >Đăng xuất</BaseButton
        >
      </div>
      <p class="helper">
        Phiên đăng nhập được kiểm tra từ máy chủ. Các chức năng trong không gian làm việc chưa khả
        dụng ở phiên bản này.
      </p>
    </div>
  </AuthLayout>
</template>
