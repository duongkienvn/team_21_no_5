import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRouter, createMemoryHistory } from 'vue-router'
import { createAuthGuard, safeAuthRedirect } from './auth-guard.js'

async function fixture(role, error) {
  let calls = 0
  const auth = {
    role,
    authenticated: !!role,
    async initialize() {
      calls++
      if (error) throw error
    },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'public', component: {} },
      { path: '/login', name: 'login', component: {} },
      { path: '/auth/unavailable', name: 'auth-unavailable', component: {} },
      ...['admin', 'hr', 'employee'].map((r) => ({
        path: `/${r}`,
        name: r,
        component: {},
        meta: { requiresAuth: true, roles: [r] },
      })),
    ],
  })
  router.beforeEach(createAuthGuard(auth))
  return { router, calls: () => calls }
}

test('login and retry return paths stay within the app and cannot loop through the error route', () => {
  for (const path of [
    'https://example.test',
    '//example.test',
    '/\\example.test',
    '/auth/unavailable',
    '/bad\npath',
    null,
  ]) {
    assert.equal(safeAuthRedirect(path, '/fallback'), '/fallback')
  }
  assert.equal(safeAuthRedirect('/hr?tab=current'), '/hr?tab=current')
})

test('concurrent real-router guards share restoration and the latest navigation wins', async () => {
  const { createPinia, setActivePinia } = await import('pinia')
  const { useAuthStore } = await import('../stores/auth.js')
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.connect()
  const original = globalThis.fetch
  let finish,
    calls = 0
  const started = new Promise((resolve) => {
    globalThis.fetch = () => {
      calls++
      resolve()
      return new Promise((r) => {
        finish = r
      })
    }
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: {} },
      { path: '/first', component: {}, meta: { requiresAuth: true, roles: ['hr'] } },
      { path: '/second', component: {}, meta: { requiresAuth: true, roles: ['hr'] } },
    ],
  })
  router.beforeEach(createAuthGuard(auth))
  try {
    const first = router.push('/first')
    await started
    const second = router.push('/second')
    finish(
      Response.json({
        success: true,
        code: 200,
        message: 'OK',
        errors: {},
        data: {
          authenticated: true,
          identity: { id: 1, role: 'hr' },
          company: null,
          csrf_token: 'a'.repeat(64),
        },
      }),
    )
    await Promise.all([first, second])
    assert.equal(router.currentRoute.value.path, '/second')
    assert.equal(calls, 1)
  } finally {
    globalThis.fetch = original
  }
})
test('guards protect direct URLs and enforce all three role matrices', async () => {
  for (const role of [null, 'admin', 'hr', 'employee'])
    for (const target of ['admin', 'hr', 'employee']) {
      const { router } = await fixture(role)
      await router.push(`/${target}`)
      assert.equal(router.currentRoute.value.name, role === target ? target : 'login')
      if (role && role !== target) assert.equal(router.currentRoute.value.query.reason, 'forbidden')
      await router.push('/login')
      assert.equal(router.currentRoute.value.name, 'login', 'no login redirect loop')
    }
})
test('public routes do not restore; network error routes to retry state without logging out', async () => {
  const { router, calls } = await fixture('hr', { status: 0 })
  await router.push('/')
  assert.equal(calls(), 0)
  await router.push('/hr')
  assert.equal(router.currentRoute.value.name, 'auth-unavailable')
  assert.equal(router.currentRoute.value.query.redirect, '/hr')
})
