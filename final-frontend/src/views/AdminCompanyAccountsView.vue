<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  companyAccountStatuses,
  useAdminCompanyAccounts,
} from '@/composables/admin-company-accounts'
import PageHeader from '@/components/layout/PageHeader.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseChoice from '@/components/common/BaseChoice.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseTable from '@/components/common/BaseTable.vue'
import BasePagination from '@/components/common/BasePagination.vue'
import BaseAvatar from '@/components/common/BaseAvatar.vue'
import BaseBadge from '@/components/common/BaseBadge.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseEmpty from '@/components/common/BaseEmpty.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import {
  companyAccountActions,
  useCompanyAccountActions,
} from '@/composables/admin-company-account-actions'

const auth = useAuthStore()
const sessionKey = () =>
  auth.authenticated && auth.role === 'admin'
    ? `${auth.identity.id}:${auth.csrfToken}:${auth.invalidationVersion}`
    : null
const {
  filters,
  pagination,
  rows,
  loading,
  error,
  fieldError,
  load,
  applyFilters,
  resetFilters,
  changePage,
  refreshAfterAction,
} = useAdminCompanyAccounts(undefined, sessionKey)
const actions = useCompanyAccountActions({ sessionKey, refresh: refreshAfterAction })
const { busy: actionBusy, error: actionError, notice, warning, confirmation } = actions
const dialogOpen = computed({
  get: () => !!actions.target.value,
  set: (open) => {
    if (!open) actions.cancel()
  },
})
let trigger
function openAction(action, row, event) {
  trigger = event.currentTarget
  actions.open(action, row)
}
async function confirmAction() {
  const current = ++viewAction
  const session = sessionKey()
  await actions.confirm()
  await nextTick()
  if (current !== viewAction || session !== sessionKey()) return
  if (!actions.target.value && trigger && !trigger.isConnected) table.value?.$el.focus()
}
async function verifyList() {
  actions.cancel()
  try {
    await auth.initialize({ force: true })
  } catch {
    /* Store and list expose retryable failures. */
  }
  if (sessionKey()) await run(refreshAfterAction)
}
const table = ref(null)
const columns = [
  { key: 'position', label: 'STT' },
  { key: 'avatar', label: 'Avatar' },
  { key: 'email', label: 'Email', wrap: true },
  { key: 'name', label: 'Tên hiển thị', wrap: true },
  { key: 'status', label: 'Trạng thái' },
  { key: 'created', label: 'Ngày đăng ký' },
  { key: 'actions', label: 'Thao tác' },
]
let viewAction = 0
onBeforeUnmount(() => viewAction++)
async function run(operation) {
  const current = ++viewAction
  const session = sessionKey()
  await operation()
  await nextTick()
  if (current !== viewAction || session !== sessionKey()) return
  if (fieldError.value) document.getElementById('accounts-keyword')?.focus()
  else table.value?.$el.focus()
}
onMounted(load)
</script>

