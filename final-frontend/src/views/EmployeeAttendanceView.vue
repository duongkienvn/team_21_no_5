<script setup>
import { computed, watch } from 'vue'
import EmployeeAttendanceOverview from '../components/attendance/EmployeeAttendanceOverview.vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import {
  attendanceStatuses,
  attendanceWeekdays,
  employeeAttendanceSession,
  formatWorkMinutes,
  useEmployeeAttendance,
} from '../composables/employee-attendance.js'
import { useAuthStore } from '../stores/auth.js'
import { useEmployeeAttendanceStore } from '../stores/employee-attendance.js'

const auth = useAuthStore()
const attendance = useEmployeeAttendanceStore()
const { data, draftMonth, currentMonth, loading, error, load, submit, refreshCurrentMonth } =
  useEmployeeAttendance('employee-attendance', () => employeeAttendanceSession(auth))
watch(
  () => attendance.lastChange,
  (change) => {
    if (change) void refreshCurrentMonth(change.month, change.serverMonth)
  },
)
const cards = computed(() => {
  if (!data.value) return []
  const { summary, leave } = data.value
  return [
    { title: 'Ngày công', value: summary.work_days, detail: 'ngày' },
    { title: 'Đi muộn', value: summary.late_count, detail: `lần · ${summary.late_minutes} phút` },
    { title: 'Về sớm', value: summary.early_count, detail: 'lần' },
    {
      title: 'Nghỉ phép',
      value: summary.leave_days,
      detail: `ngày · ${summary.unpaid_leave_days} ngày không lương`,
    },
    { title: `Phép năm còn lại (${leave.year})`, value: leave.annual_remaining, detail: 'ngày' },
  ]
})
const number = new Intl.NumberFormat('vi-VN')
const columns = [
  { key: 'date', label: 'Ngày' },
  { key: 'weekday', label: 'Thứ' },
  { key: 'check_in', label: 'Giờ vào' },
  { key: 'check_out', label: 'Giờ ra' },
  { key: 'work_minutes', label: 'Giờ làm' },
  { key: 'late_minutes', label: 'Muộn (phút)' },
  { key: 'early_minutes', label: 'Sớm (phút)' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'notes', label: 'Ghi chú' },
]
</script>

<template>
  <div class="employee-attendance">
    <PageHeader title="Chấm công và lịch sử" />
    <EmployeeAttendanceOverview :home="false" />
    <BaseCard v-if="currentMonth">
      <form class="month-filter" @submit.prevent="submit">
        <BaseInput
          id="employee-attendance-month"
          v-model="draftMonth"
          label="Tháng công"
          type="month"
          min="1000-01"
          :max="attendance.data?.current_month || currentMonth"
          placeholder="YYYY-MM"
          pattern="[1-9][0-9]{3}-(0[1-9]|1[0-2])"
          required
          :error="error?.month"
        />
        <BaseButton type="submit">Xem</BaseButton>
      </form>
    </BaseCard>
    <BaseCard v-if="loading">
      <BaseLoading label="Đang tải lịch sử chấm công…" />
    </BaseCard>
    <BaseCard v-else-if="error && !error.month">
      <BaseAlert variant="error">{{ error.message }}</BaseAlert>
      <BaseButton class="retry" variant="secondary" @click="load()">Thử lại</BaseButton>
    </BaseCard>
    <template v-else-if="data">
      <dl class="monthly-summary" aria-label="Tổng hợp tháng">
        <div v-for="card in cards" :key="card.title" class="card summary-card">
          <dt>{{ card.title }}</dt>
          <dd>
            <strong>{{ number.format(card.value) }}</strong> {{ card.detail }}
          </dd>
        </div>
      </dl>
      <BaseCard :title="`Lịch sử tháng ${data.month}`" flush>
        <BaseTable
          :columns="columns"
          :rows="data.days"
          :caption="`Lịch sử chấm công tháng ${data.month}`"
          row-key="date"
          :row-class="
            (row) => (!row.is_work_day || row.status === 'gray' ? 'non-work-day' : undefined)
          "
        >
          <template #row="{ row }">
            <td>
              <time :datetime="row.date">{{ row.date.split('-').reverse().join('/') }}</time>
            </td>
            <td>{{ attendanceWeekdays[row.weekday - 1] }}</td>
            <td>{{ row.check_in?.slice(0, 5) ?? '—' }}</td>
            <td>{{ row.check_out?.slice(0, 5) ?? '—' }}</td>
            <td>{{ formatWorkMinutes(row.work_minutes) }}</td>
            <td>{{ row.late_minutes ?? '—' }}</td>
            <td>{{ row.early_minutes ?? '—' }}</td>
            <td>
              <span :title="attendanceStatuses[row.status]">
                <span aria-hidden="true">{{
                  row.status === 'gray' ? '—' : row.status || '—'
                }}</span>
                <span class="sr-only">{{
                  attendanceStatuses[row.status] || 'Chưa có trạng thái'
                }}</span>
              </span>
            </td>
            <td class="cell-wrap">
              <div v-if="row.edited_reason">HR đã sửa: {{ row.edited_reason }}</div>
              <div v-if="row.approved_leave.length">{{ row.approved_leave.join(', ') }}</div>
              <span v-if="!row.edited_reason && !row.approved_leave.length">—</span>
            </td>
          </template>
          <template #empty><BaseEmpty title="Không có ngày công trong tháng này" /></template>
        </BaseTable>
      </BaseCard>
      <BaseCard title="Chú giải">
        <ul class="status-legend">
          <li v-for="(label, symbol) in attendanceStatuses" :key="symbol">
            <strong v-if="symbol !== 'gray'">{{ symbol }}</strong> {{ label }}
          </li>
        </ul>
      </BaseCard>
    </template>
  </div>
</template>

<style scoped>
.employee-attendance {
  min-width: 0;
}
.month-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.75rem;
}
.month-filter :deep(.field) {
  margin: 0;
}
.month-filter .button {
  margin-top: 1.65rem;
}
.retry {
  margin-top: 0.75rem;
}
.monthly-summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
  gap: 0.75rem;
  margin-block: 0 1rem;
}
.summary-card {
  padding: 1rem;
  margin: 0;
}
.summary-card dt {
  font-weight: 600;
}
.summary-card dd {
  margin: 0.25rem 0 0;
  color: var(--muted);
}
.summary-card strong {
  font-size: 1.35rem;
  color: var(--ink);
}
:deep(.non-work-day) {
  background: var(--neutral-bg);
  color: var(--muted);
}
.status-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
:deep(.table-scroll) {
  position: relative;
}
.employee-attendance td {
  font-variant-numeric: tabular-nums;
}
</style>
