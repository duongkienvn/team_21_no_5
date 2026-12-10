import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './assets/main.css'
import { useAuthStore } from './stores/auth'
import { createAuthGuard } from './router/auth-guard'

const pinia = createPinia()
const auth = useAuthStore(pinia)
auth.connect()
router.beforeEach(createAuthGuard(auth))
watch(
  () => auth.invalidationVersion,
  () => {
    if (router.currentRoute.value.meta.requiresAuth || router.currentRoute.value.meta.roles)
      router.replace({ name: 'login', query: { reason: 'expired' } })
  },
)
createApp(App).use(pinia).use(router).mount('#app')
