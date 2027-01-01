<script setup>
import { computed, inject, nextTick, onMounted, ref } from 'vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTextarea from '@/components/common/BaseTextarea.vue'
import { useDepartmentCreate } from '../../composables/department-create.js'
import { departmentRequestKey } from '../../composables/departments.js'
import { useAuthStore } from '../../stores/auth.js'

const props = defineProps({
  departmentId: { type: String, default: undefined },
  inModal: Boolean,
  onSaved: { type: Function, required: true },
})
const emit = defineEmits(['cancel'])
const request = inject(departmentRequestKey, undefined)
const auth = request ? null : useAuthStore()
const sessionKey = () =>
  request
    ? 'preview'
    : auth.authenticated
      ? `${auth.role}:${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}`
      : null
const editing = computed(() => props.departmentId !== undefined)
const {
  form,
  errors,
  saveError,
  saving,
  uncertain,
  checkingSave,
  saveCheck,
  checkSave,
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
  onCreated: (department) => props.onSaved(department),
})
const cardProps = computed(() => (props.inModal ? {} : { title: 'Thông tin phòng ban' }))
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
defineExpose({ saving, uncertain })

function cancel() {
  if (!saving.value) emit('cancel')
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
  <div class="stack department-create">
    <BaseAlert
      v-if="created && !inModal"
      variant="success"
      :title="editing ? 'Cập nhật phòng ban thành công' : 'Tạo phòng ban thành công'"
    >
      Đã lưu phòng ban {{ created.name }}.
      <slot name="success-link" />
    </BaseAlert>
    <BaseAlert v-if="saveError" ref="alert" variant="danger" tabindex="-1">
      {{ saveError }}
      <slot v-if="uncertain" name="uncertain-link" />
    </BaseAlert>
    <div v-if="uncertain && inModal" class="stack">
      <div>
        <BaseButton variant="secondary" :loading="checkingSave" @click="checkSave">
          Kiểm tra dữ liệu đã lưu
        </BaseButton>
      </div>
      <p v-if="saveCheck" class="field-hint" role="status">{{ saveCheck }}</p>
    </div>
    <component :is="inModal ? 'div' : BaseCard" v-bind="cardProps">
      <template v-if="loadingDetail">
        <BaseLoading label="Đang tải thông tin phòng ban…" />
      </template>
      <template v-else-if="detailError">
        <div class="stack">
          <BaseAlert variant="danger">{{ detailError }}</BaseAlert>
          <div class="sample-row">
            <BaseButton variant="secondary" @click="cancel">Quay lại</BaseButton>
            <BaseButton @click="refreshDetail">Thử lại</BaseButton>
          </div>
        </div>
      </template>
      <template v-else>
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
                  <BaseButton
                    variant="secondary"
                    size="sm"
                    :disabled="saving"
                    @click="retryManagers"
                  >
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
              created ? 'Quay lại' : uncertain && inModal ? 'Đóng' : 'Hủy'
            }}</BaseButton>
            <BaseButton
              type="submit"
              :loading="saving"
              :disabled="uncertain || !!created || (editing && (loadingManagers || !!managerError))"
              >{{ saving ? 'Đang lưu…' : 'Lưu' }}</BaseButton
            >
          </div>
        </form>
      </template>
    </component>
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
