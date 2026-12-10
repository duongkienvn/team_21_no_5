<script setup>
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { API_BASE_URL } from '@/services/api'
import { workspaceNavigation, workspaceSession } from '@/navigation/workspace'
import AppLayout from './AppLayout.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const alert = ref(null)
const session = computed(() => workspaceSession(auth, API_BASE_URL))
const menu = computed(() => workspaceNavigation(auth.role, router))
const profileTo = computed(() => menu.value.find((item) => item.id === 'profile')?.to || '')
async function logout() {
  try {
    if (await auth.logout()) await router.replace({ name: 'login' })
  } catch {
    await nextTick()
    alert.value?.$el.focus()
  }
}
</script>
<template>
  <AppLayout
    v-if="session"
    :session="session"
    :menu="menu"
    :active="route.meta.navId || ''"
    :title="route.meta.title || 'Trang chủ'"
    :profile-to="profileTo"
    :logout-pending="auth.loading"
    @logout="logout"
  >
    <BaseLoading v-if="auth.loading" label="Đang đăng xuất…" />
    <BaseAlert
      v-if="auth.error"
      ref="alert"
      variant="danger"
      tabindex="-1"
      class="workspace-alert"
      >{{ auth.error }}</BaseAlert
    >
    <RouterView />
  </AppLayout>
</template>
