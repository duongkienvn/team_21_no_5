import { createApp, h, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import AppLayout from '../layouts/AppLayout.vue'
import { workspaceFeatures } from '../navigation/workspace.js'
import DepartmentsView from '../views/DepartmentsView.vue'
import '../assets/main.css'

const departments = [
  ['RND', 'Nghiên cứu và Phát triển', null, 0],
  ['CS', 'Chăm sóc khách hàng', 'Lê Ngọc Mai', 18],
  ['QA', 'Đảm bảo chất lượng', 'Đỗ Minh Anh', 8],
  ['OPS', 'Vận hành', 'Nguyễn Hữu Phúc', 24],
  ['PROC', 'Mua hàng', 'Trần Thị Lan', 7],
  ['DATA', 'Phân tích dữ liệu', 'Phạm Đức Huy', 12],
  ['LEGAL', 'Pháp chế', 'Vũ Thu Hà', 5],
  ['TRAIN', 'Đào tạo và Phát triển', null, 4],
  ['IT', 'Công nghệ thông tin', 'Hoàng Quang Nam', 26],
  ['MKT', 'Tiếp thị', 'Bùi Khánh Linh', 15],
  ['SALES', 'Kinh doanh', 'Nguyễn Thanh Tùng', 31],
  ['FIN', 'Tài chính và Kế toán', 'Trần Ngọc Hân', 11],
  ['HR', 'Nhân sự', 'Ngô Phương Thảo', 9],
  ['DESIGN', 'Thiết kế sản phẩm', 'Phan Gia Bảo', 10],
  ['PM', 'Quản lý dự án', 'Lý Kim Ngân', 6],
  ['COMMS', 'Truyền thông nội bộ', null, 3],
  ['LOG', 'Kho vận', 'Đặng Quốc Việt', 14],
  ['ADMIN', 'Hành chính', 'Mai Hoài An', 8],
  ['SEC', 'An toàn thông tin', 'Hồ Tuấn Kiệt', 5],
  ['BI', 'Báo cáo quản trị', 'Lâm Thanh Tâm', 4],
  ['UX', 'Nghiên cứu người dùng', null, 2],
  ['INFRA', 'Hạ tầng kỹ thuật', 'Võ Minh Sơn', 7],
  ['AUDIT', 'Kiểm toán nội bộ', 'Đinh Mỹ Duyên', 4],
].map(([code, name, manager_name, employee_count], index, items) => ({
  id: items.length - index,
  code,
  name,
  manager_name,
  employee_count,
}))

if (import.meta.env.DEV) {
  const state = new URLSearchParams(window.location.search).get('state')
  const items = state === 'empty' ? [] : departments
  let failNext = state === 'error'
  async function get(route, { params: { page, per_page }, signal }) {
    signal.throwIfAborted()
    if (route !== 'departments' || failNext) {
      failNext = false
      throw new Error('Preview request failed')
    }
    const offset = (page - 1) * per_page
    return {
      success: true,
      code: 200,
      message: 'Đã tải danh sách phòng ban.',
      data: {
        items: items.slice(offset, offset + per_page),
        pagination: {
          page,
          per_page,
          total: items.length,
          total_pages: Math.ceil(items.length / per_page),
        },
      },
      errors: {},
    }
  }

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/hr/departments', name: 'hr-departments', component: DepartmentsView }],
  })
  const session = { role: 'hr', name: 'Nguyễn Minh Anh', companyName: 'TechNova · Dữ liệu mẫu' }
  const menu = workspaceFeatures('hr').map((item) =>
    item.id === 'departments'
      ? { ...item, to: { name: 'hr-departments' } }
      : { ...item, unavailable: true },
  )
  const open = ref(true)
  const app = createApp({
    render: () =>
      open.value
        ? h(
            AppLayout,
            {
              session,
              menu,
              active: 'departments',
              title: 'Phòng ban',
              onLogout: () => (open.value = false),
            },
            { default: () => h(RouterView) },
          )
        : h('main', { class: 'content' }, [
            h('h1', 'Đã đóng bản xem trước'),
            h('a', { href: window.location.href }, 'Mở lại bản xem trước'),
          ]),
  })
  app.use(router).provide('departments:get', get)
  router.replace({ name: 'hr-departments' }).then(() => app.mount('#app'))
}
