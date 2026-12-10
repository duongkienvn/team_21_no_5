// Component fixtures only. Load explicitly through Vite; never imported by the app.
import { createApp, h, nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppLayout from './AppLayout.vue'
import BaseCard from '@/components/common/BaseCard.vue'

export async function runWorkspaceComponentTests() {
  const results = []
  const check = (ok, label) => {
    if (!ok) throw new Error(label)
    results.push(label)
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
        h(AppLayout, {
          session: {
            role,
            name: 'UI account',
            companyName: 'UI tenant',
            employeeCode: 'TEST01',
            lastLogin: '2026-12-10 12:34',
          },
          menu: [
            { id: 'home', label: 'Trang chủ', to: '/' },
            { id: 'pending', label: 'Chức năng tiếp theo', unavailable: true },
          ],
          active: 'home',
        }),
      )
      const trigger = host.querySelector('[data-account-trigger]')
      trigger.focus()
      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      )
      await nextTick()
      const items = [...host.querySelectorAll('[role="menuitem"]')]
      check(
        trigger.getAttribute('aria-expanded') === 'true' && document.activeElement === items[0],
        `${role}: ArrowDown opens and focuses first menu item`,
      )
      check(items.length === (role === 'admin' ? 1 : 2), `${role}: correct account actions`)
      check(
        host.querySelector('.avatar').getBoundingClientRect().width === 32,
        `${role}: header avatar is 32px`,
      )
      check(
        host.querySelector('.account-dropdown p').textContent.includes('2026-12-10 12:34'),
        `${role}: login time uses minute precision`,
      )
      if (role !== 'admin') {
        const profile = host.querySelector('[data-profile-link]')
        check(
          profile.getAttribute('aria-disabled') === 'true' && !profile.hasAttribute('href'),
          `${role}: unavailable profile has no dead link`,
        )
        profile.click()
        await nextTick()
        check(
          trigger.getAttribute('aria-expanded') === 'true',
          `${role}: disabled profile does not activate`,
        )
      }
      if (role === 'employee')
        check(
          host.querySelector('.account-dropdown p').textContent.includes('TEST01 · UI tenant'),
          'employee: dropdown identifies tenant and employee',
        )
      items[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }),
      )
      check(document.activeElement === items.at(-1), `${role}: End focuses last action`)
      items
        .at(-1)
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }),
        )
      check(document.activeElement === items[0], `${role}: Home focuses first action`)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await nextTick()
      check(
        trigger.getAttribute('aria-expanded') === 'false' && document.activeElement === trigger,
        `${role}: Escape closes and restores focus`,
      )
      trigger.click()
      await nextTick()
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      await nextTick()
      check(
        trigger.getAttribute('aria-expanded') === 'false',
        `${role}: outside pointer closes dropdown`,
      )
      trigger.click()
      await nextTick()
      host
        .querySelector('[role="menuitem"]')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }))
      await nextTick()
      check(
        trigger.getAttribute('aria-expanded') === 'false' && document.activeElement === trigger,
        `${role}: Tab closes from the trigger so native tab order can continue`,
      )
      const pending = host.querySelector('[data-nav-id="pending"]')
      check(
        pending.getAttribute('aria-disabled') === 'true' &&
          !pending.hasAttribute('href') &&
          !pending.querySelector('a'),
        `${role}: unavailable sidebar item is not a link`,
      )
      check(
        host.querySelector('[data-nav-id="home"]').getAttribute('aria-current') === 'page',
        `${role}: active navigation is marked`,
      )
      if (innerWidth <= 760) {
        const toggle = host.querySelector('.mobile-menu')
        toggle.focus()
        toggle.click()
        await nextTick()
        await nextTick()
        const dialog = host.querySelector('dialog[open]')
        check(
          !!dialog && toggle.getAttribute('aria-expanded') === 'true',
          `${role}: mobile drawer opens`,
        )
        dialog.querySelector('a').click()
        await nextTick()
        await nextTick()
        check(
          !dialog.open && document.activeElement === toggle,
          `${role}: drawer navigation closes and restores focus`,
        )
      }
    }
    await mount(() => h(BaseCard, {}, { default: () => h('h1', 'Welcome') }))
    check(
      !host.querySelector('.card-heading') && host.querySelector('h1'),
      'BaseCard supports a headerless welcome without duplicate headings',
    )
    return results
  } finally {
    app?.unmount()
    host.remove()
  }
}
