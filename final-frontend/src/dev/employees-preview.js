import { createApp, h, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import AppLayout from '../layouts/AppLayout.vue'
import EmployeesView from '../views/EmployeesView.vue'
import { employeePageSizes, employeeRequestKey } from '../composables/employees.js'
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
  const count = scenario === 'empty' ? 0 : 26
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
      status: index % 7 === 5 ? 2 : 1,
    }
  })
  const options = {
    departments: profiles.map((profile, index) => ({ value: index + 1, label: profile[1] })),
    job_titles: profiles.map((profile, index) => ({ value: index + 1, label: profile[2] })),
    skills: [...new Set(profiles.flatMap((profile) => profile[4]))].map((label) => ({
      value: label,
      label,
    })),
    statuses: [
      { value: 1, label: 'Đang làm' },
      { value: 2, label: 'Đã nghỉ việc' },
    ],
  }
  let fail = scenario === 'error'

  return async (route, { method, params = {}, signal }) => {
    await new Promise((resolve) => setTimeout(resolve, 250))
    signal.throwIfAborted()
    if (route === 'employee-filter-options') return { data: options }
    if (route === 'employee' && method === 'DELETE') {
      const index = items.findIndex(({ id }) => id === params.id)
      if (index < 0) throw new Error('Preview employee not found')
      items.splice(index, 1)
      return { data: { id: params.id, deleted: true } }
    }
    if (fail) {
      fail = false
      throw new Error('Preview request failed')
    }
    const {
      q = '',
      department = '',
      job_title = '',
      skill = '',
      status = '1',
      page = 1,
      per_page = employeePageSizes[0],
    } = params
    const keyword = q.toLowerCase()
    const departments = options.departments.find(({ value }) => value === department)
    const jobTitle = options.job_titles.find(({ value }) => value === job_title)
    const selectedSkills = skill ? skill.split(',') : []
    const selectedStatuses = status ? status.split(',').map(Number) : []
    const matches = items.filter(
      (item) =>
        [
          item.code,
          item.name,
          `nv${item.id}@example.test`,
          `090123${String(item.id).padStart(4, '0')}`,
        ].some((value) => value.toLowerCase().includes(keyword)) &&
        (!departments || item.department_name === departments.label) &&
        (!jobTitle || item.job_title === jobTitle.label) &&
        (!selectedSkills.length || item.skills.some((label) => selectedSkills.includes(label))) &&
        (!selectedStatuses.length || selectedStatuses.includes(item.status)),
    )
    const offset = (page - 1) * per_page
    return {
      success: true,
      code: 200,
      message: '',
      data: {
        items: matches.slice(offset, offset + per_page),
        pagination: {
          page,
          per_page,
          total: matches.length,
          total_pages: Math.max(1, Math.ceil(matches.length / per_page)),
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
