<script setup>
import BaseIcon from './BaseIcon.vue'
defineProps({
  current: { type: Number, default: 1, validator: (v) => [1, 2, 3].includes(v) },
  steps: { type: Array, default: () => ['Nhập thông tin', 'Xác nhận thông tin', 'Hoàn tất'] },
})
</script>
<template>
  <ol class="stepper" aria-label="Các bước biểu mẫu">
    <li
      v-for="(step, index) in steps"
      :key="step"
      class="step"
      :class="{ 'is-current': current === index + 1, 'is-complete': current > index + 1 }"
      :aria-current="current === index + 1 ? 'step' : undefined"
    >
      <span class="step-index"
        ><BaseIcon v-if="current > index + 1" name="check" /><span v-else>{{
          index + 1
        }}</span></span
      ><span>{{ step }}</span>
    </li>
  </ol>
</template>
