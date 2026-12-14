<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { invalidLinkMessage, useEmployeePassword } from '@/composables/employee-password'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseIcon from '@/components/common/BaseIcon.vue'
import BaseLoading from '@/components/common/BaseLoading.vue'

const route = useRoute()
const token = computed(() => route.query.token)
const { state, identity, form, errors, error, saving, needsRecheck, load, submit } =
  useEmployeePassword(token)
const visible = ref(false)
const confirmVisible = ref(false)
const status = ref(null)
let active = true
onBeforeUnmount(() => {
  active = false
})
watch(token, () => {
  visible.value = confirmVisible.value = false
})
watch(state, async (value, previous) => {
  visible.value = confirmVisible.value = false
  if (previous === 'valid' || value === 'success') {
    await nextTick()
    if (active) status.value?.focus()
  }
})
async function save() {
  const submittedToken = token.value
  await submit()
  await nextTick()
  if (!active || token.value !== submittedToken) return
  const field = ['password', 'password_confirmation'].find((key) => errors.value[key])
  if (field) document.getElementById(`setup-${field}`)?.focus()
  else if (error.value) status.value?.focus()
}
</script>

<template>
  <AuthLayout>
    <p class="login-eyebrow">Tài khoản nhân viên</p>
    <h1>Đặt mật khẩu</h1>
    <p class="subtitle">Thiết lập mật khẩu để sử dụng không gian làm việc của bạn.</p>
    <div ref="status" class="password-status" tabindex="-1">
      <BaseLoading v-if="state === 'loading'" label="Đang kiểm tra liên kết…" />
      <BaseAlert v-else-if="state === 'invalid'" variant="warning" title="Liên kết không hợp lệ">
        <p>{{ invalidLinkMessage }}</p>
      </BaseAlert>
      <BaseAlert v-else-if="state === 'error'" variant="danger" title="Chưa thể kiểm tra liên kết">
        <p>{{ error }}</p>
      </BaseAlert>
      <BaseAlert v-else-if="state === 'success'" variant="success" title="Hoàn tất">
        <p>
          Đặt mật khẩu thành công. Đăng nhập với Mã công ty {{ identity.company_code }} và email
          {{ identity.employee_email }}.
        </p>
      </BaseAlert>
      <BaseAlert v-else-if="error" variant="danger">{{ error }}</BaseAlert>
    </div>
    <BaseButton
      v-if="state === 'error' || needsRecheck"
      class="password-retry"
      variant="secondary"
      @click="load"
    >
      {{ needsRecheck ? 'Kiểm tra lại liên kết' : 'Thử lại' }}
    </BaseButton>
    <template v-if="state === 'valid'">
      <dl class="login-identity password-identity" aria-label="Thông tin tài khoản">
        <dt>Công ty</dt>
        <dd>
          {{ identity.company_name }} <span>({{ identity.company_code }})</span>
        </dd>
        <dt>Nhân viên</dt>
        <dd>{{ identity.employee_code }} — {{ identity.employee_name }}</dd>
        <dt>Email</dt>
        <dd>{{ identity.employee_email }}</dd>
      </dl>
      <form
        class="login-form password-form"
        method="post"
        novalidate
        :aria-busy="saving"
        @submit.prevent="save"
      >
        <fieldset class="login-fields" :disabled="saving || needsRecheck">
          <div class="login-password">
            <BaseInput
              id="setup-password"
              v-model="form.password"
              name="password"
              label="Mật khẩu"
              :type="visible ? 'text' : 'password'"
              required
              autocomplete="new-password"
              spellcheck="false"
              autocapitalize="none"
              hint="Từ 8 đến 32 ký tự, có cả chữ và số."
              :error="errors.password"
            />
            <BaseButton
              class="password-toggle"
              variant="ghost"
              icon-only
              :aria-label="visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'"
              :aria-pressed="visible"
              aria-controls="setup-password"
              @click="visible = !visible"
              ><BaseIcon :name="visible ? 'eye-off' : 'eye'"
            /></BaseButton>
          </div>
          <div class="login-password">
            <BaseInput
              id="setup-password_confirmation"
              v-model="form.password_confirmation"
              name="password_confirmation"
              label="Nhập lại mật khẩu"
              :type="confirmVisible ? 'text' : 'password'"
              required
              autocomplete="new-password"
              spellcheck="false"
              autocapitalize="none"
              :error="errors.password_confirmation"
            />
            <BaseButton
              class="password-toggle"
              variant="ghost"
              icon-only
              :aria-label="confirmVisible ? 'Ẩn mật khẩu nhập lại' : 'Hiện mật khẩu nhập lại'"
              :aria-pressed="confirmVisible"
              aria-controls="setup-password_confirmation"
              @click="confirmVisible = !confirmVisible"
              ><BaseIcon :name="confirmVisible ? 'eye-off' : 'eye'"
            /></BaseButton>
          </div>
          <BaseButton type="submit" class="login-submit" :loading="saving">{{
            saving ? 'Đang lưu…' : 'Lưu mật khẩu'
          }}</BaseButton>
        </fieldset>
      </form>
    </template>
    <p v-if="state !== 'loading'" class="login-footer">
      <RouterLink to="/login">Đến trang đăng nhập</RouterLink>
      <span v-if="state === 'success'" class="password-session-note"
        >Nếu đang dùng tài khoản khác, hãy đăng xuất trước khi đăng nhập bằng mật khẩu mới.</span
      >
    </p>
  </AuthLayout>
</template>

<style scoped>
.password-status {
  margin-top: 24px;
}
.password-status:empty {
  display: none;
}
.password-identity {
  margin-top: 24px;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--bg);
}
.password-identity dd {
  font-weight: 600;
}
.password-identity dd span {
  font-weight: 400;
}
.password-retry {
  margin-top: 16px;
}
.password-form {
  margin-top: 24px;
}
.password-form .password-toggle {
  top: 30px;
  bottom: auto;
}
.password-form .login-password:has(.field-error) .password-toggle {
  top: auto;
  bottom: 3px;
}
.password-form .login-password:has(.field-hint):has(.field-error) .password-toggle {
  bottom: 24px;
}
.password-session-note {
  display: block;
  margin-top: 12px;
}
@media (max-width: 760px) {
  .password-form .password-toggle {
    top: 29px;
  }
}
</style>
