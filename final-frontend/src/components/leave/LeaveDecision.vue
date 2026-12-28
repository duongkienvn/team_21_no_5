<script setup>
import { onScopeDispose, ref } from 'vue'
import { api } from '../../services/api.js'
import BaseModal from '../common/BaseModal.vue'
import BaseTextarea from '../common/BaseTextarea.vue'
import BaseAlert from '../common/BaseAlert.vue'

const props = defineProps({
  row: { type: Object, required: true },
  approve: Boolean,
  description: { type: String, required: true },
})
const emit = defineEmits(['close', 'refresh'])
const sending = ref(false)
const reason = ref('')
const field = ref('')
const error = ref('')
const closed = ref(false)
const request = new AbortController()
onScopeDispose(() => request.abort())

async function submit() {
  if (sending.value || closed.value) return
  field.value = error.value = ''
  const body = { id: props.row.id, action: props.approve ? 'approve' : 'reject' }
  if (!props.approve) {
    const text = reason.value.trim()
    if (!/[^\p{C}\p{Z}]/u.test(text)) field.value = 'Hãy nhập lý do từ chối.'
    else if (Array.from(text).length > 255) field.value = 'Không nhập quá 255 ký tự.'
    if (field.value) return
    body.reject_reason = text
  }
  sending.value = true
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45000)])
  try {
    const response = await api.post('hr-leave-decision', body, { signal })
    if (request.signal.aborted) return
    const data = response?.data
    if (
      response?.code !== 200 ||
      data?.id !== body.id ||
      data.action !== body.action ||
      data.reject_reason !== (body.reject_reason ?? null) ||
      data.status !== (props.approve ? 2 : 3) ||
      !data.approved_at ||
      !data.approved_by ||
      !(data.email_warning === null || typeof data.email_warning === 'string')
    )
      throw new Error()
    closed.value = true
    emit('close')
    emit('refresh', { message: response.message, warning: data.email_warning, variant: 'success' })
  } catch (e) {
    if (request.signal.aborted) return
    if ([400, 403, 415, 422].includes(e.status)) {
      field.value = e.errors?.reject_reason || ''
      if (!field.value) error.value = e.message
      return
    }
    closed.value = true
    error.value = [404, 409].includes(e.status)
      ? e.message
      : 'Chưa xác định kết quả xử lý. Hãy kiểm tra lại danh sách trước khi thao tác tiếp.'
    emit('refresh', { message: error.value, variant: 'danger' })
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <BaseModal
    :model-value="true"
    :title="approve ? 'Duyệt đơn nghỉ' : 'Từ chối đơn nghỉ'"
    :description="description"
    :confirm-text="closed ? '' : approve ? 'Duyệt' : 'Lưu'"
    :loading="sending"
    :danger="!approve"
    @cancel="emit('close')"
    @confirm="submit"
  >
    <BaseTextarea
      v-if="!approve"
      id="reject-reason"
      v-model="reason"
      label="Lý do từ chối"
      hint="Tối đa 255 ký tự"
      required
      :disabled="sending || closed"
      :error="field"
      @input="field = ''"
    />
    <BaseAlert v-if="error" variant="danger">{{ error }}</BaseAlert>
  </BaseModal>
</template>
