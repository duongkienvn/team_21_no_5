<script setup>
import { ref } from 'vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseStepper from '@/components/common/BaseStepper.vue'
import BaseAvatar from '@/components/common/BaseAvatar.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import AuthLayout from '@/layouts/AuthLayout.vue'
const current = ref(1)
const authOpen = ref(false)
</script>
<template>
  <BaseCard
    class="full-width"
    title="06 · Patterns dùng chung"
    description="Khung trình bày cho phase sau · Chưa có xác thực hoặc luồng ghi dữ liệu."
  >
    <div class="stack">
      <BaseStepper :current="current" />
      <div class="pattern-tools">
        <BaseSelect
          id="sample-step"
          v-model="current"
          label="Bước minh họa"
          :options="[
            { value: 1, label: '1 · Nhập thông tin' },
            { value: 2, label: '2 · Xác nhận thông tin' },
            { value: 3, label: '3 · Hoàn tất' },
          ]"
        />
        <div class="sample-row">
          <BaseAvatar alt="Avatar mặc định" /><BaseAvatar
            src="/favicon.svg"
            alt="Biểu tượng HRM minh họa"
            :size="40"
            preview
          /><span class="helper">Bấm ảnh để xem ảnh gốc.</span>
        </div>
        <BaseButton variant="secondary" @click="authOpen = true">Xem Auth Layout</BaseButton>
      </div>
    </div>
    <BaseModal v-model="authOpen" title="Auth Layout · Bản xem bố cục" class="modal--wide"
      ><AuthLayout embedded
        ><div class="stack">
          <h3>Nội dung xác thực</h3>
          <p class="muted">
            Slot dành cho các màn hình tài khoản ở phase sau. Bản xem này chỉ minh họa bố cục.
          </p>
          <BaseButton variant="secondary" @click="authOpen = false">Đóng bản xem</BaseButton>
        </div></AuthLayout
      ></BaseModal
    >
  </BaseCard>
</template>
