import { createPinia } from 'pinia'
import { createApp, h } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from '../App.vue'
import AuthLayout from '../layouts/AuthLayout.vue'
import { companySettingsServiceKey } from '../composables/company-settings.js'
import { createAppRoutes, featureRoutes } from '../router/routes.js'
import { useAuthStore } from '../stores/auth.js'
import { createCompanySettingsMock } from './company-settings-mock.js'
import '../assets/main.css'

if (import.meta.env.DEV) {
  const previewStatus = {
    render: () =>
      h(AuthLayout, null, {
        default: () => [
          h('h1', 'Xem trước cấu hình công ty'),
          h('a', { href: `${location.pathname}${location.search}` }, 'Mở lại bản xem trước'),
        ],
      }),
  }
  const routes = createAppRoutes({
    statusView: previewStatus,
    features: {
      hr: featureRoutes.hr.filter(({ name }) => name === 'hr-company'),
    },
  })
  // The preview never opens a real login form or calls the live authentication service.
  const loginRoute = routes.find((route) => route.name === 'login')
  loginRoute.component = previewStatus
  const router = createRouter({
    history: createWebHashHistory(),
    routes,
    scrollBehavior: () => ({ top: 0 }),
  })
  const pinia = createPinia()
  const auth = useAuthStore(pinia)
  const scenario = new URLSearchParams(location.search).get('scenario')
  const mock = createCompanySettingsMock(scenario)
  auth.$patch({
    initialized: true,
    identity: { id: 1, role: 'hr', name: 'Nhân sự mẫu' },
    company: { id: 1, name: 'Công ty TNHH An Bình' },
  })
  auth.logout = async () => {
    auth.invalidate()
    return true
  }
  router.beforeEach((to) => {
    if (to.name === 'entry' && auth.authenticated) return { name: 'hr-company' }
    if (to.meta.requiresAuth && !auth.authenticated) return { name: 'login' }
  })
  const app = createApp(App).provide(companySettingsServiceKey, mock).use(pinia).use(router)
  await router.isReady()
  app.mount('#app')
}
