<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTextarea from '@/components/common/BaseTextarea.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { useDepartmentCreate } from '../composables/department-create.js'
import { useAuthStore } from '../stores/auth.js'

const router = useRouter()
const auth = useAuthStore()
const sessionKey = () =>
  auth.authenticated
    ? `${auth.role}:${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
    : null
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
  refreshManagers,
  submit: save,
} = useDepartmentCreate({
  sessionKey,
  onCreated: (department) =>
    router.push({
      name: 'hr-departments',
      state: { createdDepartmentName: department.name },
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
  router.push({ name: 'hr-departments' })
}
async function retryManagers() {
  const context = sessionKey()
  await refreshManagers()
  await nextTick()
  if (context === sessionKey() && !managerError.value)
    formElement.value?.querySelector('#department-manager')?.focus()
}
onMounted(refreshManagers)
</script>

<template>
  <PageHeader eyebrow="Phòng ban" title="Tạo phòng ban" />
  <div class="stack department-create">
    <BaseAlert v-if="created" variant="success" title="Tạo phòng ban thành công">
      Đã lưu phòng ban {{ created.name }}.
      <RouterLink :to="{ name: 'hr-departments' }">Xem danh sách phòng ban</RouterLink>
    </BaseAlert>
    <BaseAlert v-if="saveError" ref="alert" variant="danger" tabindex="-1">
      {{ saveError }}
      <RouterLink v-if="uncertain" :to="{ name: 'hr-departments' }"
        >Kiểm tra danh sách phòng ban</RouterLink
      >
    </BaseAlert>
    <BaseCard title="Thông tin phòng ban">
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
          <BaseButton type="submit" :loading="saving" :disabled="uncertain || !!created">{{
            saving ? 'Đang lưu…' : 'Lưu'
          }}</BaseButton>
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
