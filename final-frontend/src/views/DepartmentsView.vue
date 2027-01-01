<script setup>
import { inject, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseEmpty from '../components/common/BaseEmpty.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseModal from '../components/common/BaseModal.vue'
import BasePagination from '../components/common/BasePagination.vue'
import BaseTable from '../components/common/BaseTable.vue'
import DepartmentForm from '../components/departments/DepartmentForm.vue'
import PageHeader from '../components/layout/PageHeader.vue'
import { departmentRequestKey, useDepartments } from '../composables/departments.js'
import { api } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'

const router = useRouter()
const route = useRoute()
const createRoute = 'hr-departments-create'
const editRoute = 'hr-departments-edit'
const previewRequest = inject(departmentRequestKey, undefined)
const request = previewRequest ?? api
const management = router.hasRoute(editRoute)
const auth = previewRequest ? null : useAuthStore()
const sessionKey = () =>
  previewRequest
    ? 'preview'
    : auth.authenticated
      ? `${auth.role}:${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
      : null
const pageFromRoute = Number(route.query.page)
const initial = management
  ? {
      page:
        Number.isInteger(pageFromRoute) && pageFromRoute > 0 && pageFromRoute <= 1000000
          ? pageFromRoute
          : 1,
      per_page: route.query.per_page === '20' ? 20 : 10,
      ...(typeof route.query.q === 'string' && route.query.q ? { q: route.query.q } : {}),
    }
  : undefined
const { pagination, rows, loading, error, keyword, filters, load, changePage, search } =
  useDepartments(request.get, sessionKey, initial)
const pageSizes = [10, 20]
const columns = [
  { key: 'position', label: 'STT' },
  { key: 'code', label: 'Mã' },
  { key: 'name', label: 'Tên phòng ban', wrap: true },
  { key: 'manager_name', label: 'Trưởng phòng' },
  { key: 'employee_count', label: 'Số nhân viên đang làm' },
  ...(management ? [{ key: 'actions', label: 'Thao tác' }] : []),
]

const table = ref(null)
const editor = ref(null)
const editorOpen = ref(false)
const editorRefreshing = ref(false)
const editingId = ref(null)
const createdDepartmentName = ref('')
const updatedDepartmentName = ref('')
const deletedDepartmentName = ref('')
const selected = ref(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const deleteUncertain = ref(false)
const keywordError = ref('')
let deleteEpoch = 0
watch(
  sessionKey,
  () => {
    deleteEpoch++
    createdDepartmentName.value = updatedDepartmentName.value = deletedDepartmentName.value = ''
    deleting.value = deleteOpen.value = false
    editorOpen.value = false
    editorRefreshing.value = false
    editingId.value = null
    selected.value = null
  },
  { flush: 'sync' },
)
watch(keyword, () => (keywordError.value = ''), { flush: 'sync' })
onScopeDispose(() => {
  deleteEpoch++
})

async function focusTable() {
  await nextTick()
  table.value?.$el.focus()
}

function openEditor(event, id = null) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  event.currentTarget.focus()
  createdDepartmentName.value = updatedDepartmentName.value = deletedDepartmentName.value = ''
  editingId.value = id
  editorOpen.value = true
}

async function closeEditor() {
  if (!editorOpen.value || editor.value?.saving || editorRefreshing.value) return
  if (editor.value?.uncertain) await refreshAfterSave()
  else editorOpen.value = false
}

async function refreshAfterSave() {
  const owner = sessionKey()
  const id = editingId.value
  editorRefreshing.value = true
  await load()
  if (!owner || owner !== sessionKey() || !editorOpen.value) return
  editorRefreshing.value = false
  editorOpen.value = false
  await nextTick()
  if (id !== null && owner === sessionKey()) {
    const trigger = table.value?.$el.querySelector(`[data-department-edit="${id}"]`)
    if (trigger) trigger.focus()
    else await focusTable()
  }
}

async function savedDepartment({ name }) {
  deletedDepartmentName.value = ''
  createdDepartmentName.value = editingId.value === null ? name : ''
  updatedDepartmentName.value = editingId.value === null ? '' : name
  await refreshAfterSave()
}

function retry() {
  load()
  focusTable()
}

function selectPage(selection) {
  changePage(selection)
  focusTable()
}

async function clearKeyword() {
  keyword.value = ''
  search()
  await nextTick()
  document.getElementById('department-keyword')?.focus()
}

function submitSearch() {
  if ([...keyword.value.trim()].length > 100) {
    keywordError.value = 'Không nhập quá 100 ký tự.'
    document.getElementById('department-keyword')?.focus()
    return
  }
  search()
}

function openDelete(row) {
  selected.value = row
  deleteError.value = ''
  deleteUncertain.value = false
  deleteOpen.value = true
}

async function deleteDepartment() {
  if (!sessionKey() || !selected.value || deleting.value || deleteUncertain.value) return
  const { id, name } = selected.value
  const owner = deleteEpoch
  deleting.value = true
  deleteError.value = ''
  try {
    const result = await request.delete('department', { params: { id } })
    if (owner !== deleteEpoch) return
    if (result?.success !== true || result.code !== 200 || result.data?.id !== id)
      throw new Error('Unconfirmed delete response')
    createdDepartmentName.value = updatedDepartmentName.value = ''
    deletedDepartmentName.value = name
    deleteOpen.value = false
    await load()
    if (owner === deleteEpoch) await focusTable()
  } catch (error) {
    if (owner !== deleteEpoch) return
    const blockedMessage = 'Phòng ban còn nhân viên, không thể xóa.'
    deleteUncertain.value = !error.status || error.status >= 500 || error.status < 300
    if (deleteUncertain.value)
      deleteError.value = 'Chưa thể xác nhận đã xóa. Hãy tải lại danh sách để kiểm tra.'
    else if (error.status === 409 && error.message === blockedMessage)
      deleteError.value = blockedMessage
    else if (error.status === 404)
      deleteError.value = 'Không tìm thấy phòng ban. Hãy tải lại danh sách để kiểm tra.'
    else deleteError.value = 'Không thể xóa phòng ban. Vui lòng thử lại.'
  } finally {
    if (owner === deleteEpoch) deleting.value = false
  }
}

async function checkDeleteResult() {
  deleteOpen.value = false
  await load()
  await focusTable()
}

onMounted(() => {
  const historyState = window.history.state
  const name = historyState?.createdDepartmentName
  const updatedName = management ? historyState?.updatedDepartmentName : undefined
  if (typeof name === 'string' || typeof updatedName === 'string') {
    if (typeof name === 'string') createdDepartmentName.value = name
    if (typeof updatedName === 'string') updatedDepartmentName.value = updatedName
    window.history.replaceState(
      { ...historyState, createdDepartmentName: null, updatedDepartmentName: null },
      '',
    )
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
        <RouterLink v-slot="{ href }" :to="{ name: createRoute, query: filters }" custom>
          <a class="button button--primary button--md" :href="href" @click="openEditor($event)">
            Thêm phòng ban
          </a>
        </RouterLink>
      </template>
    </PageHeader>

    <BaseAlert v-if="createdDepartmentName" variant="success" title="Tạo phòng ban thành công">
      Đã lưu phòng ban {{ createdDepartmentName }}.
    </BaseAlert>
    <BaseAlert v-if="updatedDepartmentName" variant="success" title="Cập nhật phòng ban thành công">
      Đã lưu phòng ban {{ updatedDepartmentName }}.
    </BaseAlert>
    <BaseAlert v-if="deletedDepartmentName" variant="success" title="Xóa phòng ban thành công">
      Đã xóa phòng ban {{ deletedDepartmentName }}.
    </BaseAlert>

    <BaseCard flush>
      <form
        v-if="management"
        class="departments-search"
        role="search"
        @submit.prevent="submitSearch"
      >
        <BaseInput
          id="department-keyword"
          v-model="keyword"
          label="Từ khóa"
          placeholder="Nhập mã hoặc tên phòng ban"
          :error="keywordError"
        />
        <div class="sample-row">
          <BaseButton type="submit">Tìm kiếm</BaseButton>
          <BaseButton variant="secondary" :disabled="!keyword && !filters.q" @click="clearKeyword">
            Xóa bộ lọc
          </BaseButton>
        </div>
      </form>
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
        <template v-if="management" #cell-actions="{ row }">
          <div class="department-row-actions">
            <RouterLink
              v-slot="{ href }"
              :to="{ name: editRoute, params: { id: row.id }, query: filters }"
              custom
            >
              <a
                class="button button--ghost button--sm"
                :href="href"
                :aria-label="`Sửa phòng ban ${row.code}`"
                :data-department-edit="row.id"
                @click="openEditor($event, row.id)"
                >Sửa</a
              >
            </RouterLink>
            <BaseButton
              variant="ghost"
              size="sm"
              :aria-label="`Xóa phòng ban ${row.code}`"
              @click="openDelete(row)"
            >
              Xóa
            </BaseButton>
          </div>
        </template>
        <template #empty>
          <div v-if="error" class="departments-error">
            <BaseAlert variant="danger" title="Không tải được danh sách phòng ban">
              Vui lòng thử lại.
            </BaseAlert>
            <BaseButton variant="secondary" @click="retry">Thử lại</BaseButton>
          </div>
          <BaseEmpty
            v-else-if="filters.q"
            title="Không tìm thấy phòng ban"
            description="Thử tìm bằng mã hoặc tên khác."
          />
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
    <BaseModal
      v-if="editorOpen"
      :model-value="true"
      class="department-modal"
      hide-actions
      :title="editingId === null ? 'Tạo phòng ban' : 'Sửa phòng ban'"
      :loading="editor?.saving || editorRefreshing"
      @update:model-value="closeEditor"
    >
      <DepartmentForm
        ref="editor"
        in-modal
        :department-id="editingId === null ? undefined : String(editingId)"
        :on-saved="savedDepartment"
        @cancel="closeEditor"
      />
    </BaseModal>
    <BaseModal
      v-if="management"
      v-model="deleteOpen"
      title="Xóa phòng ban"
      :description="
        selected ? `Bạn có chắc chắn muốn xóa phòng ban ${selected.code} – ${selected.name}?` : ''
      "
      :loading="deleting"
    >
      <BaseAlert v-if="deleteError" variant="danger">{{ deleteError }}</BaseAlert>
      <template #actions>
        <BaseButton variant="secondary" :disabled="deleting" @click="deleteOpen = false">
          {{ deleteUncertain ? 'Đóng' : 'Hủy' }}
        </BaseButton>
        <BaseButton v-if="deleteUncertain" @click="checkDeleteResult">Tải lại danh sách</BaseButton>
        <BaseButton v-else variant="danger" :loading="deleting" @click="deleteDepartment">
          {{ deleting ? 'Đang xóa…' : 'Xóa phòng ban' }}
        </BaseButton>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.departments {
  min-width: 0;
}
.department-modal {
  width: min(780px, calc(100% - 32px));
}
.departments-summary:not(:empty) {
  padding: var(--space-3) var(--space-4);
  color: var(--muted);
  font-weight: 600;
}
.departments-search {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3);
  padding: var(--space-4);
  border-bottom: 1px solid var(--line);
}
.departments-search > :first-child {
  flex: 1 1 16rem;
  max-width: 28rem;
}
.department-row-actions {
  display: flex;
  gap: var(--space-2);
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
