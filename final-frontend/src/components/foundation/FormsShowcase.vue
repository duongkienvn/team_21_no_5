<script setup>
import { ref } from 'vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTextarea from '@/components/common/BaseTextarea.vue'
import BaseChoice from '@/components/common/BaseChoice.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
const message = ref('Thông báo minh họa giao diện.')
const variant = ref('info')
const note = ref('')
const selected = ref(['components'])
const density = ref('normal')
const options = [
  { value: 'info', label: 'Thông tin' },
  { value: 'success', label: 'Thành công' },
  { value: 'warning', label: 'Cảnh báo' },
  { value: 'danger', label: 'Lỗi' },
]
</script>
<template>
  <BaseCard
    id="forms"
    title="04 · Biểu mẫu & validation"
    description="Ví dụ UI · Không gửi hoặc lưu dữ liệu nghiệp vụ."
  >
    <div class="sandbox">
      <BaseInput
        id="sample-message"
        v-model="message"
        label="Nội dung thông báo"
        required
        maxlength="150"
        hint="Xóa nội dung để kiểm tra trạng thái lỗi tại trường."
        :error="message.trim() ? '' : 'Hãy nhập nội dung thông báo.'"
      />
      <BaseSelect
        id="sample-variant"
        v-model="variant"
        label="Loại thông báo"
        :options="options"
        required
      />
      <BaseAlert :variant="variant" title="Thông báo minh họa">{{
        message.trim() || 'Chưa có nội dung thông báo.'
      }}</BaseAlert>
      <div class="form-grid">
        <BaseInput
          id="sample-disabled"
          label="Disabled"
          model-value="Trường bị vô hiệu hóa"
          disabled
        /><BaseInput
          id="sample-readonly"
          label="Readonly"
          model-value="Nội dung chỉ đọc"
          readonly
        />
      </div>
      <BaseTextarea
        id="sample-note"
        v-model="note"
        label="Ghi chú giao diện"
        hint="Textarea có thể thay đổi chiều cao."
        placeholder="Nhập ghi chú để thử component…"
        maxlength="300"
        rows="2"
      />
      <fieldset>
        <legend>Checkbox · Chọn nhiều</legend>
        <div class="sample-row">
          <BaseChoice
            id="choice-components"
            v-model="selected"
            value="components"
            label="Component"
          /><BaseChoice
            id="choice-layout"
            v-model="selected"
            value="layout"
            label="Layout"
          /><BaseChoice id="choice-disabled" label="Disabled" disabled />
        </div>
      </fieldset>
      <fieldset>
        <legend>Radio · Chọn một</legend>
        <div class="sample-row">
          <BaseChoice
            id="radio-normal"
            v-model="density"
            type="radio"
            name="sample-density"
            value="normal"
            label="Mặc định"
          /><BaseChoice
            id="radio-compact"
            v-model="density"
            type="radio"
            name="sample-density"
            value="compact"
            label="Gọn"
          />
        </div>
      </fieldset>
    </div>
  </BaseCard>
</template>
