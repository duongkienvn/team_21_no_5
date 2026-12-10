<script setup>
defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  flush: Boolean,
})
</script>

<template>
  <section class="card" :class="{ 'card--flush': flush }">
    <div v-if="title || description || $slots.actions" class="card-heading">
      <div>
        <h2>{{ title }}</h2>
        <p v-if="description">{{ description }}</p>
      </div>
      <slot name="actions" />
    </div>
    <div class="card-body"><slot /></div>
  </section>
</template>
