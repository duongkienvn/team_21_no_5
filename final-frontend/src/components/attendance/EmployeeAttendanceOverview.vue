<script setup>
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import BaseAlert from '../common/BaseAlert.vue'
import BaseButton from '../common/BaseButton.vue'
import BaseCard from '../common/BaseCard.vue'
import BaseLoading from '../common/BaseLoading.vue'
import {
  attendanceStatuses,
  attendanceWeekdays,
  employeeAttendanceSession,
  formatWorkMinutes,
  useEmployeeAttendance,
} from '../../composables/employee-attendance.js'
import { useAuthStore } from '../../stores/auth.js'

const auth = useAuthStore()
const { data, loading, error, load } = useEmployeeAttendance('employee-attendance-overview', () =>
  employeeAttendanceSession(auth),
)
const clock = ref('')
const zone = { timeZone: 'Asia/Ho_Chi_Minh' }
const clockFormat = new Intl.DateTimeFormat('vi-VN', {
  ...zone,
  timeStyle: 'medium',
  hourCycle: 'h23',
})
const dayFormat = new Intl.DateTimeFormat('sv-SE', { ...zone, dateStyle: 'short' })
const number = new Intl.NumberFormat('vi-VN')
const today = computed(() => data.value?.today)
const status = computed(() => {
  if (!today.value) return ''
  return attendanceStatuses[today.value.status] || 'Chưa check-in'
})

watch(data, (snapshot, _, onCleanup) => {
  clock.value = ''
  if (!snapshot) return
  const start = performance.now()
  const instant = Date.parse(snapshot.server_time)
  function tick() {
    const now = instant + performance.now() - start
    clock.value = clockFormat.format(now)
    if (dayFormat.format(now) !== snapshot.today.date) void load()
  }
  tick()
  const timer = setInterval(tick, 1000)
  onCleanup(() => clearInterval(timer))
})

function refreshVisible() {
  if (document.visibilityState === 'visible') void load()
}
onMounted(() => document.addEventListener('visibilitychange', refreshVisible))
onScopeDispose(() => document.removeEventListener('visibilitychange', refreshVisible))
</script>

<template>
  <BaseCard id="employee-attendance" title="Chấm công nhanh">
    <BaseLoading v-if="loading" />
    <template v-else-if="error">
      <BaseAlert variant="error">{{ error.message }}</BaseAlert>
      <BaseButton variant="secondary" @click="load()">Thử lại</BaseButton>
    </template>
    <template v-else-if="today">
      <p class="server-clock">
        <time :datetime="clock || undefined">{{ clock }}</time>
        <span
          >{{ attendanceWeekdays[today.weekday - 1] }} ·
          {{ today.date.split('-').reverse().join('/') }}</span
        >
      </p>
      <p v-if="!today.is_work_day">Ngoài ngày làm việc</p>
      <p>
        <strong>{{ status }}</strong>
      </p>
      <p v-if="today.approved_leave.length">{{ today.approved_leave.join(', ') }}</p>
      <dl class="attendance-overview-values">
        <div>
          <dt>Giờ vào</dt>
          <dd>{{ today.check_in?.slice(0, 5) ?? '—' }}</dd>
        </div>
        <div>
          <dt>Giờ ra</dt>
          <dd>{{ today.check_out?.slice(0, 5) ?? '—' }}</dd>
        </div>
        <div>
          <dt>Giờ làm</dt>
          <dd>{{ formatWorkMinutes(today.work_minutes) }}</dd>
        </div>
      </dl>
      <p class="home-unavailable">Check-in và check-out chưa khả dụng.</p>
    </template>
    <RouterLink :to="{ name: 'employee-attendance' }" class="home-feature-action"
      >Xem lịch sử chấm công</RouterLink
    >
  </BaseCard>
  <BaseCard id="employee-leave-summary" title="Thông tin nghỉ phép">
    <BaseLoading v-if="loading" />
    <p v-else-if="error">
      Chưa tải được thông tin nghỉ phép. Dùng nút Thử lại trong khối Chấm công nhanh.
    </p>
    <dl v-else-if="data" class="attendance-overview-values">
      <div>
        <dt>Phép năm còn lại ({{ data.leave.year }})</dt>
        <dd>{{ number.format(data.leave.annual_remaining) }} ngày</dd>
      </div>
      <div>
        <dt>Đơn chờ duyệt</dt>
        <dd>{{ number.format(data.leave.pending_count) }} đơn</dd>
      </div>
    </dl>
  </BaseCard>
</template>

<style scoped>
.server-clock {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}
.server-clock time {
  font-size: 1.5rem;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  color: var(--ink);
}
.attendance-overview-values {
  display: grid;
  gap: 0.5rem;
  margin: 0;
}
.attendance-overview-values div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 0.75rem;
}
.attendance-overview-values dd {
  margin: 0;
  color: var(--ink);
  font-weight: 600;
}
</style>
