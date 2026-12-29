<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAuthStore } from '../stores/auth.js'
import { useRouter } from 'vue-router'
import { useEmployeeRegistration } from '../composables/employee-registration.js'
import { workspaceAvatar } from '../navigation/workspace.js'
import { API_BASE_URL } from '../services/api.js'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseAvatar from '../components/common/BaseAvatar.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseChoice from '../components/common/BaseChoice.vue'
import BaseField from '../components/common/BaseField.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BaseSelect from '../components/common/BaseSelect.vue'
import BaseStepper from '../components/common/BaseStepper.vue'
import EmployeePasswordEmailAction from '../components/employees/EmployeePasswordEmailAction.vue'
import PageHeader from '../components/layout/PageHeader.vue'

const props = defineProps({ employeeId: { type: String, default: '' } })
const router = useRouter()
const auth = useAuthStore()
const editing = computed(() => props.employeeId !== '')
const identity = computed(() =>
  auth.role === 'hr'
    ? `${auth.identity.id}:${auth.company?.id}:${auth.csrfToken}:${props.employeeId}`
    : '',
)
const {
  draft,
  avatar,
  preview,
  options,
  step,
  busy,
  review,
  result,
  errors,
  error,
  uncertain,
  stale,
  labels,
  savedEmployee,
  passwordEmailVersion,
  selectAvatar,
  load,
  confirm,
  edit,
  register,
} = useEmployeeRegistration({
  identity,
  employeeId: () => props.employeeId,
  onMissing: () => router.replace({ name: 'hr-employees' }),
})

const groups = computed(() => [
  {
    title: 'Thông tin cá nhân',
    fields: [
      {
        key: 'code',
        label: 'Mã nhân viên',
        required: editing.value,
        hint: editing.value
          ? 'Tối đa 10 ký tự, gồm chữ in hoa và số.'
          : 'Để trống để tự sinh mã khi lưu.',
      },
      { key: 'name', label: 'Họ và tên', required: true, attrs: { autocomplete: 'name' } },
      {
        key: 'email',
        label: 'Email đăng nhập',
        type: 'email',
        required: true,
        attrs: { autocomplete: 'email' },
      },
      { key: 'phone', label: 'Số điện thoại', type: 'tel', attrs: { autocomplete: 'tel' } },
      { key: 'birthday', label: 'Ngày sinh', type: 'date' },
      { key: 'gender', label: 'Giới tính', options: 'genders', choice: 'radio', required: true },
      {
        key: 'avatar',
        label: 'Ảnh đại diện',
        type: 'file',
        hint: 'JPG, JPEG hoặc PNG. Tối đa 2 MB.',
      },
    ],
  },
  {
    title: 'Công việc và hợp đồng',
    fields: [
      { key: 'department_id', label: 'Phòng ban', options: 'departments', required: true },
      { key: 'job_title', label: 'Chức danh', options: 'job_titles', required: true },
      { key: 'level', label: 'Cấp bậc', options: 'levels', required: true },
      { key: 'contract_type', label: 'Loại hợp đồng', options: 'contract_types', required: true },
      { key: 'join_date', label: 'Ngày vào làm', type: 'date', required: true },
      {
        key: 'leave_days_per_year',
        label: 'Số ngày phép / năm',
        type: 'number',
        required: true,
        attrs: { min: 0, max: 30, step: 0.5 },
      },
      { key: 'skills', label: 'Kỹ năng', options: 'skills', choice: 'checkbox' },
    ],
  },
  ...(editing.value
    ? [
        {
          title: 'Tình trạng làm việc',
          fields: [
            {
              key: 'status',
              label: 'Trạng thái',
              options: 'statuses',
              choice: 'radio',
              required: true,
            },
            { key: 'resign_date', label: 'Ngày nghỉ việc', type: 'date', required: true },
          ],
        },
      ]
    : []),
])
const inputGroups = computed(() =>
  groups.value.map((group) => ({
    ...group,
    fields: group.fields.filter(({ key }) => key !== 'resign_date' || draft.value.status === 2),
  })),
)
const currentAvatar = computed(() =>
  workspaceAvatar('employee', savedEmployee.value?.avatar, API_BASE_URL),
)
const avatarDisplay = computed(() => (avatar.value ? preview.value : currentAvatar.value.avatar))

