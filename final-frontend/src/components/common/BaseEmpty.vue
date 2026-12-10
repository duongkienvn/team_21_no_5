<script setup>
import BaseIcon from './BaseIcon.vue'
defineProps({
  title: { type: String, default: 'Chưa có dữ liệu' },
  description: { type: String, default: '' },
})
</script>

<template>
  <div class="empty-state" role="status">
    <BaseIcon name="search" /><strong>{{ title }}</strong>
    <p v-if="description">{{ description }}</p>
    <slot />
  </div>
</template>
