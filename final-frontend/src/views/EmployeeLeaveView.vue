<script setup>
import { computed, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue'
import { api } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'
import { useEmployeeAttendanceStore } from '../stores/employee-attendance.js'
import { employeeAttendanceSession } from '../composables/employee-attendance.js'
import BaseStepper from '../components/common/BaseStepper.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BaseTextarea from '../components/common/BaseTextarea.vue'
import PageHeader from '../components/layout/PageHeader.vue'

const auth = useAuthStore()
const home = useEmployeeAttendanceStore()
const step = ref(1)
const options = ref(null)
const form = ref({ leave_type: '', half_day: 0, start_date: '', end_date: '', reason: '' })
const canonical = ref(null)
const fields = ref({})
const message = ref('')
const busy = ref(false)
const uncertain = ref(false)
const panel = ref(null)
const year = computed(() => {
  const start = form.value.start_date || ''
  return /^[1-9]\d{3}-/.test(start) ? start.slice(0, 4) : ''
})
const balance = computed(() => (step.value === 1 ? options.value?.leave : canonical.value?.leave))
const number = new Intl.NumberFormat('vi-VN')
const preview = computed(() => {
  const { start_date: start, end_date: end, half_day: half } = form.value
  if (
    !options.value ||
    !year.value ||
    !end ||
    end < start ||
    start.slice(0, 4) !== end.slice(0, 4) ||
    (half && start !== end)
  )
    return '—'
  let units = 0
  for (let time = Date.parse(start); time <= Date.parse(end); time += 86400000) {
    if (options.value.work_days.includes(new Date(time).getUTCDay() || 7)) units += half ? 1 : 2
  }
  return number.format(units / 2)
})
let pending
function clear() {
  pending?.abort()
  form.value = {}
  step.value = 1
  busy.value = false
  uncertain.value = false
  options.value = canonical.value = null
  message.value = ''
  fields.value = {}
}
onScopeDispose(clear)
watch(() => employeeAttendanceSession(auth), clear, { flush: 'sync' })
async function focus() {
  await nextTick()
  panel.value?.focus()
}
async function load() {
  pending?.abort()
  pending = new AbortController()
  const { signal } = pending
  busy.value = true
  message.value = ''
  try {
    const { data } = await api.get('employee-leave-options', {
      params: year.value ? { year: year.value } : {},
      signal,
    })
    if (!signal.aborted) options.value = data
  } catch (e) {
    if (signal.aborted) return
    options.value = null
    message.value = e.message
  } finally {
    if (!signal.aborted) busy.value = false
  }
}
onMounted(load)
watch(year, () => {
  if (options.value && !busy.value && step.value === 1) load()
})
function revise() {
  step.value = 1
  message.value = ''
  focus()
}
async function submit() {
  if (busy.value || uncertain.value || step.value === 3) return
  const create = step.value === 2
  const { leave_type, half_day, start_date, end_date, reason } = create
    ? canonical.value
    : form.value
  busy.value = true
  fields.value = {}
  message.value = ''
  pending = new AbortController()
  const { signal } = pending
  try {
    const { data } = await api.post(
      create ? 'employee-leave-create' : 'employee-leave-validate',
      { leave_type, half_day, start_date, end_date, reason },
      { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) },
    )
    if (signal.aborted) return
    if (!data?.leave || (create && (!data.id || data.status !== 1)))
      throw new Error('Phản hồi không hợp lệ.')
    canonical.value = data
    step.value = create ? 3 : 2
    if (create) void home.refresh()
  } catch (e) {
    if (signal.aborted) return
    if (e.status === 401 || (e.status === 403 && e.errors?.auth !== 'csrf')) {
      clear()
      return
    }
    if (create && !(e.status >= 400 && e.status < 500)) {
      uncertain.value = true
      message.value =
        'Chưa xác định kết quả đăng ký. Kiểm tra số đơn chờ trên trang chủ hoặc liên hệ HR trước khi gửi lại.'
      void home.refresh()
    } else {
      if (create) {
        step.value = 1
        await load()
        if (pending.signal.aborted) return
        focus()
      }
      fields.value = e.errors || {}
      message.value = e.message
    }
  } finally {
    if (!signal.aborted) {
      busy.value = false
      focus()
    }
  }
}
</script>
<template>
  <div class="leave">
    <PageHeader title="Tạo đơn nghỉ phép" />
    <RouterLink to="/employee/leave">Đơn nghỉ của tôi</RouterLink>
    <BaseStepper :current="step" :steps="['Nhập', 'Xác nhận', 'Hoàn tất']" />
    <div ref="panel" tabindex="-1">
      <BaseAlert v-if="message" variant="danger">{{ message }}</BaseAlert>
      <BaseLoading v-if="!options && busy" />
      <BaseButton v-else-if="!options" @click="load">Thử lại</BaseButton>
      <BaseCard v-else>
        <p v-if="balance && !busy" class="balance">
          Phép năm {{ balance.year }} còn {{ number.format(balance.annual_remaining) }} ngày
        </p>
        <form v-if="step === 1" novalidate @submit.prevent="submit">
          <BaseSelect
            id="leave-type"
            v-model="form.leave_type"
            :options="[{ value: '', label: 'Chọn loại nghỉ' }, ...options.types]"
            label="Loại nghỉ"
            required
            :disabled="busy"
            :error="fields.leave_type"
          />
          <div class="dates">
            <BaseInput
              id="start-date"
              v-model="form.start_date"
              type="date"
              label="Từ ngày"
              :min="options.minimum"
              max="9999-12-31"
              required
              :disabled="busy"
              :error="fields.start_date"
            />
            <BaseInput
              id="end-date"
              v-model="form.end_date"
              type="date"
              label="Đến ngày"
              :min="form.start_date || options.minimum"
              max="9999-12-31"
              required
              :disabled="busy"
              :error="fields.end_date"
            />
          </div>
          <BaseSelect
            id="period"
            v-model="form.half_day"
            label="Buổi"
            :options="options.periods"
            required
            :disabled="busy"
            :error="fields.half_day"
            hint="Chỉ chọn nửa ngày khi nghỉ một ngày."
          />
          <p role="status">Số ngày dự kiến · {{ preview }}</p>
          <BaseTextarea
            id="reason"
            v-model="form.reason"
            label="Lý do"
            required
            hint="Tối đa 500 ký tự"
            :error="fields.reason"
            :disabled="busy"
          />
          <BaseButton type="submit" :loading="busy">Xác nhận</BaseButton>
        </form>
        <template v-else-if="canonical">
          <BaseAlert v-if="step === 3" variant="success"
            >Bạn đã đăng ký thành công đơn nghỉ.</BaseAlert
          >
          <BaseAlert v-if="canonical.email_warning" variant="warning">{{
            canonical.email_warning
          }}</BaseAlert>
          <h2>{{ canonical.type }} · {{ number.format(canonical.days) }} ngày</h2>
          <p>{{ canonical.start_date }} – {{ canonical.end_date }} · {{ canonical.period }}</p>
          <p class="reason">{{ canonical.reason }}</p>
          <template v-if="step === 2 && !uncertain">
            <BaseButton variant="secondary" :disabled="busy" @click="revise">Sửa lại</BaseButton>
            <BaseButton :loading="busy" @click="submit">Đăng ký</BaseButton>
          </template>
          <RouterLink v-else :to="{ name: 'employee-home' }">Trở về trang chủ</RouterLink>
        </template>
      </BaseCard>
    </div>
  </div>
</template>
<style scoped>
.leave {
  max-width: 760px;
  overflow-wrap: anywhere;
}
.balance {
  padding: 12px;
  background: var(--primary-soft);
  border-radius: var(--radius-sm);
  font-weight: 600;
}
.dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 12px;
}
.reason {
  white-space: pre-wrap;
}
.button {
  margin: 12px 12px 0 0;
}
</style>