<template>
  <div class="company-accounts">
    <PageHeader
      title="Tài khoản công ty"
      description="Tìm kiếm tài khoản HR của các công ty trong hệ thống."
    />
    <BaseCard>
      <form class="accounts-filters" novalidate @submit.prevent="!actionBusy && run(applyFilters)">
        <BaseSelect
          id="accounts-status"
          v-model="filters.status"
          label="Trạng thái"
          :options="companyAccountStatuses"
          :disabled="actionBusy"
        />
        <BaseInput
          id="accounts-keyword"
          v-model="filters.q"
          label="Từ khóa"
          placeholder="Email hoặc tên hiển thị"
          maxlength="100"
          :error="fieldError"
          :disabled="actionBusy"
        />
        <BaseChoice
          id="accounts-reset"
          v-model="filters.reset_requested"
          label="Yêu cầu reset"
          :disabled="actionBusy"
        />
        <div class="accounts-filter-actions">
          <BaseButton type="submit" :loading="loading" :disabled="actionBusy">Tìm kiếm</BaseButton>
          <BaseButton variant="secondary" :disabled="actionBusy" @click="run(resetFilters)"
            >Xóa bộ lọc</BaseButton
          >
        </div>
      </form>
    </BaseCard>
    <BaseAlert v-if="notice" class="accounts-notice" :variant="warning ? 'warning' : 'success'">{{
      notice
    }}</BaseAlert>
    <BaseCard flush>
      <div class="accounts-summary" role="status">
        <span v-if="pagination">Số tài khoản tìm thấy: {{ pagination.total }}</span>
        <span v-else-if="loading">Đang tải danh sách tài khoản…</span>
      </div>
      <BaseTable
        ref="table"
        caption="Danh sách tài khoản công ty"
        :columns="columns"
        :rows="rows"
        :loading="loading"
      >
        <template #cell-avatar="{ row }"
          ><BaseAvatar :src="row.avatarUrl" :alt="`Ảnh đại diện ${row.name}`"
        /></template>
        <template #cell-name="{ row }"
          ><strong>{{ row.name }}</strong></template
        >
        <template #cell-status="{ row }">
          <div class="accounts-status">
            <BaseBadge :variant="row.statusVariant">{{ row.statusLabel }}</BaseBadge>
            <span v-if="row.reset_requested === 1" class="accounts-pending">Yêu cầu reset</span>
          </div>
        </template>
        <template #cell-created="{ row }"
          ><time :datetime="row.created.replace(' ', 'T')">{{ row.created }}</time></template
        >
        <template #cell-actions="{ row }">
          <div class="account-actions">
            <BaseButton
              v-for="action in companyAccountActions(row)"
              :key="action"
              variant="ghost"
              size="sm"
              :disabled="actionBusy"
              :aria-label="`${action === 'lock' ? 'Khóa' : action === 'unlock' ? 'Mở khóa' : 'Xóa'} tài khoản ${row.email}`"
              @click="openAction(action, row, $event)"
              >{{
                action === 'lock' ? 'Khóa' : action === 'unlock' ? 'Mở khóa' : 'Xóa'
              }}</BaseButton
            >
          </div>
        </template>
        <template #empty>
          <div v-if="error" class="accounts-error">
            <BaseAlert variant="danger">{{ error }}</BaseAlert>
            <BaseButton variant="secondary" @click="run(refreshAfterAction)">Thử lại</BaseButton>
          </div>
          <BaseEmpty
            v-else-if="pagination?.page > pagination?.total_pages"
            title="Không có tài khoản ở trang này"
          >
            <BaseButton
              variant="secondary"
              @click="run(() => changePage({ page: 1, perPage: pagination.per_page }))"
              >Về trang đầu</BaseButton
            >
          </BaseEmpty>
          <BaseEmpty
            v-else
            title="Không tìm thấy tài khoản"
            description="Thử thay đổi hoặc xóa bộ lọc tìm kiếm."
          />
        </template>
      </BaseTable>
      <BasePagination
        v-if="pagination"
        :page="pagination.page"
        :per-page="pagination.per_page"
        :total="pagination.total"
        :page-sizes="[10, 20]"
        item-label="tài khoản"
        @change="(value) => run(() => changePage(value))"
      />
    </BaseCard>
    <BaseModal
      v-model="dialogOpen"
      :title="confirmation?.title || 'Tài khoản công ty'"
      :description="confirmation?.description || ''"
      :loading="actionBusy"
    >
      <p class="account-confirm-message">{{ confirmation?.message }}</p>
      <BaseAlert v-if="actionError" variant="danger">{{ actionError }}</BaseAlert>
      <template #actions>
        <BaseButton variant="secondary" :disabled="actionBusy" @click="actions.cancel()">{{
          actionError ? 'Đóng' : 'Hủy'
        }}</BaseButton>
        <BaseButton v-if="actionError" variant="primary" @click="verifyList"
          >Tải lại danh sách</BaseButton
        >
        <BaseButton
          v-else
          :variant="confirmation?.danger ? 'danger' : 'primary'"
          :loading="actionBusy"
          data-account-confirm
          @click="confirmAction"
          >{{ confirmation?.label }}</BaseButton
        >
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
.company-accounts {
  min-width: 0;
}
.company-accounts > .card + .card {
  margin-top: var(--space-4);
}
.accounts-filters {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) minmax(200px, 2fr) auto;
  gap: var(--space-4);
  align-items: center;
}
.accounts-filter-actions {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.accounts-summary {
  padding: var(--space-3) var(--space-4);
  color: var(--muted);
  font-weight: 600;
}
.accounts-status,
.accounts-error {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
}
.accounts-pending {
  color: var(--muted);
  font-size: 12px;
}
.account-actions {
  display: flex;
  gap: var(--space-1);
}
.accounts-notice {
  margin-top: var(--space-4);
}
.accounts-notice + .card {
  margin-top: var(--space-4);
}
.account-confirm-message {
  margin-bottom: var(--space-4);
  overflow-wrap: anywhere;
}
.accounts-error {
  max-width: calc(100vw - 4 * var(--space-4));
  white-space: normal;
}
.company-accounts :deep(td.cell-wrap) {
  min-width: 10rem;
  max-width: 20rem;
  overflow-wrap: anywhere;
  white-space: normal;
}
.company-accounts :deep(.table-scroll:focus-visible) {
  outline-offset: -2px;
}
@media (max-width: 767px) {
  .accounts-filters {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 360px) {
  .company-accounts :deep(.pager-controls) {
    width: 100%;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .company-accounts :deep(.page-size) {
    flex-basis: 100%;
    justify-content: space-between;
  }
}
</style>
