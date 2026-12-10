<script setup>
defineProps({
  title: { type: String, default: 'Chưa có dữ liệu' },
  description: { type: String, default: '' },
})
</script>

<template>
  <div class="empty-state" role="status">
    <span aria-hidden="true">—</span><strong>{{ title }}</strong>
    <p v-if="description">{{ description }}</p>
    <slot />
  </div>
</template>
