<script setup>
import { ref, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'
import PageHeader from '../components/layout/PageHeader.vue'
import BaseModal from '../components/common/BaseModal.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BaseTable from '../components/common/BaseTable.vue'
import BaseBadge from '../components/common/BaseBadge.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseAlert from '../components/common/BaseAlert.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const result = ref(null)
const years = ref([])
const error = ref('')
const reload = ref(0)
const selected = ref(null)
const saving = ref(false)
const notice = ref(null)
const feedback = ref(null)
async function cancel() {
  if (saving.value || !selected.value) return
  const id = selected.value.id
  const session = auth.csrfToken
  saving.value = true
  try {
    const response = await api.post(
      'employee-leave-cancel',
      { leave_request_id: id },
      { signal: AbortSignal.timeout(30000) },
    )
    if (response?.data?.id !== id || response.data.status !== 4 || response.code !== 200)
      throw new Error()
    notice.value = {
      variant: response.data.email_warning ? 'warning' : 'success',
      message: response.data.email_warning || response.message,
    }
  } catch (e) {
    notice.value = {
      variant: 'warning',
      message: [403, 404, 409, 422].includes(e.status)
        ? e.message
        : 'Chưa xác định kết quả hủy. Kiểm tra trạng thái đơn sau khi tải lại.',
    }
  } finally {
    saving.value = false
    selected.value = null
    if (session === auth.csrfToken) {
      reload.value++
      await nextTick()
      feedback.value?.focus()
    } else notice.value = null
  }
}
const cards = {
  entitlement: 'Phép năm',
  used: 'Đã dùng',
  reserved: 'Đang chờ',
  annual_remaining: 'Còn lại',
}
const columns = [
  { key: 'created', label: 'Ngày gửi' },
  { key: 'type', label: 'Loại nghỉ' },
  { key: 'dates', label: 'Thời gian' },
  { key: 'days', label: 'Số ngày' },
  { key: 'reason', label: 'Lý do', wrap: true },
  { key: 'action', label: 'Thao tác' },
  { key: 'status', label: 'Trạng thái', wrap: true },
]
const badges = { 1: 'warning', 2: 'success', 3: 'danger', 4: 'neutral' }
watch(
  [
    () => route.query.year,
    () => auth.identity?.id,
    () => auth.identity?.company_id,
    () => auth.csrfToken,
    reload,
  ],
  async ([year], previous, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    if (!saving.value) selected.value = null
    if (previous[4] === reload.value) notice.value = null
    result.value = null
    error.value = ''
    if (!auth.csrfToken || auth.role !== 'employee') return
    try {
      const { data } = await api.get('employee-leave', {
        params: year === undefined ? {} : { year: typeof year === 'string' ? year : '' },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      years.value = data.years.map((value) => ({ value, label: String(value) }))
      result.value = data
    } catch (e) {
      if (!controller.signal.aborted) error.value = e.message
    }
  },
  { immediate: true },
)
</script>
<template>
  <section class="history">
    <PageHeader title="Đơn nghỉ của tôi" />
    <div class="tools">
      <BaseSelect
        v-if="years.length"
        id="leave-year"
        :disabled="saving"
        label="Năm"
        :model-value="Number(route.query.year || years[0].value)"
        :options="years"
        @update:model-value="(year) => router.replace({ query: { year } })"
      />
      <RouterLink to="/employee/leave/new">Tạo đơn nghỉ phép</RouterLink>
    </div>
    <div v-if="notice" ref="feedback" tabindex="-1">
      <BaseAlert :variant="notice.variant">{{ notice.message }}</BaseAlert>
    </div>
    <BaseModal
      v-if="selected"
      :model-value="true"
      title="Hủy đơn nghỉ?"
      :description="
        '#' +
        selected.id +
        ' · ' +
        selected.type +
        ' · ' +
        selected.start_date +
        ' – ' +
        selected.end_date +
        ' · ' +
        selected.period
      "
      danger
      confirm-text="Hủy đơn"
      cancel-text="Quay lại"
      :loading="saving"
      @cancel="selected = null"
      @confirm="cancel"
    />
    <BaseAlert v-if="error" variant="danger"
      >{{ error }} <BaseButton @click="reload++">Thử lại</BaseButton>
      <RouterLink v-if="route.query.year !== undefined" to="/employee/leave"
        >Năm hiện tại</RouterLink
      ></BaseAlert
    >
    <p v-else-if="!result" role="status">Đang tải đơn nghỉ…</p>
    <template v-else>
      <div class="cards">
        <BaseCard v-for="(title, key) in cards" :key="key" :title="title"
          ><strong>{{ result.balance[key] }} ngày</strong></BaseCard
        >
      </div>
      <p v-if="result.year !== years[0].value">
        Hạn mức năm trước được tính theo chính sách hiện tại.
      </p>
      <BaseCard flush
        ><BaseTable
          :columns="columns"
          :rows="result.items"
          :caption="'Đơn nghỉ năm ' + result.year"
        >
          <template #cell-dates="{ row }"
            >{{ row.start_date
            }}<span v-if="row.start_date !== row.end_date"> – {{ row.end_date }}</span
            ><br />{{ row.period }}</template
          >
          <template #cell-status="{ row }"
            ><BaseBadge :variant="badges[row.status]">{{ row.status_label }}</BaseBadge>
            <div v-if="row.approved_at || row.approver">
              {{ row.approver || '—' }} · {{ row.approved_at || '—' }}
            </div>
            <div v-if="row.reject_reason">{{ row.reject_reason }}</div></template
          >
          <template #cell-action="{ row }"
            ><BaseButton
              v-if="row.can_cancel"
              variant="secondary"
              :loading="saving && selected?.id === row.id"
              :disabled="saving"
              @click="selected = row"
              >Hủy</BaseButton
            ></template
          >
          <template #empty>Chưa có đơn nghỉ trong năm này.</template>
        </BaseTable></BaseCard
      >
    </template>
  </section>
</template>
<style scoped>
.history,
.cards {
  display: grid;
  gap: 1rem;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
}
.cards {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
}
.tools {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
a {
  text-decoration: underline;
  padding-block: 0.75rem;
}
</style>
