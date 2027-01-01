<script setup>
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseBadge from '../components/common/BaseBadge.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseChoice from '../components/common/BaseChoice.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BaseModal from '../components/common/BaseModal.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BaseTable from '../components/common/BaseTable.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { employeePageSizes, employeeRequestKey, useEmployees } from '../composables/employees.js'
import { useAuthStore } from '../stores/auth.js'

const request = inject(employeeRequestKey, undefined)
const router = useRouter()
const auth = request ? null : useAuthStore()
const sessionKey = auth
  ? () => auth.role === 'hr' && `${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
  : undefined
const {
  draft,
  pagination,
  rows,
  loading,
  error,
  load,
  changePage,
  search,
  clear,
  options,
  optionsLoading,
  optionsError,
  loadOptions,
  deleting,
  deleteNotice,
  deleteEmployee,
} = useEmployees(request, sessionKey)
const canDelete = computed(() => (sessionKey ? Boolean(sessionKey()) : Boolean(request)))
const deleteOpen = ref(false)
const deleteTarget = ref(null)
let focusAfterDelete = false
const heading = ref(null)
const keywordError = ref('')
const all = { value: '', label: 'Tất cả' }
const departmentOptions = computed(() => [all, ...(options.value?.departments ?? [])])
const jobTitleOptions = computed(() => [all, ...(options.value?.job_titles ?? [])])
const statusLabels = computed(() =>
  Object.fromEntries((options.value?.statuses ?? []).map(({ value, label }) => [value, label])),
)
const employeeColumns = [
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
const columns = computed(() =>
  canDelete.value ? [...employeeColumns, { key: 'actions', label: 'Thao tác' }] : employeeColumns,
)

function openDelete(employee) {
  if (!canDelete.value || deleting.value) return
  deleteTarget.value = employee
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!deleteOpen.value || !target || deleting.value) return
  const refreshed = await deleteEmployee(target.id)
  if (deleteTarget.value !== target) return
  focusAfterDelete = refreshed
  deleteOpen.value = false
}

function restoreFocusAfterDelete() {
  if (!focusAfterDelete) return
  focusAfterDelete = false
  focusHeading()
}

async function focusHeading() {
  await nextTick()
  heading.value?.$el.focus()
}

function retry() {
  load()
  focusHeading()
}

function selectPage({ page, perPage }) {
  changePage(page, perPage)
  focusHeading()
}

function submitSearch() {
  if ([...draft.q].length > 100 || draft.q.includes('\0')) {
    keywordError.value = draft.q.includes('\0')
      ? 'Từ khóa không hợp lệ.'
      : 'Không nhập quá 100 ký tự.'
    document.getElementById('employee-keyword')?.focus()
    return
  }
  search()
}

function clearSearch() {
  keywordError.value = ''
  clear()
  document.getElementById('employee-keyword')?.focus()
}

watch(
  () => draft.q,
  () => (keywordError.value = ''),
)
if (sessionKey) {
  watch(sessionKey, () => {
    deleteOpen.value = false
    deleteTarget.value = null
  })
}
onMounted(() => {
  load()
  loadOptions()
})
</script>

<template>
  <div class="employees">
    <PageHeader ref="heading" title="Danh sách nhân viên" tabindex="-1">
      <template v-if="router.hasRoute('hr-employee-registration')" #actions>
        <RouterLink
          class="button button--primary button--md"
          :to="{ name: 'hr-employee-registration' }"
        >
          Đăng ký nhân viên
        </RouterLink>
      </template>
    </PageHeader>
    <BaseCard flush>
      <form class="employee-filters" role="search" @submit.prevent="submitSearch">
        <div class="employee-fields">
          <BaseInput
            id="employee-keyword"
            v-model="draft.q"
            label="Từ khóa"
            placeholder="Mã, họ tên, email hoặc điện thoại"
            :error="keywordError"
          />
          <BaseSelect
            id="employee-department"
            v-model="draft.department"
            label="Phòng ban"
            :options="departmentOptions"
            :disabled="!options"
          />
          <BaseSelect
            id="employee-job-title"
            v-model="draft.job_title"
            label="Chức danh"
            :options="jobTitleOptions"
            :disabled="!options"
          />
        </div>
        <div v-if="options" class="employee-multi-filters">
          <details class="employee-skills">
            <summary>
              Kỹ năng <span v-if="draft.skill.length">({{ draft.skill.length }})</span>
            </summary>
            <fieldset class="employee-choices">
              <legend class="sr-only">Kỹ năng</legend>
              <BaseChoice
                v-for="(skill, index) in options.skills"
                :id="`employee-skill-${index}`"
                :key="skill.value"
                v-model="draft.skill"
                :value="skill.value"
                :label="skill.label"
              />
              <p v-if="!options.skills.length">Chưa có kỹ năng</p>
            </fieldset>
          </details>
          <fieldset class="employee-choices employee-statuses">
            <legend>Trạng thái</legend>
            <BaseChoice
              v-for="status in options.statuses"
              :id="`employee-status-${status.value}`"
              :key="status.value"
              v-model="draft.status"
              :value="status.value"
              :label="status.label"
            />
            <span v-if="!draft.status.length" role="status">Tất cả trạng thái</span>
          </fieldset>
        </div>
        <BaseLoading v-if="optionsLoading" label="Đang tải tùy chọn bộ lọc…" />
        <div v-else-if="optionsError" class="employees-error">
          <BaseAlert variant="error" title="Không tải được tùy chọn bộ lọc" />
          <BaseButton variant="secondary" @click="loadOptions">Tải lại bộ lọc</BaseButton>
        </div>
        <div class="employee-filter-actions">
          <BaseButton type="submit">Tìm kiếm</BaseButton>
          <BaseButton variant="secondary" @click="clearSearch">Xóa bộ lọc</BaseButton>
        </div>
      </form>
      <div v-if="deleteNotice" class="employee-delete-notice">
        <BaseAlert :variant="deleteNotice.variant" :title="deleteNotice.title" />
      </div>
      <BaseTable :columns="columns" :rows="rows" caption="Danh sách nhân viên" :loading="loading">
        <template #cell-name="{ row }">
          <RouterLink
            v-if="router.hasRoute('hr-employee-edit')"
            class="employee-name-link"
            :to="{ name: 'hr-employee-edit', params: { id: row.id } }"
          >
            {{ row.name }}
          </RouterLink>
          <strong v-else>{{ row.name }}</strong>
        </template>
        <template #cell-join_date="{ row }">
          <time :datetime="row.join_date">{{ row.join_date }}</time>
        </template>
        <template #cell-actions="{ row }">
          <RouterLink
            v-if="router.hasRoute('hr-employee-edit')"
            class="button button--ghost button--sm"
            :to="{ name: 'hr-employee-edit', params: { id: row.id } }"
            :aria-label="`Sửa nhân viên ${row.name} (${row.code})`"
          >
            Sửa
          </RouterLink>
          <BaseButton
            variant="ghost"
            size="sm"
            :aria-label="`Xóa nhân viên ${row.name} (${row.code})`"
            :disabled="deleting"
            @click="openDelete(row)"
          >
            Xóa
          </BaseButton>
        </template>
        <template #cell-status="{ row }">
          <BaseBadge :variant="row.status === 1 ? 'success' : 'neutral'">
            {{ statusLabels[row.status] ?? '—' }}
          </BaseBadge>
        </template>
        <template #empty>
          <div v-if="error" class="employees-error">
            <BaseAlert variant="error" title="Không tải được danh sách nhân viên" />
            <BaseButton variant="secondary" @click="retry">Thử lại</BaseButton>
          </div>
          <BaseEmpty v-else title="Không tìm thấy nhân viên" />
        </template>
      </BaseTable>
      <div class="sr-only" role="status">
        <template v-if="pagination">
          {{ pagination.total }} nhân viên · Trang {{ pagination.page }} /
          {{ pagination.total_pages }}
        </template>
      </div>
      <BasePagination
        v-if="pagination"
        :page="pagination.page"
        :per-page="pagination.per_page"
        :total="pagination.total"
        :page-sizes="employeePageSizes"
        item-label="nhân viên"
        @change="selectPage"
      />
    </BaseCard>
    <BaseModal
      v-model="deleteOpen"
      title="Xóa nhân viên"
      :description="
        deleteTarget
          ? `Bạn có chắc chắn muốn xóa nhân viên ${deleteTarget.name} (${deleteTarget.code})?`
          : ''
      "
      confirm-text="Xóa"
      danger
      :loading="deleting"
      @confirm="confirmDelete"
      @close="restoreFocusAfterDelete"
    />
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
.employee-name-link {
  color: var(--primary);
  font-weight: 600;
  text-decoration: underline;
}
.employee-filters {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
  border-bottom: 1px solid var(--line);
}
.employee-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: var(--space-3);
}
.employee-multi-filters,
.employee-filter-actions,
.employee-choices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.employee-multi-filters {
  align-items: start;
}
.employee-skills,
.employee-statuses {
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
.employee-skills summary {
  cursor: pointer;
  font-weight: 600;
}
.employee-skills[open] .employee-choices {
  padding-top: var(--space-2);
}
.employee-statuses legend {
  padding-inline: var(--space-1);
  font-weight: 600;
}
.employees :deep(.table-scroll:focus-visible) {
  outline-offset: -2px;
}
.employees-error {
  display: grid;
  justify-items: start;
  gap: var(--space-3);
  white-space: normal;
}
.employee-delete-notice {
  padding: var(--space-3) var(--space-4);
}
</style>
