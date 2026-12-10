<script setup>
import BaseEmpty from './BaseEmpty.vue'
defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, required: true },
  rowKey: { type: String, default: 'id' },
  caption: { type: String, required: true },
})
</script>

<template>
  <div class="table-scroll" role="region" :aria-label="caption" tabindex="0">
    <table>
      <caption class="sr-only">
        {{
          caption
        }}
      </caption>
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.key" scope="col">{{ column.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row[rowKey]">
          <td v-for="column in columns" :key="column.key">
            <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="columns.length">
            <slot name="empty"><BaseEmpty /></slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
