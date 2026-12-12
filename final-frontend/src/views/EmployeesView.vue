<script setup>
import { inject, nextTick, onMounted, ref } from 'vue'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseBadge from '../components/common/BaseBadge.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { employeePageSize, employeeRequestKey, useEmployees } from '../composables/employees.js'

const request = inject(employeeRequestKey, undefined)
const { pagination, rows, loading, error, load, changePage } = useEmployees(request)
const heading = ref(null)
const columns = [
  { key: 'number', label: 'STT' },
  { key: 'code', label: 'Mã' },
  { key: 'name', label: 'Họ và tên', wrap: true },
  { key: 'department_name', label: 'Phòng ban', wrap: true },
  { key: 'job_title', label: 'Chức danh' },
  { key: 'level', label: 'Cấp bậc' },
  { key: 'skills', label: 'Kỹ năng', wrap: true },
  { key: 'contract_type', label: 'Hợp đồng' },
  { key: 'join_date', label: 'Ngày vào làm' },
  { key: 'status', label: 'Trạng thái' },
]

async function focusHeading() {
  await nextTick()
  heading.value?.$el.focus()
}

function retry() {
  load()
  focusHeading()
}

function selectPage(page) {
  changePage(page)
  focusHeading()
}

onMounted(() => load())
</script>

<template>
  <div class="employees">
    <PageHeader ref="heading" title="Danh sách nhân viên" tabindex="-1" />
    <BaseCard :flush="!loading && !error && rows.length > 0">
      <BaseLoading v-if="loading" label="Đang tải danh sách nhân viên…" />
      <div v-else-if="error" class="employees-error">
        <BaseAlert variant="error" title="Không tải được danh sách nhân viên" />
        <BaseButton variant="secondary" @click="retry">Thử lại</BaseButton>
      </div>
      <BaseEmpty v-else-if="pagination && !rows.length" title="Không có nhân viên" />
      <BaseTable
        v-else-if="rows.length"
        :columns="columns"
        :rows="rows"
        caption="Danh sách nhân viên"
      >
        <template #cell-name="{ row }"
          ><strong>{{ row.name }}</strong></template
        >
        <template #cell-join_date="{ row }">
          <time :datetime="row.join_date">{{ row.join_date }}</time>
        </template>
        <template #cell-status="{ row }">
          <BaseBadge :variant="row.status === 1 ? 'success' : 'neutral'">
            {{ row.status === 1 ? 'Đang làm' : 'Đã nghỉ việc' }}
          </BaseBadge>
        </template>
      </BaseTable>
      <div class="sr-only" role="status">
        <template v-if="!loading && !error && pagination?.total">
          {{ pagination.total }} nhân viên · Trang {{ pagination.page }} /
          {{ pagination.total_pages }}
        </template>
      </div>
      <BasePagination
        v-if="!error && !loading && pagination?.total"
        :page="pagination.page"
        :per-page="employeePageSize"
        :total="pagination.total"
        item-label="nhân viên"
        @update:page="selectPage"
      />
    </BaseCard>
  </div>
</template>

<style scoped>
.employees {
  min-width: 0;
}
.employees :deep(td.cell-wrap) {
  min-width: 8rem;
  overflow-wrap: anywhere;
}
.employees-error {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  white-space: normal;
}
</style>
