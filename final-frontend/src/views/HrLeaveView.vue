<script setup>
import LeaveDecision from '../components/leave/LeaveDecision.vue'
import { nextTick, ref, watch, onScopeDispose } from 'vue'
import { api } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'
import PageHeader from '../components/layout/PageHeader.vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseBadge from '../components/common/BaseBadge.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseChoice from '../components/common/BaseChoice.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BaseTable from '../components/common/BaseTable.vue'

const columns = [
  { key: 'created', label: 'Ngày gửi' },
  { key: 'employee', label: 'Nhân viên', wrap: true },
  { key: 'type', label: 'Loại nghỉ' },
  { key: 'time', label: 'Thời gian' },
  { key: 'days', label: 'Số ngày' },
  { key: 'reason', label: 'Lý do', wrap: true },
  { key: 'balance', label: 'Phép còn lại' },
  { key: 'status', label: 'Trạng thái', wrap: true },
  { key: 'actions', label: 'Thao tác' },
]
const badges = { 1: 'warning', 2: 'success', 3: 'danger', 4: 'neutral' }
const all = { value: '', label: 'Tất cả' }
const number = new Intl.NumberFormat('vi-VN')
function period(row) {
  return row.start_date === row.end_date
    ? row.start_date + (row.half_day ? ' (' + row.period.toLowerCase() + ')' : '')
    : row.start_date + ' – ' + row.end_date
}
const defaults = () => ({ status: [1], leave_type: '', department_id: '', q: '', from: '', to: '' })
const auth = useAuthStore()
const form = ref(defaults())
const options = ref(null)
const result = ref(null)
const loading = ref(false)
const error = ref('')
const dialog = ref(null)
const notice = ref(null)
const feedback = ref(null)
function openDecision(row, approve) {
  notice.value = null
  const details =
    row.type + ' của ' + row.name + ' (' + period(row) + ', ' + number.format(row.days) + ' ngày)'
  dialog.value = {
    row,
    approve,
    description: approve ? 'Duyệt đơn ' + details + '?' : 'Đơn ' + details,
  }
}
async function refresh(message) {
  notice.value = message
  load()
  await nextTick()
  if (!dialog.value) feedback.value?.focus()
}
function closeDecision() {
  dialog.value = null
  if (notice.value?.variant === 'danger') nextTick(() => feedback.value?.focus())
}
let selection
let pending
async function load(params = selection) {
  pending?.abort()
  pending = new AbortController()
  const { signal } = pending
  selection = params
  loading.value = true
  error.value = ''
  result.value = null
  try {
    if (!options.value) {
      const response = await api.get('hr-leave-options', { signal })
      if (signal.aborted) return
      options.value = response.data
    }
    const { data } = await api.get('hr-leave', { params, signal })
    if (signal.aborted) return
    if (params.page > data.pagination.total_pages)
      return load({ ...params, page: data.pagination.total_pages })
    result.value = data
  } catch (e) {
    if (!signal.aborted) error.value = e.message
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
function search() {
  notice.value = null
  const { status, ...fields } = form.value
  const filters = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''))
  load({ ...filters, status: status.join(','), page: 1, per_page: selection?.per_page ?? 10 })
}
function reset() {
  form.value = defaults()
  selection = null
  search()
}
function change({ page, perPage }) {
  load({ ...selection, page, per_page: perPage })
}
watch(
  () => [auth.csrfToken, auth.identity?.id, auth.identity?.company_id],
  () => {
    pending?.abort()
    dialog.value = notice.value = null
    options.value = result.value = null
    error.value = ''
    form.value = defaults()
    if (auth.role === 'hr' && auth.csrfToken) reset()
  },
  { immediate: true, flush: 'sync' },
)
onScopeDispose(() => pending?.abort())
</script>

