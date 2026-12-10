<script setup>
import { ref } from 'vue'
import AppHeader from '@/components/layout/AppHeader.vue'
const menuOpen = ref(false)
</script>

<template>
  <a class="skip-link" href="#main-content">Đến nội dung chính</a>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">21</span>
        <div><strong>Team 21 HRM</strong><span>Không gian phát triển</span></div>
      </div>
      <button
        class="mobile-menu button button--secondary"
        :aria-expanded="menuOpen"
        aria-controls="foundation-nav"
        @click="menuOpen = !menuOpen"
      >
        {{ menuOpen ? 'Đóng menu' : 'Mở menu' }}
      </button>
      <nav id="foundation-nav" :class="{ 'is-open': menuOpen }" aria-label="Điều hướng Foundation">
        <p class="nav-label">DỰ ÁN</p>
        <RouterLink class="nav-link" to="/" @click="menuOpen = false"
          ><span aria-hidden="true">◫</span> Foundation</RouterLink
        >
        <a class="nav-link" href="#connection" @click="menuOpen = false"
          ><span aria-hidden="true">↔</span> Kết nối hệ thống</a
        >
        <a class="nav-link" href="#components" @click="menuOpen = false"
          ><span aria-hidden="true">⊞</span> Thành phần giao diện</a
        >
      </nav>
      <div class="sidebar-footer">
        <strong>No5 · HRM SaaS</strong><span>Nền tảng dùng chung cho 3 thành viên</span>
      </div>
    </aside>
    <div class="workspace">
      <AppHeader />
      <main id="main-content" tabindex="-1"><slot /></main>
      <footer class="app-footer">Team 21 <span>PHP · Vue · MySQL</span></footer>
    </div>
  </div>
</template>
