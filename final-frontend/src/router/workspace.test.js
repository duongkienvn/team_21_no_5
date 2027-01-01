import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRouter, createMemoryHistory } from 'vue-router'
import {
  homeForRole,
  workspaceNavigation,
  workspaceSession,
  workspaceFeatures,
} from '../navigation/workspace.js'
import { createAppRoutes } from './routes.js'
import { createAuthGuard } from './auth-guard.js'

const statusStub = { render: () => null }
const stubViews = (routes) =>
  routes.map((route) => ({
    ...route,
    ...(route.component ? { component: {} } : {}),
    ...(route.children ? { children: stubViews(route.children) } : {}),
  }))
const routerFor = (role, features) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: stubViews(
      createAppRoutes({ features, includeFoundation: true, statusView: statusStub }),
    ),
  })
  const auth = { role, authenticated: !!role, async initialize() {} }
  router.beforeEach(createAuthGuard(auth))
  return router
}

test('profile deep links and navigation are scoped to the matching role', async () => {
  for (const role of [null, 'admin', 'hr', 'employee']) {
    for (const target of ['hr', 'employee']) {
      const router = routerFor(role)
      await router.push(`/${target}/profile`)
      assert.equal(router.currentRoute.value.name, role === target ? `${target}-profile` : 'login')
      if (role === target) {
        const profile = workspaceNavigation(role, router).find(({ id }) => id === 'profile')
        assert.deepEqual(profile.to, { name: `${target}-profile` })
      }
    }
  }
})

test('registration is guest-only and every authenticated role returns Home, including forged forbidden queries', async () => {
  const registration = createAppRoutes({ statusView: statusStub }).find(
    ({ name }) => name === 'hr-register',
  )
  assert.ok(registration)
  assert.equal(registration.path, '/register')
  assert.equal(registration.meta.guestOnly, true)
  for (const role of [null, 'admin', 'hr', 'employee']) {
    for (const url of ['/register', '/register?reason=forbidden']) {
      const router = routerFor(role)
      await router.push(url)
      assert.equal(router.currentRoute.value.name, role ? `${role}-home` : 'hr-register')
    }
  }
})

test('employee password direct links and fresh-router refresh stay public for all roles', async () => {
  const url = '/employee/password?token=' + 'a'.repeat(64)
  for (const role of [null, 'admin', 'hr', 'employee']) {
    for (let refresh = 0; refresh < 2; refresh++) {
      const router = routerFor(role)
      await router.push(url)
      assert.equal(router.currentRoute.value.name, 'employee-password')
      assert.equal(router.currentRoute.value.query.token, 'a'.repeat(64))
      assert.equal(router.currentRoute.value.meta.guestOnly, undefined)
      assert.equal(router.currentRoute.value.meta.requiresAuth, undefined)
    }
  }
})

test('HR forgot-password direct links stay public and return-to-login follows existing role guards', async () => {
  for (const role of [null, 'admin', 'hr', 'employee']) {
    const router = routerFor(role)
    await router.push('/forgot-password')
    assert.equal(router.currentRoute.value.name, 'hr-forgot-password')
    assert.equal(router.currentRoute.value.meta.guestOnly, undefined)
    await router.push('/login')
    assert.equal(router.currentRoute.value.name, role ? `${role}-home` : 'login')
  }
})

test('activation email direct links and fresh-router refresh preserve access for every identity', async () => {
  for (const role of [null, 'admin', 'hr', 'employee']) {
    for (let refresh = 0; refresh < 2; refresh++) {
      const router = routerFor(role)
      await router.push('/activate?token=' + 'a'.repeat(64))
      assert.equal(router.currentRoute.value.name, 'hr-activation')
      assert.equal(router.currentRoute.value.meta.guestOnly, undefined)
      assert.equal(router.currentRoute.value.meta.requiresAuth, undefined)
      assert.equal(router.currentRoute.value.query.token, 'a'.repeat(64))
      await router.push('/login')
      assert.equal(router.currentRoute.value.name, role ? `${role}-home` : 'login')
    }
  }
})

test('entry/login select the real role Home, including refresh/deep links', async () => {
  for (const role of [null, 'admin', 'hr', 'employee']) {
    const router = routerFor(role)
    await router.push('/')
    assert.equal(router.currentRoute.value.name, role ? `${role}-home` : 'login')
    await router.push('/login')
    assert.equal(router.currentRoute.value.name, role ? `${role}-home` : 'login')
    if (role) {
      const fresh = routerFor(role)
      await fresh.push(`/${role}/home`)
      assert.equal(fresh.currentRoute.value.name, `${role}-home`)
      assert.deepEqual(homeForRole(role), { name: `${role}-home` })
    }
  }
})

