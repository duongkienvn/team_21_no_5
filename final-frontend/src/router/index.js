import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { title: 'Đăng nhập' },
    },
    {
      path: '/login/result/:role(admin|hr|employee)',
      name: 'login-result',
      component: () => import('@/views/LoginResultView.vue'),
      meta: {
        title: 'Phiên đăng nhập',
        requiresAuth: true,
        roles: ['admin', 'hr', 'employee'],
        roleParam: 'role',
      },
    },
    {
      path: '/auth/unavailable',
      name: 'auth-unavailable',
      component: () => import('@/views/LoginResultView.vue'),
      meta: { title: 'Kiểm tra phiên' },
    },
    { path: '/', name: 'foundation', component: () => import('@/views/FoundationView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior(to) {
    return to.hash ? { el: to.hash } : { top: 0 }
  },
})

router.afterEach((to) => {
  document.title = `${to.meta.title || 'Foundation'} · Team 21 HRM`
})
export default router
