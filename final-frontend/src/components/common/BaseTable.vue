<script setup>
import BaseEmpty from './BaseEmpty.vue'
import BaseLoading from './BaseLoading.vue'
defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, required: true },
  rowKey: { type: String, default: 'id' },
  rowClass: { type: Function, default: undefined },
  caption: { type: String, required: true },
  loading: Boolean,
})
</script>

<template>
  <div class="table-scroll" role="region" :aria-label="caption" tabindex="0">
    <table :aria-busy="loading">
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
        <tr v-if="loading">
          <td :colspan="columns.length"><BaseLoading /></td>
        </tr>
        <template v-else>
          <tr v-for="(row, index) in rows" :key="row[rowKey]" :class="rowClass?.(row)">
            <slot name="row" :row="row" :index="index">
              <td v-for="column in columns" :key="column.key" :class="{ 'cell-wrap': column.wrap }">
                <slot :name="`cell-${column.key}`" :row="row">{{ row[column.key] }}</slot>
              </td>
            </slot>
          </tr>
        </template>
        <tr v-if="!loading && !rows.length">
          <td :colspan="columns.length">
            <slot name="empty"><BaseEmpty /></slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
