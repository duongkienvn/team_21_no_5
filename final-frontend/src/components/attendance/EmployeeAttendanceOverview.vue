<script setup>
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import BaseAlert from '../common/BaseAlert.vue'
import BaseButton from '../common/BaseButton.vue'
import BaseCard from '../common/BaseCard.vue'
import BaseLoading from '../common/BaseLoading.vue'
import BaseModal from '../common/BaseModal.vue'
import {
  attendanceWeekdays,
  formatWorkMinutes,
  useAttendanceClock,
} from '../../composables/employee-attendance.js'
import { useEmployeeAttendanceStore } from '../../stores/employee-attendance.js'

defineProps({ home: { type: Boolean, default: true } })

const attendance = useEmployeeAttendanceStore()
const data = computed(() => attendance.data)
const today = computed(() => data.value?.today)
const schedule = computed(() => data.value?.schedule)
const clock = useAttendanceClock(
  () => attendance.data,
  () => attendance.receivedAt,
  attendance.refresh,
)
const number = new Intl.NumberFormat('vi-VN')
const modalOpen = ref(false)
const repeat = ref(null)

const status = computed(() => {
  if (today.value?.check_out) return `Đã check-out lúc ${formatTime(today.value.check_out)}`
  if (today.value?.check_in) return `Đã check-in lúc ${formatTime(today.value.check_in)}`
  return 'Chưa check-in'
})
const actionLabel = {
  'check-in': 'Check-in',
  'check-out': 'Check-out',
  'repeat-check-out': 'Cập nhật giờ ra',
}
function formatTime(time) {
  return time?.slice(0, 5) ?? '—'
}
function startPunch() {
  if (today.value?.action === 'repeat-check-out') {
    repeat.value = { observed: today.value, preview: clock.value.slice(0, 5) }
    modalOpen.value = true
  } else {
    void attendance.punch(today.value)
  }
}
function cancelRepeat() {
  repeat.value = null
  modalOpen.value = false
}
function confirmRepeat() {
  const observed = repeat.value?.observed
  cancelRepeat()
  if (observed) void attendance.punch(observed)
}

function refreshVisible() {
  if (document.visibilityState === 'visible') void attendance.refresh()
}
onMounted(() => document.addEventListener('visibilitychange', refreshVisible))
onScopeDispose(() => document.removeEventListener('visibilitychange', refreshVisible))
</script>

<template>
  <BaseCard id="employee-attendance" :title="home ? 'Chấm công nhanh' : 'Chấm công hôm nay'">
    <BaseAlert
      v-if="attendance.feedback"
      :variant="attendance.feedback.error ? 'error' : 'success'"
    >
      {{ attendance.feedback.message }}
    </BaseAlert>
    <BaseLoading
      v-if="attendance.loading || attendance.submitting"
      :label="attendance.submitting ? 'Đang xác minh chấm công…' : 'Đang tải dữ liệu…'"
    />
    <template v-if="attendance.error">
      <BaseAlert variant="error">{{ attendance.error.message }}</BaseAlert>
      <BaseButton variant="secondary" @click="attendance.refresh()">Thử lại</BaseButton>
    </template>
    <template v-if="today">
      <p class="server-clock">
        <time :datetime="clock || undefined">{{ clock }}</time>
        <span
          >{{ attendanceWeekdays[today.weekday - 1] }} ·
          {{ today.date.split('-').reverse().join('/') }}</span
        >
      </p>
      <p>
        <strong>{{ status }}</strong>
      </p>
      <p v-if="!today.is_work_day">Ngoài ngày làm việc</p>
      <p v-if="today.approved_leave.length">
        Đang nghỉ phép · {{ today.approved_leave.join(', ') }}
      </p>
      <dl class="attendance-overview-values">
        <div>
          <dt>Giờ công ty</dt>
          <dd>{{ formatTime(schedule.work_start) }} – {{ formatTime(schedule.work_end) }}</dd>
        </div>
        <div>
          <dt>Nghỉ giữa ca</dt>
          <dd>
            {{
              schedule.break_start
                ? `${formatTime(schedule.break_start)} – ${formatTime(schedule.break_end)}`
                : 'Không có'
            }}
          </dd>
        </div>
        <div>
          <dt>Cho phép muộn</dt>
          <dd>{{ schedule.late_grace_minutes }} phút</dd>
        </div>
        <div>
          <dt>Giờ vào</dt>
          <dd>{{ formatTime(today.check_in) }}</dd>
        </div>
        <div>
          <dt>Giờ ra</dt>
          <dd>{{ formatTime(today.check_out) }}</dd>
        </div>
        <div>
          <dt>Giờ làm</dt>
          <dd>{{ formatWorkMinutes(today.work_minutes) }}</dd>
        </div>
        <div>
          <dt>Đi muộn</dt>
          <dd>{{ today.late_minutes == null ? '—' : `${today.late_minutes} phút` }}</dd>
        </div>
        <div>
          <dt>Về sớm</dt>
          <dd>{{ today.early_minutes == null ? '—' : `${today.early_minutes} phút` }}</dd>
        </div>
      </dl>
      <p v-if="!today.within_employment">Hôm nay nằm ngoài thời gian làm việc của bạn.</p>
      <p v-else-if="today.has_record && !today.check_in">
        Bản ghi hôm nay thiếu giờ vào. Vui lòng liên hệ HR để sửa công.
      </p>
      <p v-if="data.has_missing_checkout">
        Có ngày trước thiếu giờ ra. Vui lòng liên hệ HR để sửa công.
      </p>
      <BaseButton
        v-if="today.action"
        :disabled="attendance.submitting || attendance.loading"
        @click="startPunch"
      >
        {{ actionLabel[today.action] }}
      </BaseButton>
    </template>
    <RouterLink v-if="home" :to="{ name: 'employee-attendance' }" class="home-feature-action"
      >Xem lịch sử chấm công</RouterLink
    >
  </BaseCard>
  <BaseCard v-if="home" id="employee-leave-summary" title="Thông tin nghỉ phép">
    <BaseLoading v-if="attendance.loading" />
    <p v-else-if="attendance.error">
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
  <BaseModal
    v-model="modalOpen"
    :title="`Cập nhật giờ ra thành ${repeat?.preview ?? ''}?`"
    description="Giờ ra sẽ được ghi theo thời điểm máy chủ xử lý sau khi bạn xác nhận."
    confirm-text="Xác nhận"
    @cancel="cancelRepeat"
    @confirm="confirmRepeat"
  />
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
  max-width: 35rem;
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
#employee-attendance :deep(.card-body) {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
}
#employee-attendance .attendance-overview-values {
  width: 100%;
}
</style>
