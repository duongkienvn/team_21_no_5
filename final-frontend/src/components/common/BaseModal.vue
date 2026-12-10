<script setup>
import { nextTick, ref, watch } from 'vue'
import BaseButton from './BaseButton.vue'
const props = defineProps({ title: { type: String, required: true } })
const open = defineModel({ type: Boolean, default: false })
const dialog = ref(null)
let previousFocus
watch(
  open,
  async (value) => {
    await nextTick()
    if (value) {
      previousFocus = document.activeElement
      dialog.value.showModal()
    } else if (dialog.value.open) {
      dialog.value.close()
      previousFocus?.focus()
    }
  },
  { immediate: true },
)
function close() {
  open.value = false
}
</script>

<template>
  <dialog
    ref="dialog"
    class="modal"
    :aria-label="props.title"
    @cancel.prevent="close"
    @close="close"
    @click="
      (event) => {
        if (event.target === dialog) close()
      }
    "
  >
    <div class="modal-content">
      <div class="card-heading">
        <h2>{{ title }}</h2>
        <BaseButton variant="secondary" aria-label="Đóng hộp thoại" autofocus @click="close"
          >×</BaseButton
        >
      </div>
      <slot />
      <div class="modal-actions">
        <slot name="actions"><BaseButton @click="close">Đóng hộp thoại</BaseButton></slot>
      </div>
    </div>
  </dialog>
</template>