test('Admin company accounts activates the existing navigation item and restricts both route and deep links', async () => {
  const admin = routerFor('admin')
  const links = workspaceNavigation('admin', admin).filter(({ id }) => id === 'accounts')
  assert.equal(links.length, 1)
  assert.deepEqual(links[0].to, { name: 'admin-accounts' })
  await admin.push(links[0].to)
  assert.equal(admin.currentRoute.value.fullPath, '/admin/accounts')
  assert.deepEqual(admin.currentRoute.value.meta.roles, ['admin'])
  assert.equal(admin.currentRoute.value.meta.navId, 'accounts')
  for (const role of [null, 'hr', 'employee']) {
    const router = routerFor(role)
    await router.push('/admin/accounts')
    assert.equal(router.currentRoute.value.name, 'login')
    assert.equal(router.currentRoute.value.query.reason, role ? 'forbidden' : undefined)
  }
})

test('department edit uses the HR workspace and keeps the existing list and create routes', async () => {
  const hr = routerFor('hr')
  await hr.push('/hr/departments/27/edit?q=HCNS&page=2&per_page=20')
  const edit = hr.currentRoute.value
  assert.equal(edit.name, 'hr-departments-edit')
  assert.equal(edit.meta.navId, 'departments')
  assert.deepEqual(edit.meta.roles, ['hr'])
  assert.deepEqual(edit.matched.at(-1).props.default(edit), { departmentId: '27' })
  await hr.push('/hr/departments/new')
  assert.equal(hr.currentRoute.value.name, 'hr-departments-create')
  await hr.push('/hr/departments')
  assert.equal(hr.currentRoute.value.name, 'hr-departments')
  for (const role of [null, 'admin', 'employee']) {
    const router = routerFor(role)
    await router.push('/hr/departments/27/edit')
    assert.equal(router.currentRoute.value.name, 'login')
  }
})
test('company settings and department routes coexist once with enforced HR metadata', () => {
  const routes = createAppRoutes({ statusView: statusStub })
  const hr = routes.find(({ name }) => name === 'hr-workspace').children
  assert.equal(new Set(hr.map(({ name }) => name)).size, hr.length)
  assert.equal(new Set(hr.map(({ path }) => path)).size, hr.length)
  for (const name of [
    'hr-company',
    'hr-departments',
    'hr-departments-create',
    'hr-departments-edit',
  ]) {
    const matches = hr.filter((route) => route.name === name)
    assert.equal(matches.length, 1, name)
    assert.equal(matches[0].meta.requiresAuth, true, name)
    assert.deepEqual(matches[0].meta.roles, ['hr'], name)
  }
})

test('wrong role URLs stay blocked without redirect loops; Foundation is protected', async () => {
  for (const role of ['admin', 'hr', 'employee'])
    for (const target of ['admin', 'hr', 'employee']) {
      const router = routerFor(role)
      await router.push(`/${target}/home`)
      assert.equal(router.currentRoute.value.name, role === target ? `${role}-home` : 'login')
      if (role !== target) assert.equal(router.currentRoute.value.query.reason, 'forbidden')
    }
  const anonymous = routerFor(null)
  await anonymous.push('/foundation')
  assert.equal(anonymous.currentRoute.value.name, 'login')
  assert.equal(
    createAppRoutes({ includeFoundation: false, statusView: statusStub }).some(
      (r) => r.name === 'foundation',
    ),
    false,
  )
  assert.equal(
    createAppRoutes({ statusView: statusStub }).some((r) => r.name === 'login-result'),
    false,
    'temporary receipt is removed',
  )
})
test('network failures reach the already-loaded retry view and preserve known identity', async () => {
  assert.throws(() => createAppRoutes(), /eagerly loaded/)
  const statusView = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: createAppRoutes({ statusView }),
  })
  const auth = {
    authenticated: true,
    role: 'hr',
    async initialize() {
      throw new Error('offline')
    },
  }
  router.beforeEach(createAuthGuard(auth))
  await router.push('/hr/home')
  assert.equal(router.currentRoute.value.name, 'auth-unavailable')
  assert.equal(router.currentRoute.value.matched.at(-1).components.default, statusView)
  assert.equal(auth.authenticated, true)
  assert.equal(auth.role, 'hr')
})

