<script setup>
import { api } from '../services/api.js'
import { onScopeDispose, computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth.js'
import AttendanceEditView from './AttendanceEditView.vue'
import BaseModal from '../components/common/BaseModal.vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { useAttendance } from '../composables/attendance.js'

const router = useRouter()
const grid = ref(null)
const cell = ref(null)
const saving = ref(false)
const stale = ref(false)
function edit(event, row, day) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  event.preventDefault()
  event.currentTarget.focus({ preventScroll: true })
  stale.value = false
  cell.value = { employeeId: row.id, date: day.date, status: day.status }
}
async function closeEditor(refresh = false) {
  if (!cell.value) return
  const { employeeId, date } = cell.value
  const table = grid.value.querySelector('.table-scroll')
  const { scrollLeft, scrollTop } = table
  cell.value = null
  saving.value = false
  if (!refresh && !stale.value) return
  await nextTick()
  await load()
  if (pagination.value && pagination.value.page > pagination.value.total_pages) {
    await changePage({ page: pagination.value.total_pages })
  }
  await nextTick()
  if (!grid.value) return
  const current = grid.value.querySelector('.table-scroll')
  current?.scrollTo(scrollLeft, scrollTop)
  const target = grid.value.querySelector('[data-cell="' + employeeId + '-' + date + '"]')
  if (target) target.focus({ preventScroll: true })
  else grid.value.querySelector('#attendance-month')?.focus()
}
const route = useRoute()
const auth = useAuthStore()
const {
  draftMonth,
  department,
  keyword,
  currentMonth,
  departments,
  result,
  selection,
  pagination,
  rows,
  loading,
  error,
  load,
  submit,
  changePage,
  clear,
} = useAttendance(undefined, route.query.month || '', route.query)
const exporting = ref(false)
const exportError = ref('')
let download
onScopeDispose(() => download?.abort())
async function exportCsv() {
  if (exporting.value || loading.value || !result.value) return
  const { month, department_id, q } = selection.value
  exporting.value = true
  exportError.value = ''
  download = new AbortController()
  const { signal } = download
  try {
    const blob = await api.get('attendance-export', {
      params: { month, ...(department_id && { department_id }), ...(q && { q }) },
      csv: true,
      signal,
    })
    if (signal.aborted) return
    const link = document.createElement('a')
    link.download = 'attendance_' + month + '.csv'
    link.href = URL.createObjectURL(blob)
    try {
      document.body.append(link)
      link.click()
    } finally {
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  } catch (e) {
    if (!signal.aborted)
      exportError.value = e.status ? e.message : 'Không tải được tệp CSV. Vui lòng thử lại.'
  } finally {
    exporting.value = false
  }
}
const totals = {
  work_days: 'Công',
  late_count: 'Muộn',
  early_count: 'Sớm',
  paid_leave_days: 'Phép',
  unpaid_leave_days: 'KL',
  absent_days: 'Vắng',
}
const columns = computed(() => [
  { key: 'employee', label: 'Mã · Nhân viên' },
  ...(result.value?.calendar ?? []).map((d) => ({
    key: d.date,
    label: d.date.slice(-2) + '\n' + (d.weekday === 7 ? 'CN' : 'T' + (d.weekday + 1)),
  })),
  ...Object.entries(totals).map(([key, label]) => ({ key, label })),
])
const tip = ref('')
function describe(row, day) {
  return (
    row.code +
    ' · ' +
    day.date +
    ' · Vào ' +
    (day.check_in ?? '—') +
    ' · Ra ' +
    (day.check_out ?? '—')
  )
}
watch(
  () => auth.csrfToken,
  () => {
    download?.abort()
    cell.value = null
    clear()
  },
  { flush: 'sync' },
)
watch(loading, () => (tip.value = ''))
onMounted(() => load())
</script>

<template>
  <div ref="grid" class="attendance">
    <BaseModal
      v-if="cell"
      :model-value="true"
      title="Sửa công"
      :loading="saving"
      @cancel="closeEditor()"
    >
      <AttendanceEditView
        :cell="cell"
        @saving="saving = $event"
        @saved="closeEditor(true)"
        @cancel="closeEditor()"
        @stale="stale = true"
      />
      <template #actions></template>
    </BaseModal>
    <PageHeader title="Bảng công tháng" />
    <BaseCard>
      <form class="attendance-filter" @submit.prevent="submit">
        <BaseInput
          id="attendance-month"
          v-model="draftMonth"
          label="Tháng công"
          type="month"
          min="1000-01"
          :max="currentMonth"
          required
          :error="error?.month"
        />
        <BaseSelect
          id="department"
          v-model="department"
          label="Phòng ban"
          :options="[
            { value: '', label: 'Tất cả' },
            ...departments.map((d) => ({ value: d.id, label: d.name })),
          ]"
          :error="error?.department_id"
        />
        <BaseInput id="keyword" v-model="keyword" label="Mã hoặc tên nhân viên" :error="error?.q" />
        <BaseButton type="submit" :loading="loading">Xem</BaseButton>
        <BaseButton
          variant="secondary"
          :loading="exporting"
          :disabled="loading || !result"
          @click="exportCsv"
          >Xuất CSV</BaseButton
        >
      </form>
      <BaseAlert v-if="exportError" variant="danger">{{ exportError }}</BaseAlert>
    </BaseCard>
    <BaseCard v-if="error">
      <BaseAlert variant="error" title="Không tải được bảng công">{{ error.message }}</BaseAlert>
      <BaseButton variant="secondary" @click="load()">Thử lại</BaseButton>
    </BaseCard>
    <BaseCard
      v-else-if="loading || pagination"
      flush
      :title="result ? 'Tháng ' + result.month : 'Đang tải'"
    >
      <p class="legend">
        ✓ Đủ công · M Muộn · S Sớm · MS Muộn và sớm · P Phép · ½P Nửa phép · KL Không lương · • Đang
        làm · T Thiếu giờ ra · V Vắng · Xám Ngày nghỉ hoặc ngoài thời gian làm việc
      </p>
      <p role="status" class="tip">{{ tip || 'Chọn ô để xem chi tiết và sửa công.' }}</p>
      <BaseTable :columns="columns" :rows="rows" caption="Bảng công tháng" :loading="loading">
        <template #row="{ row }">
          <th scope="row">
            <b>{{ row.code }}</b> {{ row.name }}<small>{{ row.department_name }}</small>
          </th>
          <td
            v-for="day in row.days"
            :key="day.date"
            :class="{ off: !day.is_work_day || day.status === 'gray' }"
          >
            <a
              v-if="day.editable"
              :data-cell="row.id + '-' + day.date"
              aria-haspopup="dialog"
              :href="
                router.resolve({
                  name: 'hr-attendance-edit',
                  params: { employeeId: row.id, date: day.date },
                  query: selection,
                }).href
              "
              :title="describe(row, day)"
              :aria-label="describe(row, day) + ' ' + day.status"
              @focus="tip = describe(row, day)"
              @mouseenter="tip = describe(row, day)"
              @click="edit($event, row, day)"
            >
              {{ day.status === 'gray' ? '' : day.status }}
            </a>
          </td>
          <td v-for="(_, key) in totals" :key="key">{{ row.summary[key] }}</td>
        </template>
        <template #empty><BaseEmpty title="Không có nhân viên trên trang này" /></template>
      </BaseTable>
      <BasePagination
        v-if="pagination?.total"
        :page="pagination.page"
        :per-page="20"
        :total="pagination.total"
        item-label="nhân viên"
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
  gap: 12px;
}
.attendance-filter :deep(.field) {
  margin: 0;
  max-width: 100%;
  min-width: 0;
}
.attendance-filter .button {
  margin-top: 26px;
}
.legend,
.tip {
  padding: 8px 16px;
  margin: 0;
  color: var(--muted);
}
.tip {
  background: var(--primary-soft);
  color: var(--ink);
}
.attendance :deep(.table-scroll) {
  max-height: 65vh;
}
.attendance :deep(th),
.attendance :deep(td) {
  text-align: center;
  padding: 4px;
  white-space: pre-line;
  font-variant-numeric: tabular-nums;
}
.attendance :deep(th) {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--bg);
}
.attendance :deep(th:first-child) {
  left: 0;
  min-width: min(40vw, 180px);
  max-width: 180px;
  text-align: left;
  padding: 8px;
  overflow-wrap: anywhere;
  z-index: 3;
}
.attendance :deep(th[scope='row']) {
  top: auto;
  background: var(--surface);
  z-index: 1;
}
small {
  display: block;
  color: var(--muted);
}
.off {
  background: var(--neutral-bg);
}
td a {
  display: grid;
  place-items: center;
  scroll-margin-inline-start: 185px;
  width: 38px;
  min-height: 40px;
  background: transparent;
  border: 0;
  color: var(--primary);
  cursor: pointer;
}
td a:is(:focus, :hover) {
  background: var(--primary-soft);
  outline: 2px solid var(--primary);
}
</style>
