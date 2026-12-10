<script setup>
import { computed } from 'vue'
import AppBrand from './AppBrand.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
const props = defineProps({
  session: { type: Object, default: null },
  menu: { type: Array, default: () => [] },
  active: { type: String, default: '' },
})
defineEmits(['navigate'])
const role = computed(() =>
  ['admin', 'hr', 'employee'].includes(props.session?.role) ? props.session.role : null,
)
const items = computed(() =>
  props.menu.filter(
    (item) =>
      (item.to || item.href || item.unavailable) &&
      (!item.roles || item.roles.includes(role.value)),
  ),
)
const label = computed(
  () =>
    ({ admin: 'QUẢN TRỊ', hr: 'QUẢN LÝ NHÂN SỰ', employee: 'CÁ NHÂN' })[role.value] ||
    'NỀN TẢNG DỰ ÁN',
)
</script>
<template>
  <aside class="sidebar">
    <AppBrand />
    <div class="tenant">
      <span class="tenant-symbol"
        ><BaseIcon :name="role === 'admin' ? 'shield' : role ? 'building' : 'layers'"
      /></span>
      <div>
        <strong>{{
          role === 'admin' ? 'Quản trị hệ thống' : session?.companyName || 'Team 21 · No5'
        }}</strong><small>{{
          role === 'admin'
            ? 'System Admin'
            : role === 'hr'
              ? 'Không gian HR'
              : role === 'employee'
                ? `${session.employeeCode || ''} · Nhân viên`
                : 'UI Foundation'
        }}</small>
      </div>
    </div>
    <nav aria-label="Điều hướng workspace">
      <p class="nav-label">{{ label }}</p>
      <component
        :is="item.to ? 'RouterLink' : item.href ? 'a' : 'span'"
        v-for="item in items"
        :key="item.id || item.label"
        v-bind="item.to ? { to: item.to } : item.href ? { href: item.href } : {}"
        class="nav-link"
        :class="{ 'is-active': active === (item.id || item.label) }"
        :aria-current="active === (item.id || item.label) ? 'page' : undefined"
        :aria-disabled="item.unavailable || undefined"
        :data-nav-id="item.id"
        @click="$emit('navigate')"
        ><BaseIcon :name="item.icon || 'grid'" /><span
          >{{ item.label
          }}<small v-if="item.unavailable" class="nav-unavailable">Chưa khả dụng</small></span
        ></component
      >
    </nav>
    <div class="sidebar-footer">Team 21 · HRM<span>Quiet Workspace</span></div>
  </aside>
</template>
