// Run on the real Vite app with PHP/MySQL using login-fixture.php's private DB.
// Reserve CRTBR* codes; the caller cleans department-create-fixture.php in finally.
async function departmentCreateBrowserTest() {
  const app = document.getElementById('app').__vue_app__
  const auth = app.config.globalProperties.$pinia._s.get('auth')
  const router = app.config.globalProperties.$router
  const results = []
  const check = (condition, label) => {
    if (!condition) throw new Error(label)
    results.push(label)
  }
  const tick = () => new Promise(requestAnimationFrame)
  const wait = async (condition) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error('Create browser state did not settle: ' + location.pathname)
  }
  const fill = (id, value) => {
    const field = document.getElementById(id)
    field.value = value
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  }
  const list = () => document.querySelector('.departments .pagination')
  const rows = () => [...document.querySelectorAll('.departments tbody tr')]
  const open = async () => {
    document.querySelector('a[href="/hr/departments/new"]').click()
    await wait(() => document.getElementById('department-manager') && !document.getElementById('department-manager').disabled)
    await tick()
  }
  const cancel = async () => {
    [...document.querySelectorAll('.department-create button')].find((button) => button.textContent.trim() === 'Hủy').click()
    await wait(list)
  }
  const login = async (username, company = '') => {
    if (auth.authenticated) await auth.logout()
    await router.replace('/login')
    await tick()
    for (const [field, value] of Object.entries({ username, company_code: company, password: 'Demo@123' })) fill('login-' + field, value)
    document.querySelector('form').requestSubmit()
    await wait(() => auth.authenticated && location.pathname.endsWith('/home'))
  }

  for (const [username, company, role] of [['admin', '', 'admin'], ['employee01@example.test', 'technova', 'employee']]) {
    await login(username, company)
    await router.push('/hr/departments/new')
    check(router.currentRoute.value.name === 'login' && router.currentRoute.value.query.reason === 'forbidden', role + ': create URL blocked')
    check(!document.getElementById('department-code'), role + ': no create form')
  }
  await auth.logout()
  await router.push('/hr/departments/new')
  check(router.currentRoute.value.name === 'login', 'anonymous: create URL blocked')

  for (const [email, tenant, managerId] of [['hr@technova.test', 'TechNova', 1], ['hr@codewave.test', 'CodeWave', 21]]) {
    await login(email)
    await router.push('/hr/departments')
    await wait(list)
    const initialTotal = Number(list().textContent.match(/^\s*(\d+)/)[1])
    await open()
    check(router.currentRoute.value.name === 'hr-departments-create', tenant + ': real create route')
    check(router.currentRoute.value.meta.navId === 'departments', tenant + ': department navigation remains active')
    const manager = document.getElementById('department-manager')
    check(manager.options.length === 20, tenant + ': only nineteen active managers plus nullable option')
    check(manager.value === '', tenant + ': manager is optional')
    check([...manager.options].slice(1).every((option) => Number(option.value) >= managerId && Number(option.value) < managerId + 20), tenant + ': manager options are tenant scoped')
    check(manager.options[1].textContent.includes('NV0001 – Nhân viên mẫu 01'), tenant + ': manager labels show code and name')
    document.querySelector('.department-create form').requestSubmit()
    await wait(() => document.getElementById('department-code').getAttribute('aria-invalid') === 'true')
    check(document.activeElement.id === 'department-code', tenant + ': first validation error receives focus')
    check(document.body.textContent.includes('Hãy nhập mã phòng ban.'), tenant + ': required error follows No7')
    fill('department-code', 'lower')
    fill('department-name', tenant + ' browser form')
    document.querySelector('.department-create form').requestSubmit()
    await wait(() => document.body.textContent.includes('Mã chỉ gồm chữ in hoa và số.'))
    check(document.getElementById('department-name').value === tenant + ' browser form', tenant + ': validation preserves input')
    await cancel()
    check(list().textContent.includes(initialTotal + ' phòng ban'), tenant + ': cancel writes nothing')

    await open()
    fill('department-code', 'CRTBR001')
    fill('department-name', tenant + ' không trưởng phòng')
    fill('department-description', '  Mô tả thử nghiệm  ')
    document.querySelector('.department-create form').requestSubmit()
    await wait(() => list() && rows()[0].cells[1].textContent.trim() === 'CRTBR001')
    check(document.querySelector('.alert--success').textContent.includes('Đã lưu phòng ban ' + tenant + ' không trưởng phòng.'), tenant + ': confirmed create announces exact success text')
    check(rows()[0].cells[3].textContent.trim() === '—' && rows()[0].cells[4].textContent.trim() === '0', tenant + ': new department has no manager and zero employees')
    check(list().textContent.includes((initialTotal + 1) + ' phòng ban'), tenant + ': list reloads from PHP')

    await open()
    fill('department-code', 'CRTBR001')
    fill('department-name', tenant + ' duplicate input')
    document.querySelector('.department-create form').requestSubmit()
    await wait(() => document.body.textContent.includes('Mã phòng ban đã tồn tại.'))
    check(document.activeElement.id === 'department-code', tenant + ': server field error receives focus')
    check(document.getElementById('department-name').value === tenant + ' duplicate input', tenant + ': duplicate keeps the form')
    fill('department-code', 'CRTBR002')
    await tick()
    check(document.getElementById('department-code').getAttribute('aria-invalid') !== 'true', tenant + ': correcting a field clears its old error')
    fill('department-name', tenant + ' có trưởng phòng')
    fill('department-manager', String(managerId))
    document.querySelector('.department-create form').requestSubmit()
    await wait(() => list() && rows()[0].cells[1].textContent.trim() === 'CRTBR002')
    check(rows()[0].cells[3].textContent.trim() === 'Nhân viên mẫu 01', tenant + ': manager from another department is permitted')
    check(rows()[0].cells[4].textContent.trim() === '0', tenant + ': a manager is not counted as a department employee')
    check(list().textContent.includes((initialTotal + 2) + ' phòng ban'), tenant + ': only two records created')
    check(history.state.createdDepartmentName === null, tenant + ': success history state consumed')
    check(!document.body.textContent.includes((tenant === 'TechNova' ? 'CodeWave' : 'TechNova') + ' không trưởng phòng'), tenant + ': other tenant departments remain hidden')
    check(document.documentElement.scrollWidth <= innerWidth, tenant + ': no horizontal page overflow')
  }
  return results
}