<template>
  <div class="review">
    <PageHeader
      title="Duyệt nghỉ phép"
      description="Đơn cũ nhất hiển thị trước. Phép còn lại được tính trước từng đơn theo hạn mức hiện tại."
    />
    <BaseCard v-if="options">
      <form @submit.prevent="search">
        <fieldset>
          <legend>Trạng thái</legend>
          <div class="choices">
            <BaseChoice
              v-for="s in options.statuses"
              :id="'status-' + s.value"
              :key="s.value"
              v-model="form.status"
              :value="s.value"
              :label="s.label"
            />
            <small>Bỏ chọn tất cả để xem mọi trạng thái.</small>
          </div>
        </fieldset>
        <BaseInput
          id="leave-q"
          v-model="form.q"
          label="Từ khóa"
          placeholder="Mã hoặc tên nhân viên"
        />
        <BaseSelect
          id="leave-type"
          v-model="form.leave_type"
          label="Loại nghỉ"
          :options="[all, ...options.types]"
        />
        <BaseSelect
          id="leave-department"
          v-model="form.department_id"
          label="Phòng ban"
          :options="[all, ...options.departments]"
        />
        <BaseInput id="leave-from" v-model="form.from" type="date" label="Từ ngày" />
        <BaseInput id="leave-to" v-model="form.to" type="date" label="Đến ngày" />
        <div class="buttons">
          <BaseButton type="submit">Tìm kiếm</BaseButton
          ><BaseButton variant="secondary" @click="reset">Đặt lại</BaseButton>
        </div>
      </form>
    </BaseCard>
    <div v-if="notice" ref="feedback" tabindex="-1">
      <BaseAlert :variant="notice.variant">{{ notice.message }}</BaseAlert>
      <BaseAlert v-if="notice.warning" variant="warning">{{ notice.warning }}</BaseAlert>
    </div>
    <LeaveDecision v-if="dialog" v-bind="dialog" @close="closeDecision" @refresh="refresh" />
    <BaseAlert v-if="error" variant="danger"
      >{{ error }} <BaseButton variant="secondary" @click="load()">Thử lại</BaseButton></BaseAlert
    >
    <BaseCard
      v-else
      flush
      :title="result ? result.pagination.total + ' đơn nghỉ' : 'Danh sách đơn nghỉ'"
    >
      <BaseTable
        :columns="columns"
        :rows="result?.items ?? []"
        caption="Đơn nghỉ phép"
        :loading="loading"
      >
        <template #cell-employee="{ row }"
          ><div class="text">
            <strong>{{ row.code }} – {{ row.name }}</strong
            ><br />{{ row.department_name }}
          </div></template
        >
        <template #cell-time="{ row }">{{ period(row) }}</template>
        <template #cell-days="{ row }">{{ number.format(row.days) }}</template>
        <template #cell-reason="{ row }">
          <div class="text" :title="row.reason">
            <details v-if="Array.from(row.reason).length > 50">
              <summary>
                {{ Array.from(row.reason).slice(0, 50).join('') }}… <span>Xem đầy đủ</span>
              </summary>
              {{ row.reason }}
            </details>
            <template v-else>{{ row.reason }}</template>
          </div>
        </template>
        <template #cell-balance="{ row }"
          ><span v-if="row.before_balance !== null" :class="{ short: row.insufficient }"
            >{{ number.format(row.before_balance)
            }}<template v-if="row.insufficient"><br />Thiếu phép</template></span
          >
          <template v-else>—</template></template
        >
        <template #cell-status="{ row }"
          ><BaseBadge :variant="badges[row.status]">{{ row.status_label }}</BaseBadge>
          <div v-if="row.reject_reason" class="text">{{ row.reject_reason }}</div>
          <small v-if="row.approver" class="text"
            >{{ row.approver }} · {{ row.approved_at }}</small
          ></template
        >
        <template #cell-actions="{ row }">
          <div v-if="row.status === 1" class="buttons">
            <BaseButton size="sm" @click="openDecision(row, true)">Duyệt</BaseButton>
            <BaseButton size="sm" variant="secondary" @click="openDecision(row, false)"
              >Từ chối</BaseButton
            >
          </div>
          <template v-else>—</template></template
        >
        <template #empty>Không tìm thấy đơn nghỉ phù hợp.</template>
      </BaseTable>
      <BasePagination
        v-if="result"
        :page="result.pagination.page"
        :per-page="result.pagination.per_page"
        :total="result.pagination.total"
        :page-sizes="[10, 20]"
        item-label="đơn"
        @change="change"
      />
    </BaseCard>
  </div>
</template>
<style scoped>
.review,
form {
  display: grid;
  gap: 16px;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
form {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: end;
}
fieldset {
  grid-column: 1/-1;
  min-width: 0;
  border: 0;
  padding: 0;
  margin: 0;
}
legend {
  font-weight: 600;
  margin-bottom: 8px;
}
.buttons,
.choices {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.text {
  display: block;
  min-width: 145px;
  max-width: 230px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.short {
  color: var(--danger);
  font-weight: 700;
}
small {
  color: var(--muted);
}
summary {
  cursor: pointer;
}
summary span {
  color: var(--primary);
  text-decoration: underline;
}
@media (max-width: 1050px) {
  form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 760px) {
  form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
