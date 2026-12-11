<script setup>
import { computed, onMounted } from 'vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { attendanceMonth, useAttendance } from '../composables/attendance.js'

const currentMonth = attendanceMonth()
const { draftMonth, month, pagination, rows, loading, error, load, submit, changePage } =
  useAttendance(undefined, currentMonth)
const title = computed(() => {
  const [year, monthNumber] = month.value.split('-')
  return `Bảng công mẫu tháng ${monthNumber}/${year}`
})
const columns = [
  { key: 'employee_code', label: 'Mã NV' },
  { key: 'employee_name', label: 'Tên nhân viên', wrap: true },
  { key: 'department_name', label: 'Phòng ban', wrap: true },
  { key: 'work_date', label: 'Ngày công' },
  { key: 'check_in', label: 'Giờ vào' },
  { key: 'check_out', label: 'Giờ ra' },
  { key: 'late_minutes', label: 'Muộn (phút)' },
  { key: 'early_minutes', label: 'Sớm (phút)' },
  { key: 'work_minutes', label: 'Làm việc (phút)' },
]

onMounted(() => load())
</script>

<template>
  <div class="attendance">
    <PageHeader :title="title" />
    <BaseCard>
      <form class="attendance-filter" @submit.prevent="submit">
        <BaseInput
          id="attendance-month"
          v-model="draftMonth"
          label="Tháng công"
          type="month"
          min="1000-01"
          :max="currentMonth"
          placeholder="YYYY-MM"
          pattern="[1-9][0-9]{3}-(0[1-9]|1[0-2])"
          required
          :error="error?.month"
          hint="Chọn tháng 10 hoặc 11/2026 để xem dữ liệu mẫu."
        />
        <BaseButton type="submit" :loading="loading">Xem</BaseButton>
      </form>
    </BaseCard>

    <BaseCard v-if="error && !error.month">
      <BaseAlert variant="error" title="Không tải được bảng công">
        <p>{{ error.message }}</p>
      </BaseAlert>
      <BaseButton class="attendance-retry" variant="secondary" @click="load()">Thử lại</BaseButton>
    </BaseCard>

    <BaseCard v-else-if="loading || pagination" flush>
      <BaseTable :columns="columns" :rows="rows" :caption="title" row-key="key" :loading="loading">
        <template #empty>
          <BaseEmpty title="Không có bản ghi chấm công trong tháng này" />
        </template>
      </BaseTable>
      <BasePagination
        v-if="pagination?.total"
        :page="pagination.page"
        :per-page="pagination.per_page"
        :total="pagination.total"
        @change="changePage"
      />
    </BaseCard>
  </div>
</template>

<style scoped>
.attendance {
  min-width: 0;
}
.attendance-filter {
  display: flex;
  align-items: start;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.attendance-filter :deep(.field) {
  margin: 0;
}
.attendance-filter .button {
  margin-top: 1.65rem;
}
.attendance-retry {
  margin-top: 0.75rem;
}
.attendance :deep(td) {
  font-variant-numeric: tabular-nums;
}
</style>
