import { createApp, h } from 'vue'
import { createRouter, createWebHashHistory, RouterView } from 'vue-router'
import AppLayout from '../layouts/AppLayout.vue'
import DepartmentCreateView from '../views/DepartmentCreateView.vue'
import DepartmentsView from '../views/DepartmentsView.vue'
import { validateDepartment } from '../composables/department-create.js'
import { departmentRequestKey } from '../composables/departments.js'
import { ApiError } from '../services/api.js'
import '../assets/main.css'

const activeManagers = [
  { id: 101, code: 'NV0101', name: 'Nguyễn Minh An' },
  { id: 102, code: 'NV0102', name: 'Trần Thu Hà' },
  { id: 103, code: 'NV0103', name: 'Lê Quang Minh' },
]
const formerManager = { id: 104, code: 'NV0104', name: 'Phạm Ngọc Linh (đã nghỉ việc)' }
const departmentNames = [
  ['TRONG', 'Phòng Dự án chưa có nhân viên'],
  ['BAOCAO', 'Báo cáo quản trị'],
  ['LUUTRU', 'Lưu trữ'],
  ['DULIEU', 'Dữ liệu'],
  ['NGANQUY', 'Ngân quỹ'],
  ['PHAPCHE', 'Pháp chế'],
  ['DAOTAO', 'Đào tạo nội bộ'],
  ['KHO', 'Kho vận'],
  ['MUASAM', 'Mua sắm'],
  ['VANHANH', 'Vận hành'],
  ['THIETKE', 'Thiết kế'],
  ['KINHDOANH', 'Kinh doanh'],
  ['DOITAC', 'Quan hệ đối tác'],
  ['CHATLUONG', 'Quản lý chất lượng'],
  ['KETOAN', 'Kế toán'],
  ['MARKETING', 'Truyền thông'],
  ['HOTRO', 'Hỗ trợ khách hàng'],
  ['SANPHAM', 'Phát triển sản phẩm'],
  ['HATANG', 'Hạ tầng'],
  ['NGHIVIEC', 'Phòng Lưu hồ sơ (còn nhân viên đã nghỉ)'],
  ['HCNS', 'Hành chính – Nhân sự'],
]

function envelope(data, code = 200) {
  return { success: true, code, message: '', data, errors: {} }
}

function searchable(value) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
}

