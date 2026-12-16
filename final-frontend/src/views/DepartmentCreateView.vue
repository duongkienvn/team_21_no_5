<script setup>
import { computed, inject, nextTick, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTextarea from '@/components/common/BaseTextarea.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { useDepartmentCreate } from '../composables/department-create.js'
import { departmentRequestKey } from '../composables/departments.js'
import { useAuthStore } from '../stores/auth.js'

const props = defineProps({ departmentId: { type: String, default: undefined } })
const router = useRouter()
const route = useRoute()
const request = inject(departmentRequestKey, undefined)
const auth = request ? null : useAuthStore()
const sessionKey = () =>
  request
    ? 'preview'
    : auth.authenticated
      ? `${auth.role}:${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
      : null
const editing = computed(() => props.departmentId !== undefined)
const listLocation = computed(() => ({
  name: 'hr-departments',
  ...(editing.value ? { query: route.query } : {}),
}))
const {
  form,
  errors,
  saveError,
  saving,
  uncertain,
  created,
  managers,
  managerOptions,
  loadingManagers,
  managerError,
  invalidManager,
  previousManager,
  detailError,
  loadingDetail,
  refreshDetail,
  refreshManagers,
  submit: save,
} = useDepartmentCreate({
  request,
  id: () => (editing.value ? Number(props.departmentId) : undefined),
  sessionKey,
  onCreated: (department) =>
    router.push({
      ...listLocation.value,
      state: editing.value
        ? { updatedDepartmentName: department.name }
        : { createdDepartmentName: department.name },
    }),
})
const formElement = ref(null)
const alert = ref(null)
const descriptionLength = computed(() => [...form.description.trim()].length)

async function submit() {
  const context = sessionKey()
  if ((await save()) || context !== sessionKey()) return
  await nextTick()
  const field = formElement.value?.querySelector('[aria-invalid="true"]')
  if (field) field.focus()
  else alert.value?.$el.focus()
}
function cancel() {
  router.push(listLocation.value)
}
async function retryManagers() {
  const context = sessionKey()
  await refreshManagers()
  await nextTick()
  if (context === sessionKey() && !managerError.value)
    formElement.value?.querySelector('#department-manager')?.focus()
}
onMounted(() => {
  refreshManagers()
  if (editing.value) refreshDetail()
})
</script>

<template>
  <PageHeader eyebrow="Phòng ban" :title="editing ? 'Sửa phòng ban' : 'Tạo phòng ban'" />
  <div class="stack department-create">
    <BaseAlert
      v-if="created"
      variant="success"
      :title="editing ? 'Cập nhật phòng ban thành công' : 'Tạo phòng ban thành công'"
    >
      Đã lưu phòng ban {{ created.name }}.
      <RouterLink :to="listLocation">Xem danh sách phòng ban</RouterLink>
    </BaseAlert>
    <BaseAlert v-if="saveError" ref="alert" variant="danger" tabindex="-1">
      {{ saveError }}
      <RouterLink v-if="uncertain" :to="listLocation">Kiểm tra danh sách phòng ban</RouterLink>
    </BaseAlert>
    <BaseCard v-if="loadingDetail" title="Thông tin phòng ban">
      <BaseLoading label="Đang tải thông tin phòng ban…" />
    </BaseCard>
    <BaseCard v-else-if="detailError" title="Thông tin phòng ban">
      <div class="stack">
        <BaseAlert variant="danger">{{ detailError }}</BaseAlert>
        <div class="sample-row">
          <BaseButton variant="secondary" @click="cancel">Quay lại</BaseButton>
          <BaseButton @click="refreshDetail">Thử lại</BaseButton>
        </div>
      </div>
    </BaseCard>
    <BaseCard v-else title="Thông tin phòng ban">
      <form ref="formElement" class="stack" novalidate @submit.prevent="submit">
        <div class="form-grid">
          <BaseInput
            id="department-code"
            v-model="form.code"
            label="Mã phòng ban"
            required
            autocapitalize="characters"
            spellcheck="false"
            placeholder="Ví dụ: HCNS"
            hint="Chỉ dùng A–Z và 0–9, tối đa 10 ký tự."
            :error="errors.code"
            :disabled="saving"
          />
          <BaseInput
            id="department-name"
            v-model="form.name"
            label="Tên phòng ban"
            required
            placeholder="Ví dụ: Hành chính nhân sự"
            :error="errors.name"
            :disabled="saving"
          />
          <div class="stack">
            <BaseSelect
              id="department-manager"
              v-model="form.manager_id"
              label="Trưởng phòng"
              :options="managerOptions"
              :error="errors.manager_id"
              :disabled="saving || loadingManagers || !!managerError"
            />
            <BaseLoading v-if="loadingManagers" label="Đang tải danh sách trưởng phòng…" />
            <BaseAlert
              v-else-if="invalidManager && form.manager_id === previousManager.id"
              variant="warning"
            >
              Trưởng phòng hiện tại không còn hợp lệ. Chọn trưởng phòng khác hoặc chọn “Chưa chỉ
              định trưởng phòng”.
            </BaseAlert>
            <p v-else-if="!managerError && !managers.length" class="field-hint" role="status">
              Chưa có nhân viên đang làm. Bạn có thể lưu mà không chọn trưởng phòng.
            </p>
            <div v-if="!loadingManagers && managerError" class="stack">
              <BaseAlert variant="danger">{{ managerError }}</BaseAlert>
              <div>
                <BaseButton variant="secondary" size="sm" :disabled="saving" @click="retryManagers">
                  Tải lại danh sách trưởng phòng
                </BaseButton>
              </div>
            </div>
          </div>
          <div class="full-width">
            <BaseTextarea
              id="department-description"
              v-model="form.description"
              label="Mô tả"
              rows="4"
              :hint="`${descriptionLength}/500 ký tự`"
              :error="errors.description"
              :disabled="saving"
            />
          </div>
        </div>
        <div class="sample-row department-actions">
          <BaseButton variant="secondary" :disabled="saving" @click="cancel">{{
            created ? 'Quay lại' : 'Hủy'
          }}</BaseButton>
          <BaseButton
            type="submit"
            :loading="saving"
            :disabled="uncertain || !!created || (editing && (loadingManagers || !!managerError))"
            >{{ saving ? 'Đang lưu…' : 'Lưu' }}</BaseButton
          >
        </div>
      </form>
    </BaseCard>
  </div>
</template>

<style scoped>
.department-create {
  max-width: 780px;
}
.department-actions {
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  padding-top: var(--space-4);
}
</style>