const heading = ref(null)
const alert = ref(null)
const fileInput = ref(null)
const refreshingSession = ref(false)
const sessionError = ref('')
watch(
  identity,
  (id) => {
    if (id) load()
  },
  { immediate: true },
)
watch(step, () => heading.value?.$el.focus(), { flush: 'post' })

function changeAvatar(event) {
  selectAvatar(event.target.files?.[0] ?? null)
}
function setFileInput(element) {
  fileInput.value = element
}
function removeAvatar() {
  if (fileInput.value) fileInput.value.value = ''
  selectAvatar(null)
  fileInput.value?.focus()
}

function labelFor(field) {
  const value = review.value[field.key]
  if (field.key === 'code') return value ?? 'Tự sinh khi lưu'
  if (field.key === 'avatar')
    return avatar.value?.name ?? (currentAvatar.value.avatar ? 'Ảnh hiện tại' : '—')
  if (labels.value && field.options) {
    const label = labels.value[field.key]
    return (Array.isArray(label) ? label.filter(Boolean).join(', ') : label) || '—'
  }
  if (field.options) {
    const selected = Array.isArray(value) ? value : [value]
    return (
      options.value[field.options]
        .filter((option) => selected.includes(option.value))
        .map((option) => option.label)
        .join(', ') || '—'
    )
  }
  return value ?? '—'
}

async function submit() {
  sessionError.value = ''
  if (await (step.value === 1 ? confirm() : register())) return
  await nextTick()
  const invalid =
    step.value === 1
      ? inputGroups.value.flatMap(({ fields }) => fields).find(({ key }) => errors.value[key])
      : null
  const id = invalid ? `registration-${invalid.key}${invalid.choice ? '-0' : ''}` : ''
  const target = (id && document.getElementById(id)) || alert.value?.$el
  target?.focus()
}

async function refreshSession() {
  refreshingSession.value = true
  sessionError.value = ''
  try {
    await auth.initialize({ force: true })
    if (auth.role === 'hr') {
      errors.value = {}
      error.value = ''
    }
  } catch {
    sessionError.value = 'Không thể làm mới phiên. Vui lòng thử lại.'
  } finally {
    refreshingSession.value = false
  }
}
</script>

