<script setup>
import { computed } from 'vue'
import BaseIcon from './BaseIcon.vue'
const props = defineProps({
  variant: { type: String, default: 'info' },
  title: { type: String, default: '' },
})
const tone = computed(() => (props.variant === 'error' ? 'danger' : props.variant))
</script>

<template>
  <div class="alert" :class="`alert--${tone}`" :role="tone === 'danger' ? 'alert' : 'status'">
    <BaseIcon :name="tone === 'success' ? 'check' : tone === 'warning' ? 'warning' : 'info'" />
    <div>
      <strong v-if="title" class="alert-title">{{ title }}</strong><slot />
    </div>
  </div>
</template>
