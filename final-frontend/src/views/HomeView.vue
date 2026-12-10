<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { workspaceNavigation } from '@/navigation/workspace'
import PageHeader from '@/components/layout/PageHeader.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
const auth = useAuthStore()
const router = useRouter()
const features = computed(() =>
  workspaceNavigation(auth.role, router).filter((item) => item.id !== 'home'),
)
const name = computed(() => auth.identity?.name || auth.identity?.login_id || '')
const context = computed(() =>
  auth.role === 'admin'
    ? 'Quản trị hệ thống'
    : `${auth.company?.name || ''} · ${auth.role === 'hr' ? 'Không gian HR' : 'Không gian cá nhân'}`,
)
const description = computed(
  () =>
    ({
      admin: 'Quản lý tài khoản công ty trong một không gian thống nhất.',
      hr: 'Chọn một chức năng để quản lý nhân sự của công ty.',
      employee: 'Các công việc và thông tin cá nhân của bạn trong cùng một không gian.',
    })[auth.role],
)
</script>
<template>
  <div class="home-page" :data-home-role="auth.role">
    <BaseCard class="home-welcome">
      <div class="home-welcome-content">
        <PageHeader :title="`Xin chào, ${name}.`" :eyebrow="context" :description="description" />
        <div class="home-art" aria-hidden="true">
          <span class="home-art-top"
            ><BaseIcon
              :name="
                auth.role === 'admin' ? 'shield' : auth.role === 'employee' ? 'user' : 'building'
              "
          /></span>
          <span class="home-art-branches"></span>
          <div class="home-art-people">
            <span v-for="i in 3" :key="i"><BaseIcon name="user" /></span>
          </div>
        </div>
      </div>
    </BaseCard>

    <section
      v-if="auth.role === 'employee'"
      class="employee-home-panels"
      aria-label="Không gian cá nhân"
    >
      <!-- C integrates the shared No14 attendance panel here when its API is implemented. -->
      <BaseCard id="employee-attendance" title="Chấm công nhanh">
        <p class="home-panel-icon"><BaseIcon name="clock" /></p>
        <p>Chấm công đầu ngày và cuối ngày sẽ được mở khi chức năng chấm công sẵn sàng.</p>
        <p class="home-unavailable"><BaseIcon name="info" />Chưa khả dụng</p>
      </BaseCard>
      <!-- C integrates the server-calculated leave balance/pending requests here. -->
      <BaseCard id="employee-leave-summary" title="Thông tin nghỉ phép">
        <p class="home-panel-icon"><BaseIcon name="calendar" /></p>
        <p>Phép năm còn lại và đơn chờ duyệt sẽ hiển thị khi chức năng nghỉ phép sẵn sàng.</p>
        <p class="home-unavailable"><BaseIcon name="info" />Chưa khả dụng</p>
      </BaseCard>
    </section>

    <section class="home-functions" aria-labelledby="home-functions-title">
      <div class="home-section-heading">
        <h2 id="home-functions-title">
          {{
            auth.role === 'hr'
              ? 'Chức năng quản lý'
              : auth.role === 'admin'
                ? 'Quản trị tài khoản'
                : 'Lối tắt của bạn'
          }}
        </h2>
        <p>Chọn chức năng phù hợp</p>
      </div>
      <div class="home-features" :class="`home-features--${auth.role}`">
        <BaseCard
          v-for="feature in features"
          :key="feature.id"
          class="home-feature"
          :data-feature="feature.id"
        >
          <span class="home-feature-icon"><BaseIcon :name="feature.icon" /></span>
          <h3>{{ feature.title }}</h3>
          <p class="home-feature-description">{{ feature.description }}</p>
          <RouterLink v-if="feature.to" :to="feature.to" class="home-feature-action"
            >Mở chức năng<BaseIcon name="arrow"
          /></RouterLink>
          <p v-else class="home-unavailable"><BaseIcon name="info" />Chưa khả dụng</p>
        </BaseCard>
      </div>
    </section>
  </div>
</template>
