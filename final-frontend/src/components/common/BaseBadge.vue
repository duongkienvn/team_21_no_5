<script setup>
defineProps({ variant: { type: String, default: 'neutral' } })
</script>

<template>
  <span class="badge" :class="`badge--${variant === 'error' ? 'danger' : variant}`"><slot /></span>
</template>
