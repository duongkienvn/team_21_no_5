<script setup>
import { onMounted, ref } from 'vue'
import BaseCard from '@/components/common/BaseCard.vue'
const colors = ref([
  { name: 'Primary', token: 'primary' },
  { name: 'Sidebar', token: 'sidebar' },
  { name: 'Ink', token: 'ink' },
  { name: 'Background', token: 'bg' },
  { name: 'Border', token: 'line' },
  { name: 'Success', token: 'success' },
  { name: 'Warning', token: 'warning' },
  { name: 'Danger', token: 'danger' },
  { name: 'Muted', token: 'muted' },
  { name: 'Surface', token: 'surface' },
])
onMounted(() => {
  const css = getComputedStyle(document.documentElement)
  colors.value = colors.value.map((color) => ({
    ...color,
    value: css.getPropertyValue(`--${color.token}`).trim(),
  }))
})
</script>
<template>
  <BaseCard
    title="01 · Màu sắc"
    description="Quiet Workspace · Nguồn màu dùng chung cho toàn bộ giao diện."
    ><div class="swatches">
      <div v-for="color in colors" :key="color.token" class="swatch">
        <div class="swatch-color" :style="{ '--swatch-color': `var(--${color.token})` }"></div>
        <div class="swatch-label">
          <strong>{{ color.name }}</strong><span>{{ color.value }}</span>
        </div>
      </div>
    </div></BaseCard
  >
</template>
