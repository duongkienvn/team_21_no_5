<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DepartmentForm from '@/components/departments/DepartmentForm.vue'
import PageHeader from '@/components/layout/PageHeader.vue'

const props = defineProps({ departmentId: { type: String, default: undefined } })
const router = useRouter()
const route = useRoute()
const editing = computed(() => props.departmentId !== undefined)
const listLocation = computed(() => ({ name: 'hr-departments', query: route.query }))

function saved(department) {
  return router.push({
    ...listLocation.value,
    state: editing.value
      ? { updatedDepartmentName: department.name }
      : { createdDepartmentName: department.name },
  })
}
</script>

<template>
  <PageHeader eyebrow="Phòng ban" :title="editing ? 'Sửa phòng ban' : 'Tạo phòng ban'" />
  <DepartmentForm
    :department-id="departmentId"
    :on-saved="saved"
    @cancel="router.push(listLocation)"
  >
    <template #success-link>
      <RouterLink :to="listLocation">Xem danh sách phòng ban</RouterLink>
    </template>
    <template #uncertain-link>
      <RouterLink :to="listLocation">Kiểm tra danh sách phòng ban</RouterLink>
    </template>
  </DepartmentForm>
</template>
