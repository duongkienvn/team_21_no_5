<script setup>
import { computed } from 'vue'
import BaseButton from './BaseButton.vue'
const props = defineProps({
  page: { type: Number, required: true },
  perPage: { type: Number, required: true },
  total: { type: Number, required: true },
})
defineEmits(['update:page'])
const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.perPage)))
</script>

<template>
  <nav class="pagination" aria-label="Phân trang">
    <span>{{ total }} mục · Trang {{ page }} / {{ totalPages }}</span>
    <div class="flex gap-2">
      <BaseButton
        variant="secondary"
        :disabled="page <= 1"
        aria-label="Trang trước"
        @click="$emit('update:page', page - 1)"
        >← Trước</BaseButton
      >
      <BaseButton
        variant="secondary"
        :disabled="page >= totalPages"
        aria-label="Trang sau"
        @click="$emit('update:page', page + 1)"
        >Sau →</BaseButton
      >
    </div>
  </nav>
</template>
