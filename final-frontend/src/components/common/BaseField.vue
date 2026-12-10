<script setup>
import { computed } from 'vue'
const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
  required: Boolean,
})
const describedBy = computed(
  () =>
    [props.error && `${props.id}-error`, props.hint && `${props.id}-hint`]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>
<template>
  <div class="field">
    <label :for="id"
      >{{ label }}<span v-if="required" class="required" aria-hidden="true">*</span></label
    >
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
    <slot :described-by="describedBy" :invalid="!!error" />
    <p v-if="hint" :id="`${id}-hint`" class="field-hint">{{ hint }}</p>
  </div>
</template>
