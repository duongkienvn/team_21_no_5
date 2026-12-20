<script setup>
import { computed, ref, useId, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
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
  logoutPending: Boolean,
})
const emit = defineEmits(['toggle-menu', 'logout'])
const open = ref(false)
const account = ref(null)
const trigger = ref(null)
const dropdownId = useId()
const triggerId = useId()
const route = useRoute()
watch(
  () => route.fullPath,
  () => {
    open.value = false
  },
)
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
function menuItems() {
  return [...account.value.querySelectorAll('[role="menuitem"]:not(:disabled)')]
}
async function showMenu(last = false) {
  if (props.logoutPending) return
  open.value = true
  await nextTick()
  const items = menuItems()
  ;(last ? items.at(-1) : items[0])?.focus()
}
function toggleMenu() {
  if (open.value) open.value = false
  else showMenu()
}
function menuKeys(event) {
  if (event.key === 'Tab') {
    open.value = false
    trigger.value?.focus()
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const items = menuItems(),
    index = items.indexOf(document.activeElement)
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[next]?.focus()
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
    <div
      v-if="role"
      ref="account"
      class="account"
      @focusout="
        (event) => {
          if (!account?.contains(event.relatedTarget)) open = false
        }
      "
    >
      <button
        :id="triggerId"
        ref="trigger"
        type="button"
        class="account-trigger"
        data-account-trigger
        :aria-expanded="open"
        :aria-controls="dropdownId"
        aria-haspopup="menu"
        :disabled="logoutPending"
        @click="toggleMenu"
        @keydown.down.prevent="showMenu()"
        @keydown.up.prevent="showMenu(true)"
      >
        <BaseAvatar
          :src="role === 'admin' ? '' : session.avatar"
          :fallback-src="session.avatarFallback"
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
      <div v-if="open" class="account-dropdown">
        <p :id="`${dropdownId}-metadata`">
          {{
            role === 'employee'
              ? `${session.employeeCode || ''} · ${session.companyName || ''}`
              : `Đăng nhập: ${session.lastLogin || '—'}`
          }}
          <span v-if="role === 'employee'" class="account-login-time"
            >Đăng nhập: {{ session.lastLogin || '—' }}</span
          >
        </p>
        <div
          :id="dropdownId"
          role="menu"
          :aria-labelledby="triggerId"
          :aria-describedby="`${dropdownId}-metadata`"
          @keydown="menuKeys"
        >
          <component
            :is="profileTo ? 'RouterLink' : 'button'"
            v-if="role !== 'admin'"
            v-bind="profileTo ? { to: profileTo } : { type: 'button', 'aria-disabled': true }"
            data-profile-link
            role="menuitem"
            tabindex="-1"
            @click="
              (event) => {
                if (profileTo) open = false
                else event.preventDefault()
              }
            "
            ><BaseIcon name="user" /><span
              >{{ role === 'hr' ? 'My Profile' : 'Hồ sơ của tôi'
              }}<small v-if="!profileTo" class="profile-unavailable">Chưa khả dụng</small></span
            ></component
          ><button
            type="button"
            data-logout
            role="menuitem"
            tabindex="-1"
            :disabled="logoutPending"
            @click="logout"
          >
            <BaseIcon name="logout" />Đăng xuất
          </button>
        </div>
      </div>
    </div>
    <slot v-else name="status"><BaseBadge variant="info">Phase 0.1</BaseBadge></slot>
  </header>
</template>
