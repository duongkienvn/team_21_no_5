import { createApp, h, ref } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import BaseAlert from '@/components/common/BaseAlert.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseCard from '@/components/common/BaseCard.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import AppLayout from '@/layouts/AppLayout.vue'
import { workspaceNavigation } from '@/navigation/workspace.js'
import DepartmentCreateView from '@/views/DepartmentCreateView.vue'
import '@/assets/main.css'

const session = { role: 'hr', name: 'HR demo', companyName: 'Công ty mẫu' }
const departments = ref([])
const managers = [
  { id: 1, code: 'NV001', name: 'Nguyễn Minh Anh' },
  { id: 4, code: 'NV004', name: 'Trần Quốc Bảo' },
  { id: 8, code: 'NV008', name: 'Lê Thảo Vy' },
]
const loadManagers = async () => ({ data: { items: managers } })

async function saveDepartment({ code, name }) {
  await new Promise((resolve) => setTimeout(resolve, 700))
  const department = { id: departments.value.length + 1, code, name }
  departments.value.push(department)
  return { data: department }
}

const createRoute = { name: 'hr-departments-create' }
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/:pathMatch(.*)*', redirect: createRoute },
    {
      path: '/hr/departments',
      name: 'hr-departments',
      meta: { title: 'Phòng ban' },
      component: {
        render: () => {
          const createdName = router.options.history.state.createdDepartmentName
          return [
            h(
              PageHeader,
              { title: 'Phòng ban', description: 'Danh sách phòng ban mô phỏng.' },
              {
                actions: () =>
                  h(BaseButton, { onClick: () => router.push(createRoute) }, () => 'Tạo phòng ban'),
              },
            ),
            h('div', { class: 'stack' }, [
              createdName &&
                h(
                  BaseAlert,
                  { variant: 'success', title: 'Tạo phòng ban thành công' },
                  () => `Đã tạo phòng ban “${createdName}” trong bản mô phỏng.`,
                ),
              h(BaseCard, null, () =>
                departments.value.length
                  ? h(
                      'ul',
                      { class: 'stack' },
                      departments.value.map(({ id, code, name }) =>
                        h('li', { key: id }, `${code} – ${name}`),
                      ),
                    )
                  : h('p', { class: 'muted' }, 'Chưa có phòng ban trong phiên xem thử.'),
              ),
            ]),
          ]
        },
      },
    },
    {
      path: '/hr/departments/new',
      name: 'hr-departments-create',
      meta: { title: 'Tạo phòng ban' },
      component: {
        render: () => h(DepartmentCreateView, { loadManagers, saveDepartment }),
      },
    },
  ],
})
const menu = workspaceNavigation('hr', router).filter(({ id }) => id !== 'home')

createApp({
  render: () =>
    h(
      AppLayout,
      {
        session,
        menu,
        active: 'departments',
        title: router.currentRoute.value.meta.title,
      },
      () => h(RouterView),
    ),
})
  .use(router)
  .mount('#app')
