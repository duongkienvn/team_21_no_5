<script setup>
import { computed, ref, watch, onScopeDispose, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../services/api.js'
import { useAuthStore } from '../stores/auth.js'
import BaseAlert from '../components/common/BaseAlert.vue'
import BaseButton from '../components/common/BaseButton.vue'
import BaseCard from '../components/common/BaseCard.vue'
import BaseInput from '../components/common/BaseInput.vue'
import BaseLoading from '../components/common/BaseLoading.vue'
import BaseTextarea from '../components/common/BaseTextarea.vue'
import PageHeader from '../components/layout/PageHeader.vue'

const props = defineProps({ cell: { type: Object, default: null } })
const emit = defineEmits(['cancel', 'saved', 'stale', 'saving'])
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const detail = ref(null)
const record = computed(() => detail.value?.record)
const form = ref({})
const loading = ref(false)
const saving = ref(false)
watch(saving, (value) => emit('saving', value), { flush: 'sync' })
const reload = ref(false)
const error = ref('')
const fields = ref({})
const alert = ref(null)
let active
function clear() {
  active?.abort()
  detail.value = null
  form.value = {}
  fields.value = {}
  error.value = ''
}
onScopeDispose(clear)
watch(() => auth.csrfToken, clear, { flush: 'sync' })
async function load() {
  clear()
  active = new AbortController()
  const { signal } = active
  loading.value = true
  saving.value = false
  reload.value = false
  const target = props.cell ?? route.params
  try {
    const { data } = await api.get('attendance-detail', {
      signal,
      params: { employee_id: target.employeeId, date: target.date },
    })
    if (signal.aborted) return
    if (
      data?.employee?.id !== Number(target.employeeId) ||
      data.date !== target.date ||
      !/^[0-9a-f]{64}$/.test(data.version) ||
      !Array.isArray(data.approved_leave) ||
      (data.record !== null &&
        (!data.record || typeof data.record !== 'object' || Array.isArray(data.record)))
    ) {
      throw new Error('Chi tiết chấm công không hợp lệ.')
    }
    detail.value = data
    form.value = {
      check_in: data.record?.check_in?.slice(11) || '',
      check_out: data.record?.check_out?.slice(11) || '',
      edited_reason: '',
    }
  } catch (e) {
    if (!signal.aborted) {
      error.value = e.message
      reload.value = true
    }
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
watch(
  () => [props.cell, route.params.employeeId, route.params.date],
  () => {
    if (props.cell || route.name === 'hr-attendance-edit') load()
  },
  { immediate: true },
)
function back() {
  if (props.cell) return emit('cancel')
  return router.push({ name: 'hr-attendance', query: route.query })
}
async function save() {
  if (saving.value || reload.value || !detail.value) return
  const { signal } = active
  saving.value = true
  fields.value = {}
  error.value = ''
  const { employee, date, version } = detail.value
  try {
    const saved = await api.post(
      'attendance-edit',
      {
        employee_id: employee.id,
        date,
        version,
        check_in: form.value.check_in || null,
        check_out: form.value.check_out || null,
        edited_reason: form.value.edited_reason,
      },
      { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) },
    )
    if (
      saved?.code !== 200 ||
      saved?.data?.employee_id !== employee.id ||
      saved?.data?.date !== date
    ) {
      throw new Error('Phản hồi lưu không hợp lệ.')
    }
    if (signal.aborted) return
    if (props.cell) emit('saved')
    else await back()
  } catch (e) {
    if (signal.aborted) return
    if (e.status === 403 || e.status === 401) {
      clear()
      saving.value = false
    }
    fields.value = e.errors || {}
    reload.value = e.status !== 422
    if (reload.value) emit('stale')
    error.value =
      !e.status || e.status >= 500 || e.status < 400
        ? 'Chưa xác định kết quả lưu. Tải lại và kiểm tra bản ghi trước khi sửa tiếp.'
        : e.message
    await nextTick()
    alert.value?.focus()
  } finally {
    if (!signal.aborted) saving.value = false
  }
}
</script>
<template>
  <div class="edit">
    <PageHeader v-if="!cell" title="Sửa công" />
    <BaseLoading v-if="loading" />
    <BaseCard v-else>
      <div v-if="error" ref="alert" tabindex="-1">
        <BaseAlert variant="danger">{{ error }}</BaseAlert>
        <BaseButton v-if="reload" variant="secondary" @click="load">Tải lại chi tiết</BaseButton>
      </div>
      <template v-if="detail">
        <h2>{{ detail.employee.code }} · {{ detail.employee.name }} · {{ detail.date }}</h2>
        <p v-if="cell">
          Trạng thái trên bảng công ·
          {{ cell.status === 'gray' ? 'Ngày nghỉ' : cell.status || '—' }}
        </p>
        <template v-if="record">
          <p>
            Vào {{ record.check_in?.slice(11) ?? '—' }} (IP {{ record.check_in_ip ?? '—' }}) · Ra
            {{ record.check_out?.slice(11) ?? '—' }} (IP {{ record.check_out_ip ?? '—' }})
          </p>
          <p>
            Muộn {{ record.late_minutes }} phút · Sớm {{ record.early_minutes }} phút · Làm việc
            {{ record.work_minutes }} phút
          </p>
          <p v-if="record.edited_reason">
            Lần sửa gần nhất · {{ detail.editor ?? 'HR' }} · {{ record.updated }} ·
            {{ record.edited_reason }}
          </p>
        </template>
        <p v-else>Chưa có bản ghi chấm công.</p>
        <p v-for="(leave, i) in detail.approved_leave" :key="i">
          Đã duyệt · {{ leave.type }} · {{ leave.period }} · {{ leave.start_date }} –
          {{ leave.end_date }}
        </p>
        <form id="edit-attendance" novalidate @submit.prevent="save">
          <BaseInput
            v-for="key in ['check_in', 'check_out']"
            :id="key"
            :key="key"
            v-model="form[key]"
            type="time"
            step="1"
            :label="key === 'check_in' ? 'Giờ vào' : 'Giờ ra'"
            :error="fields[key]"
            :disabled="saving || reload"
          />
          <BaseTextarea
            id="edited_reason"
            v-model="form.edited_reason"
            required
            label="Lý do sửa công"
            hint="Tối đa 255 ký tự"
            :error="fields.edited_reason"
            :disabled="saving || reload"
          />
        </form>
      </template>
      <BaseButton
        v-if="detail"
        form="edit-attendance"
        type="submit"
        :loading="saving"
        :disabled="reload"
        >Lưu</BaseButton
      >
      <BaseButton variant="secondary" :disabled="saving" @click="back">Hủy</BaseButton>
    </BaseCard>
  </div>
</template>
<style scoped>
.edit {
  max-width: 740px;
  overflow-wrap: anywhere;
}
form {
  margin: 20px 0;
}
.button {
  margin: 8px 8px 0 0;
}
</style>
