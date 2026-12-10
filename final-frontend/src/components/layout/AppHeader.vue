<script setup>
import { computed, ref, useId, onMounted, onBeforeUnmount } from 'vue'
import BaseBadge from '@/components/common/BaseBadge.vue'
import BaseAvatar from '@/components/common/BaseAvatar.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
const props = defineProps({
  session: { type: Object, default: null },
  title: { type: String, default: 'Foundation' },
  profileTo: { type: [String, Object], default: '' },
  menuOpen: Boolean,
  drawerId: { type: String, default: '' },
})
const emit = defineEmits(['toggle-menu', 'logout'])
const open = ref(false)
const account = ref(null)
const trigger = ref(null)
const dropdownId = useId()
const role = computed(() =>
  ['admin', 'hr', 'employee'].includes(props.session?.role) ? props.session.role : null,
)
const context = computed(
  () =>
    ({ admin: 'Quản trị hệ thống', hr: 'Không gian HR', employee: 'Không gian cá nhân' })[
      role.value
    ] || 'Không gian phát triển',
)
function outside(event) {
  if (!account.value?.contains(event.target)) open.value = false
}
function escape(event) {
  if (event.key === 'Escape' && open.value) {
    open.value = false
    trigger.value?.focus()
  }
}
function logout() {
  open.value = false
  emit('logout')
}
onMounted(() => {
  document.addEventListener('pointerdown', outside)
  document.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', escape)
})
</script>

<template>
  <header class="app-header">
    <div class="crumb">
      <BaseButton
        class="mobile-menu"
        variant="secondary"
        icon-only
        :aria-expanded="menuOpen"
        :aria-controls="drawerId || undefined"
        aria-label="Mở menu"
        @click="emit('toggle-menu')"
        ><BaseIcon name="menu" /></BaseButton
      ><span class="crumb-context">{{ context }}</span
      ><BaseIcon name="chevron" /><strong>{{ title }}</strong>
    </div>
    <div v-if="role" ref="account" class="account">
      <button
        ref="trigger"
        class="account-trigger"
        data-account-trigger
        :aria-expanded="open"
        :aria-controls="dropdownId"
        @click="open = !open"
      >
        <BaseAvatar
          :src="role === 'admin' ? '' : session.avatar"
          :alt="`Ảnh đại diện ${session.name || ''}`"
        /><span class="user-name"
          >{{ session.name
          }}<span class="user-role">{{
            role === 'admin'
              ? 'System Admin'
              : role === 'hr'
                ? `HR · ${session.companyName || ''}`
                : 'Nhân viên'
          }}</span></span
        ><BaseIcon name="down" />
      </button>
      <div v-if="open" :id="dropdownId" class="account-dropdown">
        <p>
          {{
            role === 'employee'
              ? `${session.employeeCode || ''} · ${session.companyName || ''}`
              : `Đăng nhập: ${session.lastLogin || '—'}`
          }}
        </p>
        <RouterLink
          v-if="role !== 'admin' && profileTo"
          :to="profileTo"
          data-profile-link
          @click="open = false"
          ><BaseIcon name="user" />{{ role === 'hr' ? 'My Profile' : 'Hồ sơ của tôi' }}</RouterLink
        ><button data-logout @click="logout"><BaseIcon name="logout" />Đăng xuất</button>
      </div>
    </div>
    <slot v-else name="status"><BaseBadge variant="info">Phase 0.1</BaseBadge></slot>
  </header>
</template>
