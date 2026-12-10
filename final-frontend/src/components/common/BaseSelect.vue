<script setup>
import BaseField from './BaseField.vue'
defineOptions({ inheritAttrs: false })
defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  options: { type: Array, required: true },
  error: { type: String, default: '' },
  hint: { type: String, default: '' },
  required: Boolean,
})
const model = defineModel({ type: [String, Number], default: '' })
</script>

<template>
  <BaseField :id="id" :label="label" :error="error" :hint="hint" :required="required">
    <template #default="{ describedBy, invalid }">
      <select
        :id="id"
        v-model="model"
        v-bind="$attrs"
        class="control"
        :required="required"
        :aria-invalid="invalid"
        :aria-describedby="describedBy"
      >
        <option
          v-for="option in options"
          :key="option.value"
          :value="option.value"
          :disabled="option.disabled"
        >
          {{ option.label }}
        </option>
      </select>
    </template>
  </BaseField>
</template>
