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
function trapFocus(event) {
  const elements = [
    ...dialog.value.querySelectorAll(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => element.getClientRects().length)
  const first = elements[0]
  const last = elements.at(-1)
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="modal"
    :aria-label="props.title"
    @cancel.prevent="close"
    @close="close"
    @keydown.tab="trapFocus"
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
