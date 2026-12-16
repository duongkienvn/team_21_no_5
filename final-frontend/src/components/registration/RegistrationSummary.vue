<script setup>
import BaseAvatar from '@/components/common/BaseAvatar.vue'
defineProps({ details: { type: Object, required: true }, preview: { type: String, default: '' } })
const fields = [
  { key: 'company_name', label: 'Tên công ty' },
  { key: 'company_code', label: 'Mã công ty' },
  { key: 'email', label: 'Email' },
  { key: 'name', label: 'Tên hiển thị' },
]
</script>

<template>
  <dl class="registration-summary">
    <template v-for="field in fields" :key="field.key"
      ><dt>{{ field.label }}</dt>
      <dd>{{ details[field.key] }}</dd></template
    >
    <dt>Mật khẩu</dt>
    <dd aria-label="Mật khẩu đã được che">••••••••</dd>
    <dt>Nhập lại mật khẩu</dt>
    <dd aria-label="Mật khẩu nhập lại đã được che">••••••••</dd>
    <dt>Avatar</dt>
    <dd>
      <BaseAvatar
        v-if="preview"
        :src="preview"
        :size="64"
        alt="Ảnh đại diện đã chọn"
        preview
      /><span v-else>Không chọn ảnh</span>
    </dd>
  </dl>
</template>

<style scoped>
.registration-summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  margin-block: var(--space-6);
}
.registration-summary dt {
  color: var(--muted);
  font-size: var(--font-helper);
}
.registration-summary dd {
  margin: 0 0 var(--space-3);
  overflow-wrap: anywhere;
  font-weight: 600;
}
</style>
