<script setup>
import { ref, watch, onMounted, onBeforeUnmount, useId } from 'vue'
import { useRoute } from 'vue-router'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppHeader from '@/components/layout/AppHeader.vue'
import BaseModal from '@/components/common/BaseModal.vue'
defineProps({
  session: { type: Object, default: null },
  menu: { type: Array, default: () => [] },
  active: { type: String, default: '' },
  title: { type: String, default: 'Foundation' },
  profileTo: { type: [String, Object], default: '' },
  logoutPending: Boolean,
})
defineEmits(['logout'])
const route = useRoute()
const menuOpen = ref(false)
const drawerId = useId()
watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false
  },
)
let media
function closeDesktop(event) {
  if (event.matches) menuOpen.value = false
}
onMounted(() => {
  media = matchMedia('(min-width: 761px)')
  media.addEventListener('change', closeDesktop)
})
onBeforeUnmount(() => media?.removeEventListener('change', closeDesktop))
</script>
<template>
  <a class="skip-link" href="#main-content">Đến nội dung chính</a>
  <div class="app-shell">
    <AppSidebar :session="session" :menu="menu" :active="active" />
    <div class="workspace">
      <AppHeader
        :session="session"
        :title="title"
        :profile-to="profileTo"
        :logout-pending="logoutPending"
        :menu-open="menuOpen"
        :drawer-id="drawerId"
        @toggle-menu="menuOpen = !menuOpen"
        @logout="$emit('logout')"
      />
      <main id="main-content" class="content" tabindex="-1"><slot /></main>
      <footer class="app-footer"><span>Team 21 · No5 HRM</span><span>Quiet Workspace</span></footer>
    </div>
  </div>
  <BaseModal :id="drawerId" v-model="menuOpen" title="Điều hướng workspace" variant="drawer"
    ><AppSidebar :session="session" :menu="menu" :active="active" @navigate="menuOpen = false"
  /></BaseModal>
</template>
