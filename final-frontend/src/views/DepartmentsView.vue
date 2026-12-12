<script setup>
import { computed, inject, nextTick, onMounted, onScopeDispose, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { api } from '../services/api.js'

const router = useRouter()
const createRoute = 'hr-departments-create'
const request = inject('departments:get', api.get)
const pageSizes = [10, 20]
const columns = [
  { key: 'position', label: 'STT' },
  { key: 'code', label: 'Mã' },
  { key: 'name', label: 'Tên phòng ban', wrap: true },
  { key: 'manager_name', label: 'Trưởng phòng' },
  { key: 'employee_count', label: 'Số nhân viên đang làm' },
]

const selection = ref({ page: 1, per_page: 10 })
const result = ref(null)
const loading = ref(true)
const error = ref(false)
const table = ref(null)
const createdDepartmentName = ref('')
let pending

const rows = computed(() => {
  if (error.value || !result.value) return []
  const { items, pagination } = result.value
  const offset = (pagination.page - 1) * pagination.per_page
  return items.map((item, index) => ({
    ...item,
    position: offset + index + 1,
    manager_name: item.manager_name ?? '—',
  }))
})

async function load() {
  pending?.abort()
  const controller = new AbortController()
  pending = controller
  loading.value = true
  error.value = false
  try {
    const { data } = await request('departments', {
      params: selection.value,
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    if (!Array.isArray(data?.items) || !data.pagination) throw new Error('Invalid department list')
    result.value = data
    selection.value = { page: data.pagination.page, per_page: data.pagination.per_page }
  } catch {
    if (!controller.signal.aborted) error.value = true
  } finally {
    if (pending === controller) {
      pending = undefined
      loading.value = false
    }
  }
}

function changePage({ page, perPage }) {
  selection.value = { page, per_page: perPage }
  load()
}

async function retry() {
  load()
  await nextTick()
  table.value?.$el.focus()
}

onMounted(() => {
  const historyState = window.history.state
  const name = historyState?.createdDepartmentName
  if (typeof name === 'string' && name) {
    createdDepartmentName.value = name
    window.history.replaceState({ ...historyState, createdDepartmentName: null }, '')
  }
  load()
})
onScopeDispose(() => pending?.abort())
</script>

<template>
  <div class="departments">
    <PageHeader
      title="Phòng ban"
      description="Xem trưởng phòng và số nhân viên đang làm theo phòng ban."
    >
      <template v-if="router.hasRoute(createRoute)" #actions>
        <RouterLink class="button button--primary button--md" :to="{ name: createRoute }">
          Thêm phòng ban
        </RouterLink>
      </template>
    </PageHeader>

    <BaseAlert v-if="createdDepartmentName" variant="success" title="Tạo phòng ban thành công">
      Đã tạo phòng ban “{{ createdDepartmentName }}”.
    </BaseAlert>

    <BaseCard flush>
      <div class="departments-summary" role="status">
        <span v-if="result && !error">{{ result.pagination.total }} phòng ban</span>
      </div>
      <BaseTable
        ref="table"
        caption="Danh sách phòng ban"
        :columns="columns"
        :rows="rows"
        :loading="loading"
      >
        <template #empty>
          <div v-if="error" class="departments-error">
            <BaseAlert variant="danger" title="Không tải được danh sách phòng ban">
              Vui lòng thử lại.
            </BaseAlert>
            <BaseButton variant="secondary" @click="retry">Thử lại</BaseButton>
          </div>
          <BaseEmpty v-else title="Chưa có phòng ban" />
        </template>
      </BaseTable>
      <BasePagination
        v-if="result"
        :page="selection.page"
        :per-page="selection.per_page"
        :total="result.pagination.total"
        :page-sizes="pageSizes"
        @change="changePage"
      />
    </BaseCard>
  </div>
</template>

<style scoped>
.departments {
  min-width: 0;
}
.departments-summary:not(:empty) {
  padding: 12px 16px;
  color: var(--muted);
  font-weight: 600;
}
.departments :deep(.table-scroll:focus-visible) {
  outline-offset: -2px;
}
.departments :deep(td:first-child),
.departments :deep(td:last-child) {
  font-variant-numeric: tabular-nums;
}
.departments-error {
  display: grid;
  justify-items: start;
  gap: 12px;
  white-space: normal;
}
</style>
