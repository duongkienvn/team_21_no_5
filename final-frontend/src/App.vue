<script setup>
import { useRoute } from 'vue-router'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
const route = useRoute()
</script>
<template>
  <AuthLayout v-if="!route.matched.length"
    ><BaseLoading label="Đang kiểm tra phiên đăng nhập…"
  /></AuthLayout>
  <RouterView v-else />
</template>
