<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useHrRegistration } from '@/composables/hr-registration'
import AuthLayout from '@/layouts/AuthLayout.vue'
import BaseStepper from '@/components/common/BaseStepper.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseAlert from '@/components/common/BaseAlert.vue'
import RegistrationFields from '@/components/registration/RegistrationFields.vue'
import RegistrationSummary from '@/components/registration/RegistrationSummary.vue'

const router = useRouter(),
  auth = useAuthStore()
const {
  draft,
  avatar,
  preview,
  review,
  step,
  busy,
  errors,
  error,
  uncertain,
  completedEmail,
  cleanupPending,
  redirect,
  selectAvatar,
  confirm,
  edit,
  register,
} = useHrRegistration()
const heading = ref(null),
  alert = ref(null)
let active = true
onBeforeUnmount(() => {
  active = false
})
watch(step, async () => {
  await nextTick()
  if (active) heading.value?.focus()
})
watch(redirect, async (path) => {
  if (!path) return
  try {
    await auth.initialize({ force: true })
  } catch {
    /* The route guard exposes session retry. */
  }
  if (active) await router.replace(path)
})
async function submit() {
  const successful = step.value === 1 ? await confirm() : await register()
  if (successful || !active) return
  await nextTick()
  const field = [
    'company_name',
    'company_code',
    'email',
    'password',
    'password_confirmation',
    'name',
    'avatar',
  ].find((name) => errors.value[name])
  if (field && step.value === 1) document.getElementById(`register-${field}`)?.focus()
  else alert.value?.$el.focus()
}
</script>

<template>
  <AuthLayout class="registration-page">
    <p class="login-eyebrow">Tài khoản HR</p>
    <h1 ref="heading" tabindex="-1">Đăng ký công ty</h1>
    <p class="subtitle">
      {{
        step === 1
          ? 'Tạo không gian làm việc và tài khoản quản lý của công ty.'
          : step === 2
            ? 'Kiểm tra thông tin trước khi đăng ký.'
            : 'Kiểm tra hộp thư để kích hoạt tài khoản.'
      }}
    </p>
    <BaseStepper
      class="registration-stepper"
      :current="step"
      :steps="['Nhập thông tin', 'Xác nhận', 'Hoàn tất']"
    />
    <BaseAlert
      v-if="error"
      ref="alert"
      tabindex="-1"
      :variant="uncertain ? 'warning' : 'danger'"
      class="registration-error"
      >{{ error }}</BaseAlert
    >
    <form
      v-if="step < 3"
      class="registration-form"
      method="post"
      enctype="multipart/form-data"
      novalidate
      :aria-busy="busy"
      @submit.prevent="submit"
    >
      <fieldset v-if="step === 1" :disabled="busy">
        <RegistrationFields
          v-model="draft"
          :errors="errors"
          :preview="preview"
          :avatar-name="avatar?.name || ''"
          @avatar="selectAvatar"
        />
      </fieldset>
      <RegistrationSummary v-else-if="review" :details="review" :preview="preview" />
      <div class="registration-actions">
        <BaseButton
          v-if="step === 2"
          variant="secondary"
          :disabled="busy || uncertain"
          @click="edit"
          >Sửa lại</BaseButton
        >
        <BaseButton
          type="submit"
          class="registration-submit"
          :loading="busy"
          :disabled="uncertain"
          >{{
            busy
              ? step === 1
                ? 'Đang kiểm tra…'
                : 'Đang đăng ký…'
              : step === 1
                ? 'Xác nhận'
                : 'Đăng ký'
          }}</BaseButton
        >
      </div>
      <p v-if="step === 2 && !uncertain" class="field-hint registration-note">
        Tài khoản chỉ được sử dụng sau khi bạn kích hoạt email.
      </p>
    </form>
    <div v-else class="registration-complete">
      <BaseAlert variant="success"
        >Đăng ký thành công. Email kích hoạt đã được gửi tới
        <span class="registration-email">{{ completedEmail }}</span>. Vui lòng bấm vào liên kết
        trong email trong vòng 24 giờ.</BaseAlert
      >
      <BaseAlert v-if="cleanupPending" variant="warning" class="registration-note"
        >Tài khoản đã được đăng ký. Ảnh của lần đăng ký cũ cần được quản trị viên kiểm tra và dọn
        sau.</BaseAlert
      >
    </div>
    <p class="login-footer">
      <RouterLink to="/login">{{
        step === 3 ? 'Đến trang đăng nhập' : 'Quay lại đăng nhập'
      }}</RouterLink>
    </p>
  </AuthLayout>
</template>

<style scoped>
.registration-stepper {
  margin-block: var(--space-6);
}
.registration-error {
  margin-bottom: var(--space-5);
}
.registration-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-6);
}
.registration-submit {
  flex: 1;
  min-height: 44px;
}
.registration-note {
  margin-top: var(--space-4);
}
.registration-email {
  overflow-wrap: anywhere;
}
</style>
