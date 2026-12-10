<script setup>
import AppBrand from '@/components/layout/AppBrand.vue'
import visual from '@/assets/workspace-illustration.svg'
defineProps({ embedded: Boolean })
</script>
<template>
  <div class="auth-layout" :class="{ 'auth-layout--embedded': embedded }">
    <aside class="auth-side">
      <AppBrand />
      <div class="auth-message">
        <p class="eyebrow">HỆ THỐNG QUẢN LÝ NHÂN SỰ</p>
        <h2>Con người.<br />Tổ chức.<br />Một không gian.</h2>
        <p class="auth-lead">
          Quản lý đội ngũ, thời gian làm việc và nghỉ phép trong một hệ thống dành cho công ty IT.
        </p>
        <slot name="visual"><img class="auth-visual" :src="visual" alt="" /></slot>
      </div>
      <p class="auth-foot">TEAM 21 / NO5 · WEB PROGRAMMING</p>
    </aside>
    <div class="auth-main">
      <div class="auth-form"><slot /><slot name="footer" /></div>
    </div>
  </div>
</template>
