// Browser-only component integration checks, loaded through Vite during review.
// These fixtures never enter the application bundle or create authentication routes.
import { createApp, h, nextTick, ref } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppLayout from './AppLayout.vue'
import AuthLayout from './AuthLayout.vue'
import BaseAvatar from '@/components/common/BaseAvatar.vue'
import BaseChoice from '@/components/common/BaseChoice.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import BaseTable from '@/components/common/BaseTable.vue'

export async function runLayoutTests() {
  const results = []
  const check = (condition, message) => {
    if (!condition) throw new Error(message)
    results.push(message)
  }
  const host = document.createElement('div')
  document.body.append(host)
  let app
  const mount = async (render) => {
    app?.unmount()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { render: () => null } }],
    })
    await router.push('/')
    app = createApp({ render }).use(router)
    app.mount(host)
    await nextTick()
  }
  try {
    for (const role of ['admin', 'hr', 'employee']) {
      await mount(() =>
        h(
          AppLayout,
          {
            session: {
              role,
              name: 'Tài khoản kiểm thử',
              companyName: 'Tenant kiểm thử',
              employeeCode: 'TEST01',
            },
            profileTo: '#profile-test',
            menu: [
              { label: 'Chỉ Admin', href: '#admin-test', roles: ['admin'] },
              { label: 'Chỉ HR', href: '#hr-test', roles: ['hr'] },
              { label: 'Chỉ NV', href: '#employee-test', roles: ['employee'] },
            ],
          },
          { default: () => h('p', 'Nội dung kiểm thử layout') },
        ),
      )
      const sidebar = host.querySelector('.sidebar')
      check(
        sidebar.querySelectorAll('a').length === 1,
        `${role}: navigation is filtered by supplied role`,
      )
      const trigger = host.querySelector('[data-account-trigger]')
      trigger.click()
      await nextTick()
      check(
        host.querySelectorAll('[data-profile-link]').length === (role === 'admin' ? 0 : 1),
        `${role}: correct profile visibility`,
      )
      check(host.querySelectorAll('[data-logout]').length === 1, `${role}: logout action present`)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await nextTick()
      check(
        trigger.getAttribute('aria-expanded') === 'false',
        `${role}: Escape closes account disclosure`,
      )
    }
    await mount(() => h(AppLayout))
    check(!host.querySelector('[data-account-trigger]'), 'anonymous Foundation has no fake account')
    await mount(() => h(AppLayout, { menu: [{ id: 'home', label: 'Foundation', to: '/' }] }))
    check(
      host.querySelector('.sidebar a')?.getAttribute('href') === '/',
      'router navigation retains its destination',
    )
    await mount(() =>
      h(
        AuthLayout,
        {},
        { default: () => h('p', { id: 'auth-slot-test' }, 'Nội dung auth chưa có nghiệp vụ') },
      ),
    )
    check(
      !!host.querySelector('#auth-slot-test') && !host.querySelector('form'),
      'AuthLayout provides slots without mock login',
    )
    if (innerWidth <= 760)
      check(
        host.querySelector('.auth-side').getBoundingClientRect().height < 120,
        'mobile auth panel keeps only compact brand',
      )
    const illustration = host.querySelector('.auth-visual')
    await illustration.decode()
    check(illustration.naturalWidth > 0, 'auth illustration loads as a standalone SVG asset')

    const choices = ref([])
    const radio = ref('first')
    await mount(() =>
      h('div', [
        h(BaseChoice, {
          id: 'test-choice',
          label: 'Chọn',
          value: 'one',
          modelValue: choices.value,
          'onUpdate:modelValue': (v) => {
            choices.value = v
          },
        }),
        h(BaseChoice, {
          id: 'test-radio',
          type: 'radio',
          name: 'test-radio',
          label: 'Radio',
          value: 'second',
          modelValue: radio.value,
          'onUpdate:modelValue': (v) => {
            radio.value = v
          },
        }),
      ]),
    )
    host.querySelector('#test-choice').click()
    host.querySelector('#test-radio').click()
    await nextTick()
    check(
      choices.value.includes('one') && radio.value === 'second',
      'checkbox array and radio v-model work',
    )
    await mount(() =>
      h(BaseTable, {
        columns: [{ key: 'name', label: 'Tiêu đề' }],
        rows: [],
        caption: 'Bảng kiểm thử',
        loading: true,
      }),
    )
    check(
      !!host.querySelector('thead') &&
        host.querySelector('table').getAttribute('aria-busy') === 'true' &&
        !host.querySelector('.empty-state'),
      'table loading preserves header and replaces empty',
    )
    await mount(() => h(BaseAvatar, { src: '/missing-avatar-for-test.png', alt: 'Ảnh kiểm thử' }))
    host.querySelector('img').dispatchEvent(new Event('error'))
    await nextTick()
    check(
      !host.querySelector('img') && !!host.querySelector('.avatar .icon'),
      'avatar image failure uses accessible fallback',
    )

    const open = ref(true)
    let confirmed = false
    await mount(() =>
      h(BaseModal, {
        modelValue: open.value,
        'onUpdate:modelValue': (v) => {
          open.value = v
        },
        title: 'Xác nhận kiểm thử',
        confirmText: 'Tiếp tục',
        onConfirm: () => {
          confirmed = true
        },
      }),
    )
    await nextTick()
    host.querySelector('[data-modal-confirm]').click()
    await nextTick()
    check(
      confirmed && host.querySelector('dialog').open,
      'confirmation emits and waits for caller result',
    )
    open.value = false
    await nextTick()
    await nextTick()
    // close() queues a native event. Reopen before that event is delivered.
    let cancelled = 0
    await mount(() =>
      h(BaseModal, {
        modelValue: open.value,
        'onUpdate:modelValue': (value) => (open.value = value),
        title: 'Đóng và mở lại',
        onCancel: () => cancelled++,
      }),
    )
    open.value = true
    await nextTick()
    await nextTick()
    const dialog = host.querySelector('dialog')
    const closed = new Promise((resolve) =>
      dialog.addEventListener('close', resolve, { once: true }),
    )
    open.value = false
    await nextTick()
    await nextTick()
    open.value = true
    await nextTick()
    await nextTick()
    await closed
    await nextTick()
    check(open.value && dialog.open, 'a queued close event cannot dismiss a reopened dialog')
    check(cancelled === 0, 'a stale close event does not emit cancel')
    const nativeClosed = new Promise((resolve) =>
      dialog.addEventListener('close', resolve, { once: true }),
    )
    dialog.close()
    await nativeClosed
    await nextTick()
    check(!open.value && cancelled === 1, 'a current native close still synchronizes the model')
    return results
  } finally {
    app?.unmount()
    host.remove()
  }
}
