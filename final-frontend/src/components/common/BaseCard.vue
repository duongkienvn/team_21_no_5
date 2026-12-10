<script setup>
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  flush: Boolean,
})
</script>

<template>
  <section class="card" :class="{ 'card--flush': flush }">
    <div class="card-heading">
      <div>
        <h2>{{ title }}</h2>
        <p v-if="description">{{ description }}</p>
      </div>
      <slot name="actions" />
    </div>
    <div class="card-body"><slot /></div>
  </section>
</template>
