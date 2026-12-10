<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import FoundationLayout from '@/layouts/FoundationLayout.vue'
import { useFoundationStore } from '@/stores/foundation'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseSelect from '@/components/common/BaseSelect.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseBadge from '@/components/common/BaseBadge.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseTable from '@/components/common/BaseTable.vue'
import BasePagination from '@/components/common/BasePagination.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseEmpty from '@/components/common/BaseEmpty.vue'

const store = useFoundationStore()
const modalOpen = ref(false)
const message = ref('Các thành phần dùng chung đã sẵn sàng để phát triển.')
const variant = ref('info')
const query = ref('')
const page = ref(1)
const perPage = 4
const options = [
  { value: 'info', label: 'Thông tin' },
  { value: 'success', label: 'Thành công' },
  { value: 'warning', label: 'Lưu ý' },
  { value: 'error', label: 'Lỗi' },
]
// Component documentation only; no business records are simulated here.
const components = [
  { id: 'button', name: 'Button', purpose: 'Thao tác chính, phụ và trạng thái đang xử lý' },
  { id: 'input', name: 'Input', purpose: 'Nhãn, nhập liệu và lỗi tại trường' },
  { id: 'select', name: 'Select', purpose: 'Danh sách chọn có nhãn và validation' },
  { id: 'alert', name: 'Alert', purpose: 'Thông báo thông tin, thành công, lưu ý và lỗi' },
  { id: 'badge', name: 'Badge', purpose: 'Nhãn trạng thái có văn bản' },
  { id: 'card', name: 'Card', purpose: 'Khối nội dung với tiêu đề và vùng thao tác' },
  { id: 'table', name: 'Table', purpose: 'Bảng dữ liệu có caption và slot tùy chỉnh' },
  { id: 'pagination', name: 'Pagination', purpose: 'Chuyển trang và tổng số mục' },
  { id: 'modal', name: 'Modal', purpose: 'Hộp thoại hỗ trợ bàn phím và quản lý focus' },
  { id: 'loading', name: 'Loading', purpose: 'Trạng thái đang tải có thông báo trợ năng' },
  { id: 'empty', name: 'Empty state', purpose: 'Giải thích khi danh sách chưa có dữ liệu' },
]
const filtered = computed(() =>
  components.filter((item) =>
    `${item.name} ${item.purpose}`
      .toLocaleLowerCase('vi')
      .includes(query.value.toLocaleLowerCase('vi')),
  ),
)
const rows = computed(() => filtered.value.slice((page.value - 1) * perPage, page.value * perPage))
watch(query, () => {
  page.value = 1
})
const connections = computed(() => [
  { id: 'vue', name: 'Vue', detail: 'Ứng dụng đã khởi tạo', state: 'ok' },
  { id: 'php', name: 'PHP API', detail: 'Health-check', state: store.health?.php },
  { id: 'mysql', name: 'MySQL', detail: 'Kết nối database', state: store.health?.database },
])
function status(row) {
  if (row.state === 'ok') return { text: 'Đã kết nối', variant: 'success' }
  if (store.loading) return { text: 'Đang kiểm tra', variant: 'neutral' }
  if (row.state === 'unavailable' || store.error) return { text: 'Chưa kết nối', variant: 'error' }
  return { text: 'Chưa kiểm tra', variant: 'neutral' }
}
onMounted(() => store.checkConnection())
</script>

<template>
  <FoundationLayout>
    <div class="page-heading">
      <div>
        <p class="eyebrow">TEAM 21 / PROJECT FOUNDATION</p>
        <h1>Nền tảng dự án</h1>
        <p>
          Kiểm tra kết nối hệ thống và các thành phần giao diện trước khi bắt đầu phát triển nghiệp
          vụ.
        </p>
      </div>
      <BaseButton :loading="store.loading" @click="store.checkConnection()">{{
        store.loading ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'
      }}</BaseButton>
    </div>

    <div class="foundation-grid">
      <BaseCard
        id="connection"
        title="Kết nối hệ thống"
        description="Vue → PHP → MySQL · Phản hồi từ health-check"
      >
        <template #actions><span class="section-number">01</span></template>
        <BaseLoading v-if="store.loading" label="Đang kiểm tra API và database…" />
        <BaseAlert v-if="store.error" variant="error" class="mb-4">{{ store.error }}</BaseAlert>
        <BaseTable
          :columns="[
            { key: 'name', label: 'Thành phần' },
            { key: 'detail', label: 'Kiểm tra' },
            { key: 'state', label: 'Trạng thái' },
          ]"
          :rows="connections"
          caption="Trạng thái kết nối hệ thống"
        >
          <template #cell-state="{ row }"
            ><BaseBadge :variant="status(row).variant">{{ status(row).text }}</BaseBadge></template
          >
        </BaseTable>
        <p class="connection-meta" aria-live="polite">
          {{
            store.checkedAt
              ? `Lần kiểm tra gần nhất: ${store.checkedAt.toLocaleTimeString('vi-VN')}`
              : 'Chưa có kết quả kiểm tra.'
          }}
        </p>
      </BaseCard>

      <BaseCard title="Thử thành phần" description="Thay đổi nội dung để xem trạng thái hiển thị.">
        <template #actions><span class="section-number">02</span></template>
        <div class="sandbox">
          <BaseInput
            id="sample-message"
            v-model="message"
            label="Nội dung thông báo"
            maxlength="150"
            :error="message.trim() ? '' : 'Hãy nhập nội dung thông báo.'"
          />
          <BaseSelect
            id="sample-variant"
            v-model="variant"
            label="Loại thông báo"
            :options="options"
          />
          <BaseAlert :variant="variant">{{
            message.trim() || 'Chưa có nội dung thông báo.'
          }}</BaseAlert>
          <BaseButton variant="secondary" @click="modalOpen = true">Mở hộp thoại mẫu</BaseButton>
        </div>
      </BaseCard>

      <BaseCard
        id="components"
        class="full-width"
        title="Thành phần dùng chung"
        description="Một bộ thành phần thống nhất cho các màn hình tiếp theo."
      >
        <template #actions
          ><BaseBadge>{{ components.length }} thành phần</BaseBadge></template
        >
        <div class="component-toolbar">
          <BaseInput
            id="component-search"
            v-model="query"
            label="Tìm thành phần"
            type="search"
            placeholder="Nhập tên hoặc mô tả…"
          />
        </div>
        <BaseTable
          :columns="[
            { key: 'name', label: 'Thành phần' },
            { key: 'purpose', label: 'Mục đích sử dụng' },
          ]"
          :rows="rows"
          caption="Danh mục thành phần giao diện"
        >
          <template #empty
            ><BaseEmpty
              title="Không tìm thấy thành phần"
              description="Thử một từ khóa khác hoặc xóa nội dung tìm kiếm."
          /></template>
        </BaseTable>
        <BasePagination v-model:page="page" :per-page="perPage" :total="filtered.length" />
      </BaseCard>
    </div>
    <BaseModal v-model="modalOpen" title="Hộp thoại dùng chung"
      ><p>
        Đây là hộp thoại kiểm tra giao diện. Nhấn Escape, nút Đóng hoặc vùng nền để đóng. Focus sẽ
        trở về nút mở hộp thoại.
      </p></BaseModal
    >
  </FoundationLayout>
</template>
