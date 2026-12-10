<script setup>
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
watch(
  [() => auth.identity?.role, () => route.params.role],
  ([role, requested]) => {
    // This is a transient login receipt, not a protected Home or session restore.
    if (!role || role !== requested) router.replace({ name: 'login' })
  },
  { immediate: true },
)
</script>
<template>
  <AuthLayout>
    <div v-if="auth.identity && auth.identity.role === route.params.role" class="stack">
      <p class="login-eyebrow">Kết quả xác thực từ máy chủ</p>
      <h1>Đăng nhập thành công</h1>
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
      <p class="helper">
        Phiên đăng nhập đã được tạo. Các chức năng trong không gian làm việc chưa khả dụng ở phiên
        bản này.
      </p>
    </div>
  </AuthLayout>
</template>