<template>
  <div class="employee-registration">
    <PageHeader
      ref="heading"
      :title="editing ? 'Sửa thông tin nhân viên' : 'Đăng ký nhân viên'"
      tabindex="-1"
    >
      <template v-if="step < 3" #actions>
        <RouterLink class="button button--secondary button--md" :to="{ name: 'hr-employees' }">
          Danh sách nhân viên
        </RouterLink>
      </template>
    </PageHeader>

    <BaseStepper :current="step" />

    <BaseAlert v-if="error" ref="alert" tabindex="-1" :variant="uncertain ? 'warning' : 'danger'">
      {{ error }}
    </BaseAlert>
    <BaseAlert v-if="sessionError" variant="danger">{{ sessionError }}</BaseAlert>
    <RouterLink
      v-if="editing && (stale || uncertain)"
      class="button button--secondary button--md"
      :to="{ name: 'hr-employee-edit', params: { id: employeeId } }"
      target="_blank"
      rel="noopener"
    >
      Kiểm tra hồ sơ trong tab mới
    </RouterLink>
    <BaseButton
      v-if="errors.auth === 'csrf'"
      variant="secondary"
      :loading="refreshingSession"
      @click="refreshSession"
    >
      Làm mới phiên
    </BaseButton>

    <BaseLoading v-if="!options && busy" label="Đang tải biểu mẫu…" />
    <BaseButton v-else-if="!options" variant="secondary" @click="load">Tải lại biểu mẫu</BaseButton>

    <form v-else-if="step < 3" novalidate :aria-busy="busy" @submit.prevent="submit">
      <fieldset
        v-show="step === 1"
        class="registration-fields"
        :disabled="busy || refreshingSession"
      >
        <BaseCard v-for="group in inputGroups" :key="group.title" :title="group.title">
          <div class="registration-grid">
            <template v-for="field in group.fields" :key="field.key">
              <fieldset
                v-if="field.choice"
                class="registration-choices"
                :class="{ 'wide-field': field.key === 'skills' }"
                :aria-invalid="!!errors[field.key]"
                :aria-describedby="
                  errors[field.key] ? `registration-${field.key}-error` : undefined
                "
              >
                <legend>
                  {{ field.label
                  }}<span v-if="field.required" class="required" aria-hidden="true"> *</span>
                </legend>
                <p
                  v-if="errors[field.key]"
                  :id="`registration-${field.key}-error`"
                  class="field-error"
                >
                  {{ errors[field.key] }}
                </p>
                <div class="choice-list">
                  <BaseChoice
                    v-for="(option, index) in options[field.options]"
                    :id="`registration-${field.key}-${index}`"
                    :key="option.value"
                    v-model="draft[field.key]"
                    :name="field.key"
                    :type="field.choice"
                    :value="option.value"
                    :label="option.label"
                    :required="field.required"
                  />
                </div>
              </fieldset>
              <BaseSelect
                v-else-if="field.options"
                :id="`registration-${field.key}`"
                v-model="draft[field.key]"
                :label="field.label"
                :error="errors[field.key]"
                :required="field.required"
                :options="[
                  { value: '', label: `Chọn ${field.label.toLowerCase()}` },
                  ...options[field.options],
                ]"
              />
              <BaseField
                v-else-if="field.type === 'file'"
                id="registration-avatar"
                class="wide-field"
                :label="field.label"
                :hint="field.hint"
                :error="errors.avatar"
              >
                <template #default="{ describedBy, invalid }">
                  <input
                    id="registration-avatar"
                    :ref="setFileInput"
                    class="control"
                    type="file"
                    accept=".jpg,.jpeg,.png"
                    :aria-describedby="describedBy"
                    :aria-invalid="invalid"
                    @change="changeAvatar"
                  />
                  <div v-if="avatar || currentAvatar.avatar" class="avatar-row">
                    <BaseAvatar
                      v-if="avatarDisplay"
                      :src="avatarDisplay"
                      :fallback-src="avatar ? '' : currentAvatar.avatarFallback"
                      :size="64"
                      :alt="avatar ? 'Ảnh đại diện đã chọn' : 'Ảnh đại diện hiện tại'"
                    />
                    <BaseButton v-if="avatar" variant="secondary" @click="removeAvatar">
                      {{ editing ? 'Bỏ ảnh mới' : 'Bỏ ảnh' }}
                    </BaseButton>
                  </div>
                </template>
              </BaseField>
              <BaseField
                v-else-if="field.key === 'leave_days_per_year'"
                id="registration-leave_days_per_year"
                :label="field.label"
                :error="errors[field.key]"
                required
              >
                <template #default="{ describedBy, invalid }">
                  <input
                    id="registration-leave_days_per_year"
                    class="control"
                    type="number"
                    v-bind="field.attrs"
                    :value="draft.leave_days_per_year"
                    :aria-describedby="describedBy"
                    :aria-invalid="invalid"
                    required
                    @input="draft.leave_days_per_year = $event.target.value"
                  />
                </template>
              </BaseField>
              <BaseInput
                v-else
                :id="`registration-${field.key}`"
                v-model="draft[field.key]"
                v-bind="field.attrs"
                :label="field.label"
                :hint="field.hint"
                :error="errors[field.key]"
                :required="field.required"
                :type="field.type || 'text'"
              />
            </template>
          </div>
        </BaseCard>
        <slot v-if="editing" name="employee-email-actions" :employee="savedEmployee" :draft="draft">
          <EmployeePasswordEmailAction
            v-if="savedEmployee && step === 1"
            :key="identity"
            :employee="savedEmployee"
            :draft="draft"
            :version="passwordEmailVersion"
            :disabled="busy || stale || uncertain || refreshingSession"
            :reload="load"
          />
        </slot>
      </fieldset>

      <div v-if="step === 2 && review" class="registration-fields">
        <BaseCard v-for="group in groups" :key="group.title" :title="group.title">
          <dl class="registration-grid review-grid">
            <div v-for="field in group.fields" :key="field.key">
              <dt>{{ field.label }}</dt>
              <dd>{{ labelFor(field) }}</dd>
              <dd v-if="field.key === 'avatar' && avatarDisplay" class="avatar-row">
                <BaseAvatar
                  :src="avatarDisplay"
                  :fallback-src="avatar ? '' : currentAvatar.avatarFallback"
                  :size="64"
                  :alt="avatar ? 'Ảnh đại diện đã chọn' : 'Ảnh đại diện hiện tại'"
                />
              </dd>
            </div>
          </dl>
        </BaseCard>
        <p v-if="!editing && !uncertain" class="field-hint">
          Liên kết đặt mật khẩu trong email mời có hiệu lực 72 giờ.
        </p>
      </div>

      <div v-if="!uncertain && !stale" class="registration-actions">
        <BaseButton v-if="step === 2" variant="secondary" :disabled="busy" @click="edit"
          >Sửa lại</BaseButton
        >
        <BaseButton
          v-if="step === 1 && (errors.department_id || errors.skills)"
          variant="secondary"
          :disabled="busy"
          @click="load"
        >
          Tải lại danh mục
        </BaseButton>
        <BaseButton
          type="submit"
          :loading="busy"
          :disabled="refreshingSession || errors.auth === 'csrf'"
        >
          {{
            step === 1
              ? busy
                ? 'Đang kiểm tra…'
                : 'Xác nhận'
              : editing
                ? busy
                  ? 'Đang cập nhật…'
                  : 'Cập nhật'
                : busy
                  ? 'Đang đăng ký…'
                  : 'Đăng ký'
          }}
        </BaseButton>
      </div>
    </form>

    <BaseCard v-else-if="result" :title="editing ? 'Hoàn tất cập nhật' : 'Hoàn tất đăng ký'">
      <BaseAlert v-if="editing" variant="success">
        Bạn đã cập nhật thành công nhân viên.
      </BaseAlert>
      <BaseAlert v-else-if="result.email_delivery === 'sent'" variant="success">
        Bạn đã đăng ký thành công nhân viên {{ result.code }}. Máy chủ thư đã nhận email mời gửi đến
        {{ result.email }}.
      </BaseAlert>
      <BaseAlert v-else variant="warning">
        Đã tạo nhân viên {{ result.code }} nhưng chưa gửi được email mời. Mở hồ sơ nhân viên để gửi
        lại email mời.
      </BaseAlert>
      <div class="registration-actions">
        <RouterLink class="button button--primary button--md" :to="{ name: 'hr-home' }">
          Trở về trang chủ
        </RouterLink>
      </div>
    </BaseCard>
  </div>
</template>

<style scoped>
.employee-registration,
.registration-fields {
  display: grid;
  gap: var(--space-5);
  min-inline-size: 0;
}

.registration-fields,
.registration-choices {
  border: 0;
  margin: 0;
  padding: 0;
}

.registration-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4) var(--space-6);
}

.registration-choices legend,
.review-grid dt {
  font-weight: 600;
}

.wide-field {
  grid-column: 1 / -1;
}

.choice-list,
.registration-actions,
.avatar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.registration-actions,
.avatar-row {
  margin-top: var(--space-4);
}

.avatar-row :deep(.avatar) {
  border-radius: var(--radius-md);
}

.review-grid {
  margin: 0;
  overflow-wrap: anywhere;
}

.review-grid dd {
  margin-inline: 0;
}

@media (max-width: 640px) {
  .registration-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
