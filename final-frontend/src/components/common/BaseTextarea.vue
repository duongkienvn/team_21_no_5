<script setup>
import BaseField from './BaseField.vue'
defineOptions({ inheritAttrs: false })
defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
  required: Boolean,
})
const model = defineModel({ type: String, default: '' })
</script>
<template>
  <BaseField :id="id" :label="label" :hint="hint" :error="error" :required="required">
    <template #default="{ describedBy, invalid }">
      <textarea
        :id="id"
        v-model="model"
        v-bind="$attrs"
        class="control"
        :required="required"
        :aria-invalid="invalid"
        :aria-describedby="describedBy"
      />
    </template>
  </BaseField>
</template>
