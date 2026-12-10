import { createRouter, createWebHistory } from 'vue-router'
import { createAppRoutes } from './routes'
import AuthStatusView from '@/views/AuthStatusView.vue'

const router = createRouter({
  history: createWebHistory(),
  // The network-error view must already be loaded when the connection is lost.
  routes: createAppRoutes({ includeFoundation: import.meta.env.DEV, statusView: AuthStatusView }),
  scrollBehavior(to) {
    return to.hash ? { el: to.hash } : { top: 0 }
  },
})

router.afterEach((to) => {
  document.title = `${to.meta.title || 'Workspace'} · Team 21 HRM`
})
export default router
