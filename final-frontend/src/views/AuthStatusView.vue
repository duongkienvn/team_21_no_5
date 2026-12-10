<script setup>
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { safeAuthRedirect } from '@/router/auth-guard'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
</script>
<template>
  <AuthLayout>
    <div class="stack">
      <p class="login-eyebrow">Kết nối hệ thống</p>
      <h1>Chưa thể kiểm tra phiên</h1>
      <BaseAlert variant="danger">{{
        auth.error || 'Không thể kết nối máy chủ. Hãy thử lại.'
      }}</BaseAlert>
      <div class="login-actions">
        <BaseButton
          :loading="auth.initializing"
          @click="router.replace(safeAuthRedirect(route.query.redirect, '/'))"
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
  </AuthLayout>
</template>
