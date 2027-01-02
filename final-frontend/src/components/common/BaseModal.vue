<script setup>
import { nextTick, ref, watch, useId, onBeforeUnmount } from 'vue'
import BaseButton from './BaseButton.vue'
import BaseIcon from './BaseIcon.vue'
const props = defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  confirmText: { type: String, default: '' },
  cancelText: { type: String, default: 'Hủy' },
  danger: Boolean,
  loading: Boolean,
  hideActions: Boolean,
  variant: { type: String, default: 'dialog' },
})
const emit = defineEmits(['confirm', 'cancel'])
const headingId = useId()
const open = defineModel({ type: Boolean, default: false })
const dialog = ref(null)
let previousFocus
watch(
  open,
  async (value) => {
    await nextTick()
    if (!dialog.value) return
    if (value) {
      previousFocus = document.activeElement
      if (!dialog.value.open) dialog.value.showModal()
    } else if (dialog.value.open) {
      dialog.value.close()
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  },
  { immediate: true },
)
function close() {
  if (props.loading) return
  emit('cancel')
  open.value = false
}
function nativeClosed() {
  // close() queues its event. An earlier close may arrive after showModal().
  if (!dialog.value?.open && open.value) close()
}
onBeforeUnmount(() => {
  dialog.value?.close()
  if (previousFocus?.isConnected) previousFocus.focus()
})
function trapFocus(event) {
  const elements = [
    ...dialog.value.querySelectorAll(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => element.getClientRects().length && !element.closest('[inert]'))
  const first = elements[0]
  const last = elements.at(-1)
  if (!first) {
    event.preventDefault()
    dialog.value.focus()
    return
  }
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
    :class="{ 'modal--drawer': variant === 'drawer' }"
    :aria-labelledby="headingId"
    :aria-describedby="description ? `${headingId}-description` : undefined"
    @cancel.prevent="close"
    @close="nativeClosed"
    @keydown.tab="trapFocus"
    @click="
      (event) => {
        if (event.target === dialog) close()
      }
    "
  >
    <div class="modal-content">
      <div class="card-heading">
        <h2 :id="headingId">{{ title }}</h2>
        <BaseButton
          variant="ghost"
          icon-only
          :disabled="loading"
          aria-label="Đóng hộp thoại"
          autofocus
          @click="close"
          ><BaseIcon name="close"
        /></BaseButton>
      </div>
      <p v-if="description" :id="`${headingId}-description`" class="modal-description">
        {{ description }}
      </p>
      <slot />
      <div v-if="variant !== 'drawer' && !hideActions" class="modal-actions">
        <slot name="actions"
          ><BaseButton v-if="confirmText" variant="secondary" :disabled="loading" @click="close">{{
            cancelText
          }}</BaseButton
          ><BaseButton
            v-if="confirmText"
            :variant="danger ? 'danger' : 'primary'"
            :loading="loading"
            data-modal-confirm
            @click="emit('confirm')"
            >{{ confirmText }}</BaseButton
          ><BaseButton v-else @click="close">Đóng hộp thoại</BaseButton></slot
        >
      </div>
    </div>
  </dialog>
</template>
