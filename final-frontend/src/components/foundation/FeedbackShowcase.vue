<script setup>
import BaseCard from '@/components/common/BaseCard.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'
import BaseEmpty from '@/components/common/BaseEmpty.vue'
</script>
<template>
  <BaseCard
    title="05 · Feedback & trạng thái"
    description="Ví dụ UI · Tách biệt với kết quả health-check thật."
    ><div class="stack">
      <BaseAlert>Thông tin hỗ trợ người dùng.</BaseAlert
      ><BaseAlert variant="success">Minh họa thông báo thành công.</BaseAlert
      ><BaseAlert variant="warning">Kiểm tra lại dữ liệu trước khi tiếp tục.</BaseAlert
      ><BaseAlert variant="danger">Mẫu lỗi mạng: không thể kết nối máy chủ.</BaseAlert
      ><BaseAlert variant="warning" title="Mẫu phiên hết hạn / không có quyền"
        >Yêu cầu xác thực hoặc kiểm tra quyền truy cập từ server.</BaseAlert
      >
      <div class="state-preview">
        <BaseEmpty
          title="Không có dữ liệu phù hợp"
          description="Trạng thái rỗng, không thay cho lỗi kết nối."
        />
      </div>
      <div class="state-preview">
        <BaseLoading label="Minh họa trạng thái đang tải…" skeleton />
      </div></div
  ></BaseCard>
</template>
