<script setup>
import { computed } from 'vue'
defineOptions({ inheritAttrs: false })
const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  type: { type: String, default: 'checkbox', validator: (v) => ['checkbox', 'radio'].includes(v) },
  value: { type: [String, Number, Boolean], default: true },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
})
const model = defineModel({ type: [Boolean, String, Number, Array], default: false })
const describedBy = computed(
  () =>
    [props.error && `${props.id}-error`, props.hint && `${props.id}-hint`]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>
<template>
  <div class="choice-field">
    <label class="choice" :for="id"
      ><input
        :id="id"
        v-model="model"
        :type="type"
        :value="value"
        v-bind="$attrs"
        :aria-invalid="!!error"
        :aria-describedby="describedBy"
      /><span>{{ label }}</span></label
    >
    <p v-if="error" :id="`${id}-error`" class="field-error">{{ error }}</p>
    <p v-if="hint" :id="`${id}-hint`" class="field-hint">{{ hint }}</p>
  </div>
</template>
