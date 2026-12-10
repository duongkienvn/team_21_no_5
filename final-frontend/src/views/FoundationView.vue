<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import FoundationLayout from '@/layouts/FoundationLayout.vue'
import { useFoundationStore } from '@/stores/foundation'
import PageHeader from '@/components/layout/PageHeader.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseBadge from '@/components/common/BaseBadge.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseTable from '@/components/common/BaseTable.vue'
import BasePagination from '@/components/common/BasePagination.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseEmpty from '@/components/common/BaseEmpty.vue'
import PaletteShowcase from '@/components/foundation/PaletteShowcase.vue'
import FormsShowcase from '@/components/foundation/FormsShowcase.vue'
import FeedbackShowcase from '@/components/foundation/FeedbackShowcase.vue'
import PatternShowcase from '@/components/foundation/PatternShowcase.vue'

const store = useFoundationStore()
const modalOpen = ref(false)
const query = ref('')
const page = ref(1)
const perPage = ref(10)
// Documentation only; no business records or API results are simulated.
const components = [
  ['button', 'Button', 'primary / secondary / ghost / danger · sm / md · pending'],
  ['input', 'Input', 'Label, required, hint, lỗi, disabled và readonly'],
  ['select', 'Select', 'Lựa chọn có nhãn, hint và validation'],
  ['textarea', 'Textarea', 'Nhập nhiều dòng, hint và validation'],
  ['choice', 'Checkbox / Radio', 'v-model boolean, mảng hoặc giá trị đơn'],
  ['badge', 'Badge', 'success / warning / danger / neutral / info'],
  ['alert', 'Alert', 'Thông báo có icon và nội dung trợ năng'],
  ['card', 'Card', 'Tiêu đề, mô tả, action slot và vùng table'],
  ['table', 'Table', 'Caption, row/cell slot, loading và cuộn ngang'],
  ['pagination', 'Pagination', 'Trang hiện tại, 10/20 dòng và change event'],
  ['modal', 'Modal', 'Focus trap, Escape, backdrop, confirm/cancel'],
  ['avatar', 'Avatar / Image preview', 'Ảnh gốc, fallback và kích thước tùy chọn'],
  ['loading', 'Loading', 'Spinner hoặc skeleton và aria-busy'],
  ['empty', 'Empty state', 'Mô tả khi danh sách chưa có dữ liệu'],
  ['stepper', 'Stepper', 'Nhập → Xác nhận → Hoàn tất, chỉ trình bày'],
  ['page-header', 'Page header', 'Một h1, mô tả và action slot'],
  ['auth-layout', 'Auth Layout', 'Panel nhận diện và slot nội dung 400px'],
  ['app-layout', 'App Layout', 'Sidebar navy, header và drawer mobile'],
  ['icon', 'Icon', 'Một bộ nét 1.7 dùng chung, không emoji'],
].map(([id, name, purpose]) => ({ id, name, purpose }))
const filtered = computed(() =>
  components.filter((item) =>
    (item.name + ' ' + item.purpose)
      .toLocaleLowerCase('vi')
      .includes(query.value.toLocaleLowerCase('vi')),
  ),
)
const rows = computed(() =>
  filtered.value.slice((page.value - 1) * perPage.value, page.value * perPage.value),
)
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
  if (row.state === 'unavailable' || store.error) return { text: 'Chưa kết nối', variant: 'danger' }
  return { text: 'Chưa kiểm tra', variant: 'neutral' }
}
onMounted(() => store.checkConnection())
</script>

