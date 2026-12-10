<script setup>
defineProps({ label: { type: String, default: 'Đang tải dữ liệu…' }, skeleton: Boolean })
</script>

<template>
  <div
    class="loading-state"
    :class="{ 'loading-state--skeleton': skeleton }"
    role="status"
    aria-busy="true"
  >
    <div v-if="skeleton" class="skeleton" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
    <span v-else class="spinner" aria-hidden="true"></span><span>{{ label }}</span>
  </div>
</template>
