<script setup>
import { computed } from 'vue'
import BaseButton from './BaseButton.vue'
import BaseIcon from './BaseIcon.vue'
const props = defineProps({
  page: { type: Number, required: true },
  perPage: { type: Number, required: true },
  total: { type: Number, required: true },
  itemLabel: { type: String, default: 'mục' },
  pageSizes: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:page', 'update:perPage', 'change'])
const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.perPage)))
function changePage(page) {
  emit('update:page', page)
  emit('change', { page, perPage: props.perPage })
}
function changeSize(event) {
  const perPage = Number(event.target.value)
  emit('update:perPage', perPage)
  emit('update:page', 1)
  emit('change', { page: 1, perPage })
}
</script>

<template>
  <nav class="pagination" aria-label="Phân trang">
    <span>{{ total }} {{ itemLabel }} · Trang {{ page }} / {{ totalPages }}</span>
    <div class="pager-controls">
      <label v-if="pageSizes.length" class="page-size"
        >Dòng / trang
        <select :value="perPage" @change="changeSize">
          <option v-for="size in pageSizes" :key="size" :value="size">{{ size }}</option>
        </select></label
      >
      <BaseButton
        variant="secondary"
        size="sm"
        icon-only
        :disabled="page <= 1"
        aria-label="Trang trước"
        @click="changePage(page - 1)"
        ><BaseIcon name="back"
      /></BaseButton>
      <span class="page-number" aria-current="page" :aria-label="`Trang ${page}`">{{ page }}</span>
      <BaseButton
        variant="secondary"
        size="sm"
        icon-only
        :disabled="page >= totalPages"
        aria-label="Trang sau"
        @click="changePage(page + 1)"
        ><BaseIcon name="arrow"
      /></BaseButton>
    </div>
  </nav>
</template>