<template>
  <FoundationLayout>
    <PageHeader
      title="Foundation"
      eyebrow="UI FOUNDATION · PHASE 0.1"
      description="Quiet Workspace · Các thành phần và trạng thái giao diện dùng chung."
    >
      <template #actions
        ><BaseButton :loading="store.loading" @click="store.checkConnection()"
          ><template #icon><BaseIcon name="refresh" /></template
          >{{ store.loading ? 'Đang kiểm tra…' : 'Kiểm tra kết nối' }}</BaseButton
        ></template
      >
    </PageHeader>
    <div class="foundation-grid">
      <PaletteShowcase class="full-width" />
      <BaseCard
        title="02 · Typography"
        description="Tiếng Việt · 14px / 1.55 · Inter hoặc Segoe UI."
        ><div class="type-samples">
          <p class="type-page">Tiêu đề trang</p>
          <p class="type-section">Tiêu đề khối</p>
          <p class="type-small">Tiêu đề nhỏ</p>
          <p>Nội dung rõ ràng, gọn và dễ đọc.</p>
          <p class="helper">Helper text / caption · 12px</p>
        </div></BaseCard
      >
      <BaseCard title="03 · Button & trạng thái" description="Các biến thể dùng cùng một hệ thống."
        ><div class="stack">
          <div class="sample-row">
            <BaseButton
              ><template #icon><BaseIcon name="plus" /></template>Nút chính</BaseButton
            ><BaseButton variant="secondary">Nút phụ</BaseButton
            ><BaseButton variant="ghost">Ghost</BaseButton
            ><BaseButton variant="danger" @click="modalOpen = true">Hộp thoại</BaseButton>
          </div>
          <div class="sample-row">
            <BaseButton size="sm">Nút nhỏ</BaseButton><BaseButton disabled>Disabled</BaseButton
            ><BaseButton loading>Đang xử lý…</BaseButton>
          </div>
          <div class="sample-row">
            <BaseBadge variant="success">Thành công</BaseBadge
            ><BaseBadge variant="warning">Chờ xử lý</BaseBadge
            ><BaseBadge variant="danger">Lỗi</BaseBadge><BaseBadge>Trung tính</BaseBadge
            ><BaseBadge variant="info">Thông tin</BaseBadge>
          </div>
          <BaseButton variant="secondary" @click="modalOpen = true">Mở hộp thoại mẫu</BaseButton>
        </div></BaseCard
      >
      <FormsShowcase /><FeedbackShowcase />
      <PatternShowcase />
      <BaseCard
        id="components"
        class="full-width"
        title="07 · Thành phần dùng chung"
        description="Danh mục component thực tế · Có phân trang và trạng thái rỗng."
        flush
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
            { key: 'purpose', label: 'Contract / mục đích', wrap: true },
          ]"
          :rows="rows"
          caption="Danh mục thành phần giao diện"
          ><template #empty
            ><BaseEmpty
              title="Không tìm thấy thành phần"
              description="Thử từ khóa khác hoặc xóa nội dung tìm kiếm." /></template
        ></BaseTable>
        <BasePagination
          v-model:page="page"
          v-model:per-page="perPage"
          :page-sizes="[10, 20]"
          :total="filtered.length"
        />
      </BaseCard>
      <BaseCard
        id="connection"
        class="full-width"
        title="08 · Kết nối hệ thống"
        description="Vue → PHP → MySQL · Kết quả health-check thật, không mô phỏng."
        flush
      >
        <div v-if="store.error" class="card-body">
          <BaseAlert variant="danger">{{ store.error }}</BaseAlert>
        </div>
        <BaseTable
          :columns="[
            { key: 'name', label: 'Thành phần' },
            { key: 'detail', label: 'Kiểm tra' },
            { key: 'state', label: 'Trạng thái' },
          ]"
          :rows="connections"
          :loading="store.loading"
          caption="Trạng thái kết nối hệ thống"
          ><template #cell-state="{ row }"
            ><BaseBadge :variant="status(row).variant">{{ status(row).text }}</BaseBadge></template
          ></BaseTable
        >
        <div class="card-footer">
          <p class="connection-meta tabular" aria-live="polite">
            {{
              store.checkedAt
                ? 'Lần kiểm tra gần nhất: ' + store.checkedAt.toLocaleTimeString('vi-VN')
                : 'Chưa có kết quả kiểm tra.'
            }}
          </p>
        </div>
      </BaseCard>
    </div>
    <BaseModal
      v-model="modalOpen"
      title="Hộp thoại dùng chung"
      description="Bản thử thành phần giao diện, không thực hiện nghiệp vụ."
      ><p>
        Nhấn Escape, nút Đóng hoặc vùng nền để đóng. Focus sẽ trở về nút mở hộp thoại.
      </p></BaseModal
    >
  </FoundationLayout>
</template>
