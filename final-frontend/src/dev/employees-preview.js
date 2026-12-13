import { createApp, h, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import AppLayout from '../layouts/AppLayout.vue'
import EmployeesView from '../views/EmployeesView.vue'
import { employeePageSize, employeeRequestKey } from '../composables/employees.js'
import '../assets/main.css'

function fixtureRequest(scenario) {
  const profiles = [
    ['Nguyễn Minh An', 'Phòng Phát triển', 'Developer', 'Middle', ['PHP', 'Vue', 'SQL']],
    ['Trần Thu Hà', 'Phòng Kiểm thử', 'Tester / QA', 'Junior', []],
    ['Lê Quang Minh', 'Phòng Hạ tầng', 'DevOps', 'Senior', ['AWS', 'Python']],
    ['Phạm Ngọc Linh', 'Hành chính – Nhân sự', 'HR', 'Middle', ['Tiếng Anh']],
    ['Hoàng Anh Tuấn', 'Phòng Phân tích nghiệp vụ', 'BA', 'Fresher', ['SQL', 'Tiếng Nhật']],
  ]
  const contracts = ['Chính thức', 'Thử việc', 'Part-time']
  const count = scenario === 'empty' ? 0 : 23
  const items = Array.from({ length: count }, (_, index) => {
    const id = count - index
    const [name, department_name, job_title, level, skills] = profiles[index % profiles.length]
    return {
      id,
      code: `NV${String(id).padStart(4, '0')}`,
      name,
      department_name,
      job_title,
      level,
      skills,
      contract_type: contracts[index % contracts.length],
      join_date: `2025-0${(index % 9) + 1}-15`,
      status: index % 7 === 5 ? 0 : 1,
    }
  })
  let fail = scenario === 'error'

  return async (_route, { params: { page }, signal }) => {
    await new Promise((resolve) => setTimeout(resolve, 250))
    signal.throwIfAborted()
    if (fail) {
      fail = false
      throw new Error('Preview request failed')
    }
    const offset = (page - 1) * employeePageSize
    return {
      success: true,
      code: 200,
      message: '',
      data: {
        items: items.slice(offset, offset + employeePageSize),
        pagination: {
          page,
          per_page: employeePageSize,
          total: count,
          total_pages: Math.ceil(count / employeePageSize),
        },
      },
      errors: {},
    }
  }
}

if (import.meta.env.DEV) {
  const routeName = 'hr-employees'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/hr/employees', name: routeName, component: EmployeesView }],
  })
  const session = ref({ role: 'hr', name: 'Nhân sự mẫu', companyName: 'Công ty mẫu' })
  const menu = [{ id: 'employees', label: 'Nhân viên', icon: 'users', to: { name: routeName } }]
  const scenario = new URLSearchParams(location.search).get('scenario')
  await router.push({ name: routeName })
  createApp({
    render: () =>
      h(
        AppLayout,
        {
          title: 'Nhân viên',
          active: 'employees',
          session: session.value,
          menu,
          onLogout: () => {
            session.value = null
          },
        },
        { default: () => h(RouterView) },
      ),
  })
    .provide(employeeRequestKey, fixtureRequest(scenario))
    .use(router)
    .mount('#app')
}
