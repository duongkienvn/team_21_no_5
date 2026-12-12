<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseTextarea from '@/components/common/BaseTextarea.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import { api, ApiError, isSessionError } from '@/services/api'

const props = defineProps({
  loadManagers: {
    type: Function,
    default: (signal) => api.get('department-manager-options', { signal }),
  },
  saveDepartment: {
    type: Function,
    default: (department) => api.post('departments', department),
  },
})
const router = useRouter()
const emptyForm = { code: '', name: '', manager_id: '', description: '' }
const form = reactive({ ...emptyForm })
const formElement = ref(null)
const errors = ref({})
const saveError = ref('')
const saving = ref(false)
const savedName = ref('')
const managers = ref([])
const loadingManagers = ref(true)
const managerError = ref('')
const lifetime = new AbortController()
const descriptionLength = computed(() => [...form.description].length)
const managerOptions = computed(() => [
  { value: '', label: 'Chưa chỉ định trưởng phòng' },
  ...managers.value.map(({ id, code, name }) => ({ value: id, label: `${code} – ${name}` })),
])

function errorMessage(error, fallback) {
  if (isSessionError(error)) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
  if (error.errors?.auth === 'csrf') return 'Phiên bảo mật không hợp lệ. Vui lòng tải lại trang.'
  if (error.status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
  return error instanceof ApiError ? error.message || fallback : fallback
}

async function refreshManagers() {
  loadingManagers.value = true
  managerError.value = ''
  try {
    const { data } = await props.loadManagers(lifetime.signal)
    if (!Array.isArray(data?.items)) {
      throw new ApiError('Danh sách trưởng phòng trả về không đúng định dạng.', 502)
    }
    managers.value = data.items
  } catch (error) {
    if (!lifetime.signal.aborted) {
      managerError.value = errorMessage(error, 'Không thể tải danh sách trưởng phòng.')
    }
  } finally {
    loadingManagers.value = false
  }
}

async function focusFirstError() {
  await nextTick()
  formElement.value?.querySelector('[aria-invalid="true"]')?.focus()
}

async function submit() {
  if (saving.value) return
  savedName.value = ''
  saveError.value = ''
  const department = {
    code: form.code,
    name: form.name.trim(),
    manager_id: form.manager_id === '' ? null : Number(form.manager_id),
    description: form.description.trim(),
  }
  const invalid = {}
  if (!department.code.trim()) invalid.code = 'Nhập mã phòng ban.'
  else if (!/^[A-Z0-9]{1,10}$/.test(department.code))
    invalid.code = 'Mã phòng ban chỉ gồm A–Z và 0–9, tối đa 10 ký tự.'
  if (!department.name) invalid.name = 'Nhập tên phòng ban.'
  else if ([...form.name].length > 100) invalid.name = 'Tên phòng ban tối đa 100 ký tự.'
  if (descriptionLength.value > 500) invalid.description = 'Mô tả tối đa 500 ký tự.'

  if (Object.keys(invalid).length) {
    errors.value = { ...errors.value, ...invalid }
    await focusFirstError()
    return
  }

  saving.value = true
  let created
  try {
    const { data } = await props.saveDepartment(department)
    if (typeof data?.name !== 'string' || !data.name) {
      throw new ApiError(
        'Không thể xác nhận kết quả lưu. Vui lòng kiểm tra danh sách phòng ban.',
        502,
      )
    }
    created = data
  } catch (error) {
    if (lifetime.signal.aborted) return
    if (error.status === 422) {
      errors.value = Object.fromEntries(
        Object.entries(error.errors ?? {}).filter(
          ([field, message]) => Object.hasOwn(emptyForm, field) && typeof message === 'string',
        ),
      )
    }
    saveError.value = errorMessage(error, 'Không thể tạo phòng ban. Vui lòng thử lại.')
  } finally {
    saving.value = false
  }

  if (lifetime.signal.aborted) return
  if (!created) {
    await focusFirstError()
    return
  }
  savedName.value = created.name
  errors.value = {}
  Object.assign(form, emptyForm)
  if (router.hasRoute('hr-departments')) {
    await router.push({
      name: 'hr-departments',
      state: { createdDepartmentName: created.name },
    })
  }
}

function cancel() {
  router.push({ name: router.hasRoute('hr-departments') ? 'hr-departments' : 'hr-home' })
}

onMounted(refreshManagers)
onBeforeUnmount(() => lifetime.abort())
</script>

<template>
  <PageHeader eyebrow="Phòng ban" title="Tạo phòng ban" />
  <div class="stack department-create">
    <BaseAlert v-if="savedName" variant="success" title="Tạo phòng ban thành công">
      Đã tạo phòng ban “{{ savedName }}”.
    </BaseAlert>
    <BaseAlert v-if="saveError" variant="danger">{{ saveError }}</BaseAlert>
    <BaseCard title="Thông tin phòng ban">
      <form ref="formElement" class="stack" novalidate @submit.prevent="submit">
        <div class="form-grid">
          <BaseInput
            id="department-code"
            v-model="form.code"
            label="Mã phòng ban"
            required
            maxlength="10"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="Ví dụ: HCNS"
            hint="Chỉ dùng A–Z và 0–9, tối đa 10 ký tự."
            :error="errors.code"
            :disabled="saving"
            @input="delete errors.code"
          />
          <BaseInput
            id="department-name"
            v-model="form.name"
            label="Tên phòng ban"
            required
            placeholder="Ví dụ: Hành chính nhân sự"
            :error="errors.name"
            :disabled="saving"
            @input="delete errors.name"
          />
          <div class="stack">
            <BaseSelect
              id="department-manager"
              v-model="form.manager_id"
              label="Trưởng phòng"
              :options="managerOptions"
              :error="errors.manager_id"
              :disabled="saving || loadingManagers || !!managerError"
              @update:model-value="delete errors.manager_id"
            />
            <BaseLoading v-if="loadingManagers" label="Đang tải danh sách trưởng phòng…" />
            <div v-else-if="managerError" class="stack">
              <BaseAlert variant="danger">{{ managerError }}</BaseAlert>
              <div>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :disabled="saving"
                  @click="refreshManagers"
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
              @input="delete errors.description"
            />
          </div>
        </div>
        <div class="sample-row department-actions">
          <BaseButton variant="secondary" :disabled="saving" @click="cancel">{{
            savedName ? 'Quay lại' : 'Hủy'
          }}</BaseButton>
          <BaseButton type="submit" :loading="saving">{{
            saving ? 'Đang lưu…' : 'Tạo phòng ban'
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
