<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseChoice from '@/components/common/BaseChoice.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseStepper from '@/components/common/BaseStepper.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { companySettingsServiceKey, useCompanySettings } from '../composables/company-settings.js'
import { companySettingsService } from '../services/company-settings.js'
import { useAuthStore } from '../stores/auth.js'

const service = inject(companySettingsServiceKey, companySettingsService)
const auth = useAuthStore()
const session = computed(() =>
  auth.role === 'hr' && auth.company
    ? `${auth.identity.id}:${auth.company.id}:${auth.csrfToken}:${auth.invalidationVersion}`
    : null,
)
const times = [
  { key: 'work_start', label: 'Giờ bắt đầu làm', required: true },
  { key: 'work_end', label: 'Giờ kết thúc', required: true },
  { key: 'break_start', label: 'Nghỉ trưa từ' },
  { key: 'break_end', label: 'Nghỉ trưa đến' },
]
const numbers = [
  {
    key: 'late_grace_minutes',
    label: 'Số phút cho phép đi muộn',
    max: 60,
    step: 1,
    hint: '0–60 phút',
  },
  {
    key: 'annual_leave_days',
    label: 'Số ngày phép năm mặc định',
    max: 30,
    step: 0.5,
    hint: '0–30 ngày, theo bước nửa ngày',
  },
]
const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật']
const labels = [
  { key: 'code', label: 'Mã công ty' },
  { key: 'name', label: 'Tên công ty' },
  ...times,
  { key: 'work_days', label: 'Ngày làm việc' },
  ...numbers,
]
const numberFormat = new Intl.NumberFormat('vi-VN')
const {
  step,
  operation,
  draft,
  review,
  errors,
  notice,
  alert,
  blocked,
  loginReason,
  uncertain,
  load,
  confirm,
  edit,
  save,
  checkSaved,
} = useCompanySettings({
  service,
  sessionKey: () => session.value,
  onSaved: ({ name }) => {
    auth.company.name = name
  },
})
const actionArea = ref(null)
const heading = ref(null)
const alertBox = ref(null)

function display(key) {
  if (key === 'code') return draft.value.code
  const value = review.value[key]
  if (key === 'work_days') return value.map((day) => weekdays[day - 1]).join(', ')
  if (key === 'late_grace_minutes') return `${value} phút`
  if (key === 'annual_leave_days') return `${numberFormat.format(value)} ngày`
  return value ?? 'Không có giờ nghỉ'
}

async function focusFeedback() {
  await nextTick()
  const invalid = actionArea.value?.querySelector('[aria-invalid="true"]')
  const target = invalid || alertBox.value?.$el || heading.value
  target?.focus()
}

async function act(action) {
  const owner = session.value
  if ((await action()) && session.value === owner) await focusFeedback()
}

async function clearBreak() {
  draft.value.break_start = draft.value.break_end = ''
  delete errors.value.break_start
  delete errors.value.break_end
  await nextTick()
  actionArea.value?.querySelector('#company-break_start')?.focus()
}

watch(alert, (message) => {
  if (message && !draft.value) focusFeedback()
})
</script>