function fixtureRequest(scenario) {
  const departments = new Map(
    (scenario === 'empty' ? [] : departmentNames).map(([code, name], index) => {
      const id = index + 1
      const manager =
        code === 'NGHIVIEC'
          ? formerManager
          : id % 4 === 1 && id !== 1
            ? activeManagers[index % activeManagers.length]
            : null
      return [
        id,
        {
          id,
          code,
          name,
          description: code === 'HCNS' ? 'Phụ trách công tác hành chính và nhân sự.' : '',
          manager_id: manager?.id ?? null,
          manager_name: manager?.name ?? null,
        },
      ]
    }),
  )
  const employees = [
    { departmentId: 21, active: true },
    { departmentId: 21, active: true },
    { departmentId: 21, active: true },
    { departmentId: 20, active: false },
    { departmentId: 17, active: true },
    { departmentId: 13, active: true },
  ]
  let nextId = departmentNames.length + 1
  let failList = scenario === 'error'
  let failDetail = scenario === 'edit-error'
  let loseDeleteResponse = scenario === 'delete-uncertain'

  async function get(route, { params = {}, signal } = {}) {
    await new Promise((resolve) => setTimeout(resolve, params.q === 'HCNS' ? 500 : 200))
    signal?.throwIfAborted()
    if (route === 'department-manager-options') return envelope({ items: activeManagers })
    if (route === 'department') {
      if (failDetail) {
        failDetail = false
        throw new ApiError('Tạm thời không tải được dữ liệu.', 503)
      }
      return envelope({ ...find(params.id) })
    }
    if (route !== 'departments') throw new ApiError('Không tìm thấy tài nguyên.', 404)
    if (failList) {
      failList = false
      throw new ApiError('Tạm thời không tải được dữ liệu.', 503)
    }
    const { q = '', page = 1, per_page = 10 } = params
    const keyword = searchable(q.trim())
    const results = [...departments.values()]
      .reverse()
      .filter(
        ({ code, name }) =>
          searchable(code).includes(keyword) || searchable(name).includes(keyword),
      )
    const offset = (page - 1) * per_page
    return envelope({
      items: results.slice(offset, offset + per_page).map(({ id, code, name, manager_name }) => ({
        id,
        code,
        name,
        manager_name,
        employee_count: employees.filter(
          (employee) => employee.departmentId === id && employee.active,
        ).length,
      })),
      pagination: {
        page,
        per_page,
        total: results.length,
        total_pages: Math.max(1, Math.ceil(results.length / per_page)),
      },
    })
  }

  function find(id) {
    const department = departments.get(id)
    if (!department) throw new ApiError('Không tìm thấy phòng ban.', 404)
    return department
  }

  async function save(body, previous) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    const { errors, department } = validateDepartment(body)
    if (
      [...departments.values()].some(
        ({ id, code }) => id !== previous?.id && code === department.code,
      )
    )
      errors.code = 'Mã phòng ban đã tồn tại.'
    const manager = activeManagers.find(({ id }) => id === department.manager_id)
    if (department.manager_id !== null && !manager) errors.manager_id = 'Trưởng phòng không hợp lệ.'
    if (Object.keys(errors).length) throw new ApiError('Dữ liệu không hợp lệ.', 422, errors)
    const saved = {
      ...department,
      id: previous?.id ?? nextId++,
      manager_name: manager?.name ?? null,
    }
    departments.set(saved.id, saved)
    return envelope({ ...saved }, previous ? 200 : 201)
  }

  return {
    get,
    post(route, body) {
      if (route !== 'departments') throw new ApiError('Không tìm thấy tài nguyên.', 404)
      return save(body)
    },
    put(route, body, { params }) {
      if (route !== 'department') throw new ApiError('Không tìm thấy tài nguyên.', 404)
      return save(body, find(params.id))
    },
    async delete(route, { params }) {
      await new Promise((resolve) => setTimeout(resolve, 300))
      if (route !== 'department') throw new ApiError('Không tìm thấy tài nguyên.', 404)
      const department = find(params.id)
      if (employees.some((employee) => employee.departmentId === department.id))
        throw new ApiError('Phòng ban còn nhân viên, không thể xóa.', 409)
      departments.delete(department.id)
      if (loseDeleteResponse) {
        loseDeleteResponse = false
        throw new ApiError('Không thể kết nối máy chủ.', 0)
      }
      return envelope({ id: department.id })
    },
  }
}

if (import.meta.env.DEV) {
  const routeName = 'hr-departments'
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path: '/hr/departments', name: routeName, component: DepartmentsView },
      {
        path: '/hr/departments/new',
        name: 'hr-departments-create',
        component: DepartmentCreateView,
      },
      {
        path: '/hr/departments/:id(\\d+)/edit',
        name: 'hr-departments-edit',
        component: DepartmentCreateView,
        props: (route) => ({ departmentId: route.params.id }),
      },
      { path: '/:pathMatch(.*)*', redirect: { name: routeName } },
    ],
  })
  const scenario = new URLSearchParams(location.search).get('scenario')
  const session = { role: 'hr', name: 'Nhân sự mẫu', companyName: 'Công ty mẫu' }
  const menu = [
    { id: 'departments', label: 'Phòng ban', icon: 'building', to: { name: routeName } },
  ]
  const app = createApp({
    render: () =>
      h(
        AppLayout,
        { title: 'Xem trước phòng ban', active: 'departments', session, menu },
        {
          default: () =>
            h(RouterView, null, {
              default: ({ Component, route }) => h(Component, { key: route.path }),
            }),
        },
      ),
  })
  app.provide(departmentRequestKey, fixtureRequest(scenario)).use(router)
  await router.isReady()
  const root = document.getElementById('app')
  root.addEventListener('click', (event) => {
    if (!event.target.closest('a[href="#main-content"]')) return
    event.preventDefault()
    document.getElementById('main-content')?.focus()
  })
  app.mount(root)
}
