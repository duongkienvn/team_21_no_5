<script setup>
import { computed, ref, watch } from 'vue'
import BaseIcon from './BaseIcon.vue'
import BaseModal from './BaseModal.vue'
const props = defineProps({
  src: { type: String, default: '' },
  fallbackSrc: { type: String, default: '' },
  alt: { type: String, default: 'Ảnh đại diện' },
  initials: { type: String, default: '' },
  size: { type: Number, default: 32 },
  preview: Boolean,
})
const failed = ref(false)
const useFallback = ref(false)
const open = ref(false)
const currentSrc = computed(() => (useFallback.value ? props.fallbackSrc : props.src))
function imageFailed() {
  if (!useFallback.value && props.fallbackSrc) useFallback.value = true
  else failed.value = true
}
watch(
  () => [props.src, props.fallbackSrc],
  () => {
    failed.value = false
    useFallback.value = false
    open.value = false
  },
)
</script>
<template>
  <component
    :is="preview && src && !failed ? 'button' : 'span'"
    class="avatar"
    :style="{ '--avatar-size': `${size}px` }"
    :type="preview && src && !failed ? 'button' : undefined"
    :aria-label="preview && src && !failed ? `Xem ảnh gốc: ${alt}` : undefined"
    @click="preview && src && !failed && (open = true)"
  >
    <img v-if="src && !failed" :src="currentSrc" :alt="alt" @error="imageFailed" />
    <span v-else-if="initials" :aria-label="alt">{{ initials }}</span>
    <BaseIcon v-else name="user" /><span v-if="!src || failed" class="sr-only">{{ alt }}</span>
  </component>
  <BaseModal v-if="preview && src" v-model="open" title="Xem ảnh gốc"
    ><img v-if="open" class="image-preview" :src="currentSrc" :alt="alt"
  /></BaseModal>
</template>
