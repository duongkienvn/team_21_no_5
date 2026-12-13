<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { useDepartments } from '../composables/departments.js'
import { useAuthStore } from '../stores/auth.js'

const router = useRouter()
const createRoute = 'hr-departments-create'
const auth = useAuthStore()
const sessionKey = () =>
  auth.authenticated
    ? `${auth.role}:${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
    : null
const { pagination, rows, loading, error, load, changePage } = useDepartments(undefined, sessionKey)
const pageSizes = [10, 20]
const columns = [
  { key: 'position', label: 'STT' },
  { key: 'code', label: 'Mã' },
  { key: 'name', label: 'Tên phòng ban', wrap: true },
  { key: 'manager_name', label: 'Trưởng phòng' },
  { key: 'employee_count', label: 'Số nhân viên đang làm' },
]

const table = ref(null)
const createdDepartmentName = ref('')
watch(sessionKey, () => (createdDepartmentName.value = ''), { flush: 'sync' })

async function focusTable() {
  await nextTick()
  table.value?.$el.focus()
}

function retry() {
  load()
  focusTable()
}

function selectPage(selection) {
  changePage(selection)
  focusTable()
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
        <span v-if="pagination">{{ pagination.total }} phòng ban</span>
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
        v-if="pagination"
        :page="pagination.page"
        :per-page="pagination.per_page"
        :total="pagination.total"
        item-label="phòng ban"
        :page-sizes="pageSizes"
        @change="selectPage"
      />
    </BaseCard>
  </div>
</template>

<style scoped>
.departments {
  min-width: 0;
}
.departments-summary:not(:empty) {
  padding: var(--space-3) var(--space-4);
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
  gap: var(--space-3);
  white-space: normal;
}
</style>