test('navigation is role-specific and unavailable features never create dead links', () => {
  const expected = {
    admin: ['accounts'],
    hr: ['company', 'departments', 'employees', 'attendance', 'leave', 'profile'],
    employee: ['attendance', 'leave', 'leave-create', 'profile'],
  }
  for (const role of Object.keys(expected)) {
    const router = routerFor(role, {})
    assert.deepEqual(
      workspaceFeatures(role).map((f) => f.id),
      expected[role],
    )
    const navigation = workspaceNavigation(role, router)
    assert.equal(navigation[0].id, 'home')
    assert.deepEqual(navigation[0].to, homeForRole(role))
    assert.equal(navigation.length, expected[role].length + 1)
    for (const item of navigation.slice(1)) {
      assert.equal(item.unavailable, true)
      assert.equal(item.to, undefined)
      assert.equal(item.href, undefined)
    }
  }
})
test('the registered attendance view opens from HR navigation and blocks other roles', async () => {
  const hr = routerFor('hr')
  const item = workspaceNavigation('hr', hr).find(({ id }) => id === 'attendance')
  assert.deepEqual(item.to, { name: 'hr-attendance' })
  await hr.push(item.to)
  assert.equal(hr.currentRoute.value.fullPath, '/hr/attendance')
  assert.equal(hr.currentRoute.value.meta.navId, 'attendance')
  assert.deepEqual(hr.currentRoute.value.meta.roles, ['hr'])
  for (const role of ['admin', 'employee', null]) {
    const router = routerFor(role)
    await router.push('/hr/attendance')
    assert.equal(router.currentRoute.value.name, 'login')
  }
})

test('the real company settings route enables HR Home/sidebar and protects direct URLs', async () => {
  const hr = routerFor('hr')
  const item = workspaceNavigation('hr', hr).find(({ id }) => id === 'company')
  assert.equal(item.unavailable, false)
  assert.deepEqual(item.to, { name: 'hr-company' })
  await hr.push(item.to)
  assert.equal(hr.currentRoute.value.fullPath, '/hr/company')
  assert.equal(hr.currentRoute.value.meta.navId, 'company')
  assert.deepEqual(hr.currentRoute.value.meta.roles, ['hr'])
  for (const role of ['admin', 'employee', null]) {
    const router = routerFor(role)
    await router.push('/hr/company')
    assert.equal(router.currentRoute.value.name, 'login')
    assert.equal(router.currentRoute.value.query.reason, role ? 'forbidden' : undefined)
  }
})

test('employee attendance is linked from Home navigation and restricted to employees', async () => {
  const router = routerFor('employee')
  const item = workspaceNavigation('employee', router).find(({ id }) => id === 'attendance')
  assert.equal(item.unavailable, false)
  assert.deepEqual(item.to, { name: 'employee-attendance' })
  await router.push(item.to)
  assert.equal(router.currentRoute.value.fullPath, '/employee/attendance')
  assert.equal(router.currentRoute.value.meta.navId, 'attendance')
  assert.deepEqual(router.currentRoute.value.meta.roles, ['employee'])
  for (const role of ['admin', 'hr', null]) {
    const other = routerFor(role)
    await other.push('/employee/attendance')
    assert.equal(other.currentRoute.value.name, 'login')
  }
})

test('the employee list is linked from HR navigation and protected by the HR role', async () => {
  const hr = routerFor('hr')
  const item = workspaceNavigation('hr', hr).find(({ id }) => id === 'employees')
  assert.deepEqual(item.to, { name: 'hr-employees' })
  await hr.push(item.to)
  assert.equal(hr.currentRoute.value.fullPath, '/hr/employees')
  assert.equal(hr.currentRoute.value.meta.navId, 'employees')
  for (const role of ['admin', 'employee', null]) {
    const router = routerFor(role)
    await router.push('/hr/employees')
    assert.equal(router.currentRoute.value.name, 'login')
  }
})

test('the department view opens through real HR navigation and direct URLs with role protection', async () => {
  const hr = routerFor('hr')
  const item = workspaceNavigation('hr', hr).find(({ id }) => id === 'departments')
  assert.deepEqual(item.to, { name: 'hr-departments' })
  assert.equal(item.unavailable, false)
  assert.equal(hr.hasRoute('hr-departments-create'), true)
  await hr.push(item.to)
  assert.equal(hr.currentRoute.value.fullPath, '/hr/departments')
  assert.equal(hr.currentRoute.value.meta.navId, 'departments')
  assert.deepEqual(hr.currentRoute.value.meta.roles, ['hr'])
  const refreshed = routerFor('hr')
  await refreshed.push('/hr/departments')
  assert.equal(refreshed.currentRoute.value.name, 'hr-departments')
  for (const role of ['admin', 'employee', null]) {
    const router = routerFor(role)
    await router.push('/hr/departments')
    assert.equal(router.currentRoute.value.name, 'login')
    assert.equal(router.currentRoute.value.query.reason, role ? 'forbidden' : undefined)
  }
})