<template>
  <PageHeader eyebrow="Công ty" title="Cấu hình công ty" />
  <div class="stack company-settings">
    <BaseStepper :current="step" :steps="['Nhập thông tin', 'Xác nhận', 'Hoàn tất']" />

    <BaseAlert v-if="alert" ref="alertBox" variant="danger" tabindex="-1">
      {{ alert }}
      <RouterLink v-if="loginReason" :to="{ name: 'login', query: { reason: loginReason } }">
        Về trang đăng nhập
      </RouterLink>
    </BaseAlert>
    <BaseAlert v-else-if="notice" ref="alertBox" tabindex="-1">{{ notice }}</BaseAlert>

    <template v-if="!draft">
      <BaseCard v-if="!blocked && session">
        <BaseLoading v-if="operation === 'load'" label="Đang tải cấu hình công ty…" />
        <BaseButton v-else variant="secondary" @click="act(load)">Tải lại cấu hình</BaseButton>
      </BaseCard>
    </template>

    <BaseCard v-else-if="step === 1">
      <form
        ref="actionArea"
        class="stack"
        novalidate
        :aria-busy="!!operation"
        @submit.prevent="act(confirm)"
      >
        <h2 ref="heading" class="company-step-title" tabindex="-1">Nhập thông tin</h2>
        <div class="form-grid">
          <BaseInput id="company-code" :model-value="draft.code" label="Mã công ty" readonly />
          <BaseInput
            id="company-name"
            v-model="draft.name"
            label="Tên công ty"
            required
            :error="errors.name"
            :disabled="!!operation || blocked"
          />
        </div>

        <fieldset class="company-section stack" :disabled="!!operation || blocked">
          <legend>Giờ làm việc</legend>
          <div class="form-grid">
            <BaseInput
              v-for="field in times"
              :id="`company-${field.key}`"
              :key="field.key"
              v-model="draft[field.key]"
              :label="field.label"
              :required="field.required"
              :error="errors[field.key]"
              type="time"
            />
          </div>
          <div class="sample-row">
            <BaseButton
              v-if="draft.break_start || draft.break_end"
              variant="secondary"
              size="sm"
              @click="clearBreak"
            >
              Bỏ giờ nghỉ trưa
            </BaseButton>
            <p class="field-hint">Để trống cả hai ô nếu không có giờ nghỉ trưa.</p>
          </div>
        </fieldset>

        <fieldset
          class="company-section stack"
          :disabled="!!operation || blocked"
          :aria-invalid="errors.work_days ? true : undefined"
          :aria-describedby="errors.work_days ? 'company-days-error' : undefined"
          tabindex="-1"
        >
          <legend>Ngày làm việc <span class="required" aria-hidden="true">*</span></legend>
          <p v-if="errors.work_days" id="company-days-error" class="field-error">
            {{ errors.work_days }}
          </p>
          <div class="company-weekdays">
            <BaseChoice
              v-for="(day, index) in weekdays"
              :id="`company-day-${index + 1}`"
              :key="day"
              v-model="draft.work_days"
              :label="day"
              :value="index + 1"
            />
          </div>
        </fieldset>

        <fieldset class="company-section form-grid" :disabled="!!operation || blocked">
          <legend>Chấm công và phép năm</legend>
          <BaseInput
            v-for="field in numbers"
            :id="`company-${field.key}`"
            :key="field.key"
            v-model="draft[field.key]"
            :label="field.label"
            :hint="field.hint"
            :error="errors[field.key]"
            type="number"
            min="0"
            :max="field.max"
            :step="field.step"
            required
          />
        </fieldset>
        <BaseAlert>
          Giờ làm mới áp dụng cho các lần chấm công từ thời điểm lưu. Phép năm mặc định áp dụng khi
          tạo nhân viên mới.
        </BaseAlert>

        <div class="sample-row company-actions">
          <BaseButton type="submit" :loading="operation === 'validate'" :disabled="blocked">
            {{ operation === 'validate' ? 'Đang kiểm tra…' : 'Xác nhận' }}
          </BaseButton>
        </div>
      </form>
    </BaseCard>

    <BaseCard v-else-if="step === 2" :aria-busy="!!operation">
      <div class="stack">
        <h2 ref="heading" class="company-step-title" tabindex="-1">Xác nhận thông tin</h2>
        <dl class="form-grid company-summary">
          <div v-for="field in labels" :key="field.key">
            <dt>{{ field.label }}</dt>
            <dd>{{ display(field.key) }}</dd>
          </div>
        </dl>
        <div class="sample-row company-actions">
          <BaseButton
            v-if="uncertain"
            variant="secondary"
            :loading="operation === 'check'"
            :disabled="blocked"
            @click="act(checkSaved)"
          >
            Kiểm tra cấu hình đã lưu
          </BaseButton>
          <template v-else>
            <BaseButton variant="secondary" :disabled="!!operation || blocked" @click="act(edit)"
              >Sửa lại</BaseButton
            >
            <BaseButton :loading="operation === 'save'" :disabled="blocked" @click="act(save)">
              {{ operation === 'save' ? 'Đang cập nhật…' : 'Cập nhật' }}
            </BaseButton>
          </template>
        </div>
      </div>
    </BaseCard>

    <BaseCard v-else>
      <div class="stack">
        <h2 ref="heading" class="company-step-title" tabindex="-1">Hoàn tất</h2>
        <BaseAlert variant="success">Bạn đã cập nhật thành công cấu hình công ty.</BaseAlert>
        <div class="sample-row company-actions">
          <RouterLink :to="{ name: 'hr-home' }" class="button button--primary button--md"
            >Trở về trang chủ</RouterLink
          >
        </div>
      </div>
    </BaseCard>
  </div>
</template>

<style scoped>
.company-settings {
  max-width: 52rem;
}
.company-step-title {
  font-size: var(--font-h2);
  font-weight: 700;
}
.company-section {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.company-section legend {
  margin-bottom: var(--space-3);
  font-weight: 700;
}
.company-weekdays {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}
.company-weekdays :deep(.choice) {
  min-height: 2.75rem;
}
.company-summary {
  margin: 0;
}
.company-summary dt {
  color: var(--muted);
  font-size: var(--font-body);
}
.company-summary dd {
  margin: var(--space-1) 0 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.company-actions {
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  padding-top: var(--space-4);
}
</style>
