import { workspaceRoles, workspaceFeatures, homeForRole } from '../navigation/workspace.js'

// B/C register real view components here. Missing implementations have no routes or links.
export const featureRoutes = {
  admin: [
    {
      path: 'accounts',
      name: 'admin-accounts',
      component: () => import('../views/AdminCompanyAccountsView.vue'),
    },
  ],
  hr: [
    {
      path: 'profile',
      name: 'hr-profile',
      component: () => import('../views/HrProfileView.vue'),
    },
    {
      path: 'attendance/:employeeId(\\d+)/:date/edit',
      name: 'hr-attendance-edit',
      component: () => import('../views/AttendanceEditView.vue'),
      meta: { title: 'Sửa công' },
    },
    {
      path: 'company',
      name: 'hr-company',
      component: () => import('../views/CompanySettingsView.vue'),
    },
    {
      path: 'departments/new',
      name: 'hr-departments-create',
      component: () => import('../views/DepartmentCreateView.vue'),
      meta: { title: 'Tạo phòng ban' },
    },
    {
      path: 'departments/:id(\\d+)/edit',
      name: 'hr-departments-edit',
      component: () => import('../views/DepartmentCreateView.vue'),
      props: (route) => ({ departmentId: route.params.id }),
      meta: { title: 'Sửa phòng ban' },
    },
    {
      path: 'departments',
      name: 'hr-departments',
      component: () => import('../views/DepartmentsView.vue'),
    },
    {
      path: 'employees/new',
      name: 'hr-employee-registration',
      component: () => import('../views/EmployeeRegistrationView.vue'),
      meta: { title: 'Đăng ký nhân viên' },
    },
    {
      path: 'employees/:id/edit',
      name: 'hr-employee-edit',
      component: () => import('../views/EmployeeRegistrationView.vue'),
      props: (route) => ({ employeeId: route.params.id }),
      meta: { title: 'Sửa thông tin nhân viên' },
    },
    {
      path: 'employees',
      name: 'hr-employees',
      component: () => import('../views/EmployeesView.vue'),
    },
    {
      path: 'leave',
      name: 'hr-leave',
      component: () => import('../views/HrLeaveView.vue'),
    },
    {
      path: 'attendance',
      name: 'hr-attendance',
      component: () => import('../views/AttendanceView.vue'),
    },
  ],
  employee: [
    {
      path: 'profile',
      name: 'employee-profile',
      component: () => import('../views/EmployeeProfileView.vue'),
    },
    {
      path: 'leave',
      name: 'employee-leave',
      component: () => import('../views/EmployeeLeaveHistoryView.vue'),
    },
    {
      path: 'leave/new',
      name: 'employee-leave-create',
      component: () => import('../views/EmployeeLeaveView.vue'),
    },
    {
      path: 'attendance',
      name: 'employee-attendance',
      component: () => import('../views/EmployeeAttendanceView.vue'),
    },
  ],
}

export function createAppRoutes({
  features = featureRoutes,
  includeFoundation = false,
  statusView,
} = {}) {
  if (!statusView) throw new Error('Provide the eagerly loaded session status view')
  return [
    {
      path: '/',
      name: 'entry',
      component: statusView,
      meta: { entry: true },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
      meta: { title: 'Đăng nhập', guestOnly: true },
    },
    {
      path: '/activate',
      name: 'hr-activation',
      component: () => import('../views/HrActivationView.vue'),
      meta: { title: 'Kích hoạt tài khoản HR' },
    },
    {
      path: '/register',
      name: 'hr-register',
      component: () => import('../views/HrRegistrationView.vue'),
      meta: { title: 'Đăng ký công ty', guestOnly: true },
    },
    {
      path: '/employee/password',
      name: 'employee-password',
      component: () => import('../views/EmployeePasswordView.vue'),
      meta: { title: 'Đặt mật khẩu nhân viên' },
    },
    {
      path: '/forgot-password',
      name: 'hr-forgot-password',
      component: () => import('../views/HrForgotPasswordView.vue'),
      meta: { title: 'Quên mật khẩu' },
    },
    {
      path: '/auth/unavailable',
      name: 'auth-unavailable',
      component: statusView,
      meta: { title: 'Kiểm tra phiên' },
    },
    ...workspaceRoles.map((role) => ({
      path: `/${role}`,
      name: `${role}-workspace`,
      component: () => import('../layouts/WorkspaceLayout.vue'),
      redirect: homeForRole(role),
      meta: { requiresAuth: true, roles: [role] },
      children: [
        {
          path: 'home',
          name: `${role}-home`,
          component: () => import('../views/HomeView.vue'),
          meta: { title: 'Trang chủ', navId: 'home' },
        },
        ...(features[role] || []).map((route) => {
          if (!route.component) throw new Error(`Register a real component for ${route.name}`)
          const feature = workspaceFeatures(role).find(
            (item) => item.routeName === route.name || item.relatedRoutes?.includes(route.name),
          )
          return {
            ...route,
            meta: {
              title: feature?.title,
              navId: feature?.id,
              ...route.meta,
              requiresAuth: true,
              roles: [role],
            },
          }
        }),
      ],
    })),
    ...(includeFoundation
      ? [
          {
            path: '/foundation',
            name: 'foundation',
            component: () => import('../views/FoundationView.vue'),
            meta: { title: 'UI Foundation', requiresAuth: true },
          },
        ]
      : []),
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ]
}