test('the real create route keeps the department navigation and HR role guard', async () => {
  const hr = routerFor('hr')
  await hr.push('/hr/departments/new')
  assert.equal(hr.currentRoute.value.name, 'hr-departments-create')
  assert.equal(hr.currentRoute.value.meta.navId, 'departments')
  assert.deepEqual(hr.currentRoute.value.meta.roles, ['hr'])
  assert.equal(hr.currentRoute.value.meta.requiresAuth, true)
  for (const role of ['admin', 'employee', null]) {
    const router = routerFor(role)
    await router.push('/hr/departments/new')
    assert.equal(router.currentRoute.value.name, 'login')
    assert.equal(router.currentRoute.value.query.reason, role ? 'forbidden' : undefined)
  }
})

test('registering B/C components enables their navigation and keeps role/active metadata', async () => {
  const features = {
    hr: [
      { path: 'departments', name: 'hr-departments', component: {} },
      { path: 'departments/new', name: 'hr-departments-create', component: {} },
      {
        path: 'employees',
        name: 'hr-employees',
        component: {},
        meta: { requiresAuth: false, roles: ['admin'] },
      },
      { path: 'attendance', name: 'hr-attendance', component: {} },
    ],
  }
  const router = routerFor('hr', features)
  for (const name of ['hr-departments', 'hr-departments-create', 'hr-employees', 'hr-attendance']) {
    await router.push({ name })
    assert.deepEqual(router.currentRoute.value.meta.roles, ['hr'])
    assert.equal(router.currentRoute.value.meta.requiresAuth, true)
  }
  await router.push({ name: 'hr-departments-create' })
  assert.equal(router.currentRoute.value.meta.navId, 'departments')
  const departments = workspaceNavigation('hr', router).find((i) => i.id === 'departments')
  assert.deepEqual(departments.to, { name: 'hr-departments' })
  assert.equal(departments.unavailable, false)
  const employee = routerFor('employee', features)
  await employee.push('/hr/departments')
  assert.equal(employee.currentRoute.value.name, 'login')
  assert.throws(
    () =>
      createAppRoutes({
        statusView: statusStub,
        features: { hr: [{ path: 'blank', name: 'hr-blank' }] },
      }),
    /component/i,
  )
})
test('header metadata uses account data, minute precision, safe avatar paths and tenant identity', () => {
  const base = 'http://127.0.0.1:8000'
  const admin = workspaceSession(
    {
      identity: { role: 'admin', login_id: 'actual-admin', logged_in_at: '2026-12-10 10:20:30' },
      avatar: 'ignored.png',
    },
    base,
  )
  assert.equal(admin.name, 'actual-admin')
  assert.equal(admin.avatar, '')
  assert.equal(admin.lastLogin, '2026-12-10 10:20')
  for (const [role, companyName, id] of [
    ['hr', 'Company A', 1],
    ['hr', 'Company B', 2],
    ['employee', 'Company A', 1],
    ['employee', 'Company B', 21],
  ]) {
    const auth = {
      identity: {
        id,
        role,
        name: 'Actual account',
        code: 'NV0001',
        logged_in_at: '2026-12-10 11:22:33',
      },
      company: { name: companyName },
      avatar: 'avatar name.png',
    }
    const result = workspaceSession(auth, base)
    assert.equal(result.name, 'Actual account')
    assert.equal(result.companyName, companyName)
    assert.equal(result.avatar, `${base}/avatar/avatar%20name.png`)
    if (role === 'employee') {
      assert.equal(result.employeeCode, 'NV0001')
      const basename = 'abcd0123'.repeat(4) + '.png'
      const uploaded = workspaceSession({ ...auth, avatar: basename }, base)
      assert.equal(uploaded.avatar, `${base}/avatar/employee/${basename}`)
      assert.equal(uploaded.avatarFallback, `${base}/avatar/${basename}`)
    }
    for (const avatar of ['../secret.png', 'https://example.test/image.png', 'bad\\path.png'])
      assert.equal(workspaceSession({ ...auth, avatar }, base).avatar, '')
  }
  assert.equal(workspaceSession({ identity: null }, base), null)
})

test('attendance editing and leave creation keep the correct sidebar and role', async () => {
  for (const [role, path, nav] of [
    ['hr', '/hr/leave', 'leave'],
    ['hr', '/hr/attendance/1/2024-02-01/edit', 'attendance'],
    ['employee', '/employee/leave', 'leave'],
    ['employee', '/employee/leave/new', 'leave-create'],
  ]) {
    const router = routerFor(role)
    await router.push(path)
    assert.equal(router.currentRoute.value.meta.navId, nav)
    assert.deepEqual(router.currentRoute.value.meta.roles, [role])
    for (const other of ['hr', 'admin', 'employee', null].filter((r) => r !== role)) {
      const denied = routerFor(other)
      await denied.push(path)
      assert.equal(denied.currentRoute.value.name, 'login')
    }
  }
})
