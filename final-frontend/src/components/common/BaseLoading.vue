<script setup>
defineProps({ label: { type: String, default: 'Đang tải dữ liệu…' } })
</script>

<template>
  <div class="loading-state" role="status" aria-busy="true">
    <span class="spinner" aria-hidden="true"></span>{{ label }}
  </div>
</template>
