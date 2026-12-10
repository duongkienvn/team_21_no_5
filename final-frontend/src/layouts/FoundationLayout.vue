<script setup>
import AppLayout from './AppLayout.vue'
const menu = [
  { id: 'foundation', label: 'Foundation', icon: 'grid', to: '/foundation' },
  { id: 'connection', label: 'Kết nối hệ thống', icon: 'connection', href: '#connection' },
  { id: 'components', label: 'Thành phần chung', icon: 'layers', href: '#components' },
  { id: 'forms', label: 'Biểu mẫu & trạng thái', icon: 'image', href: '#forms' },
]
</script>
<template>
  <AppLayout :menu="menu" active="foundation" title="Foundation"><slot /></AppLayout>
</template>
