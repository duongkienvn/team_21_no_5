// Run this function in the real Vite app, with PHP pointing at a private DB created
// by login-fixture.php and populated by department-fixture.php (25/11 departments).
async function departmentsBrowserTest() {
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
    throw new Error('Department browser state did not settle: ' + location.pathname)
  }
  const loaded = () => document.querySelector('.departments .pagination')
  const rows = () => [...document.querySelectorAll('.departments tbody tr')]
  const firstPosition = () => rows()[0]?.cells[0]?.textContent.trim()
  const navigate = async (path) => {
    await router.push(path)
    await tick()
  }
  const logout = async () => {
    if (!auth.authenticated) return
    const trigger = document.querySelector('[data-account-trigger]')
    if (!trigger) {
      await auth.logout()
      return
    }
    trigger.click()
    await tick()
    document.querySelector('[data-logout]').click()
    await wait(() => !auth.authenticated && location.pathname === '/login')
  }
  const login = async (username, company = '') => {
    await logout()
    await navigate('/login')
    for (const [key, value] of Object.entries({ username, company_code: company, password: 'Demo@123' })) {
      const field = document.getElementById('login-' + key)
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    document.querySelector('form').requestSubmit()
    await wait(() => auth.authenticated && location.pathname.endsWith('/home'))
    await tick()
  }

  for (const [email, tenant, total] of [
    ['hr@technova.test', 'TechNova', 25],
    ['hr@codewave.test', 'CodeWave', 11],
  ]) {
    await login(email)
    check(document.querySelector('[data-home-role="hr"]'), tenant + ': HR Home')
    check(document.querySelector('.tenant strong').textContent === tenant, tenant + ': real tenant header')
    const homeLink = document.querySelector('main a[href="/hr/departments"]')
    check(homeLink, tenant + ': department Home link')
    homeLink.click()
    await wait(loaded)
    check(rows().length === 10 && firstPosition() === '1', tenant + ': first ten real rows')
    check(loaded().textContent.includes(total + ' phòng ban'), tenant + ': total and item label')
    check(rows()[0].cells[3].textContent.trim() === '—', tenant + ': nullable manager')
    check(rows()[0].cells[4].textContent.trim() === '0', tenant + ': zero active employees')
    check(document.querySelector('a[href^="/hr/departments/new?"]'), tenant + ': create fallback is linked')
    check([...document.querySelectorAll('a')].some((a) => a.textContent.includes('Thêm phòng ban')), tenant + ': create action available')

    document.querySelector('.departments [aria-label="Trang sau"]').click()
    await wait(() => loaded() && firstPosition() === '11')
    check(rows().length === Math.min(10, total - 10), tenant + ': page two and offset')
    if (total > 20) {
      document.querySelector('.departments [aria-label="Trang sau"]').click()
      await wait(() => loaded() && firstPosition() === '21')
      check(rows().length === 5, tenant + ': third page')
    }
    const size = document.querySelector('.departments select')
    size.value = '20'
    size.dispatchEvent(new Event('change', { bubbles: true }))
    await wait(() => loaded() && firstPosition() === '1' && document.querySelector('.departments select').value === '20')
    check(rows().length === Math.min(20, total), tenant + ': changing size resets page one')
    check(document.activeElement.classList.contains('table-scroll'), tenant + ': pagination keeps keyboard focus')

    await navigate('/hr/home')
    document.querySelector('.sidebar a[href="/hr/departments"]').click()
    await wait(loaded)
    check(document.querySelector('.sidebar a[href="/hr/departments"]').getAttribute('aria-current') === 'page', tenant + ': sidebar route and active item')

    await navigate('/hr/employees')
    await wait(() => document.querySelector('.employees tbody tr') && !document.querySelector('.employees [aria-busy="true"]'))
    check(document.querySelectorAll('.employees tbody tr').length === 10, tenant + ': employee first page')
    check(document.querySelector('.employees .pagination').textContent.includes('19 nhân viên'), tenant + ': employee total')
    check(document.documentElement.scrollWidth <= innerWidth, tenant + ': employees do not overflow')
    await navigate('/hr/attendance')
    await wait(() => document.getElementById('attendance-month'))
    const month = document.getElementById('attendance-month')
    month.value = '2026-11'
    month.dispatchEvent(new Event('input', { bubbles: true }))
    await wait(() => !document.querySelector('.attendance button[type="submit"]').disabled)
    document.querySelector('.attendance form').requestSubmit()
    await wait(() => document.querySelector('.attendance tbody tr td:nth-child(2)') && !document.querySelector('.attendance [aria-busy="true"]'))
    check(document.querySelector('.attendance tbody').textContent.includes('Nhân viên mẫu'), tenant + ': November attendance regression')
    check(document.documentElement.scrollWidth <= innerWidth, tenant + ': attendance does not overflow')
    await navigate('/hr/departments')
    await wait(loaded)
    check(document.documentElement.scrollWidth <= innerWidth, tenant + ': no page overflow')
    await logout()
    await tick()
    check(!document.querySelector('.departments'), tenant + ': logout removes department data')
  }

  for (const [username, company, role] of [
    ['admin', '', 'admin'],
    ['employee01@example.test', 'technova', 'employee'],
  ]) {
    await login(username, company)
    await navigate('/hr/departments')
    check(router.currentRoute.value.name === 'login' && router.currentRoute.value.query.reason === 'forbidden', role + ': department URL blocked')
    check(!document.querySelector('.departments'), role + ': no department data')
    await logout()
  }
  await navigate('/hr/departments')
  check(router.currentRoute.value.name === 'login', 'anonymous: department URL blocked')
  await login('hr@technova.test')
  await navigate('/hr/departments')
  await wait(loaded)
  // A real re-login can replace the account while the same view is mounted.
  await auth.login({ username: 'hr@codewave.test', company_code: '', password: 'Demo@123' })
  await wait(() => loaded()?.textContent.includes('11 phòng ban'))
  check(!document.body.textContent.includes('TechNova'), 'direct account switch clears the previous tenant')
  await auth.login({ username: 'hr@technova.test', company_code: '', password: 'Demo@123' })
  await wait(() => loaded()?.textContent.includes('25 phòng ban'))
  check(rows().length === 10, 'switching back reloads page one in the mounted view')
  return results
}
