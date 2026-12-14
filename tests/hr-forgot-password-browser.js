// Manual DevTools review against the isolated hr-forgot-password fixture (see docs/testing.md).
// Real Vue/PHP/MySQL only. Consumes five attempts in this browser session; use a fresh context to repeat.
async function hrForgotPasswordBrowserTest() {
  const app = document.getElementById('app').__vue_app__
  const router = app.config.globalProperties.$router
  const { useAuthStore } = await import('/src/stores/auth.js')
  const auth = useAuthStore(app.config.globalProperties.$pinia)
  const checks = []
  const check = (value, label) => { if (!value) throw new Error(label); checks.push(label) }
  const wait = async (test) => {
    const deadline = Date.now() + 12000
    while (Date.now() < deadline) { if (test()) return; await new Promise(r => setTimeout(r, 40)) }
    throw new Error('Forgot-password UI did not settle')
  }
  const tick = () => new Promise(r => requestAnimationFrame(r))
  const fill = (id, value) => {
    const input = document.getElementById(id)
    input.value = value; input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const open = async () => {
    await router.replace('/login'); await wait(() => document.getElementById('login-username'))
    document.querySelector('a[href="/forgot-password"]').click()
    await wait(() => document.querySelector('#forgot-email') && !document.querySelector('fieldset').disabled)
    await tick()
  }
  const submit = async (email) => {
    fill('forgot-email', email); await tick()
    document.querySelector('.forgot-form').requestSubmit()
    await tick()
    await wait(() => document.querySelector('.forgot-form')?.getAttribute('aria-busy') !== 'true')
    await tick()
  }
  await auth.initialize({ force: true })
  check(!auth.authenticated, 'fresh anonymous session')
  await open()
  check(document.querySelector('h1').textContent === 'Quên mật khẩu', 'Login HR link opens public page')
  check(document.querySelector('#forgot-email').value === '' && !document.querySelector('[aria-invalid=true]'), 'initial field empty without errors')
  check(document.querySelector('#forgot-email').type === 'email' && document.querySelector('#forgot-email').autocomplete === 'email', 'email semantics')
  check(document.querySelector('meta[name=referrer]').content === 'no-referrer', 'referrer policy')
  await submit('')
  check(document.querySelector('#forgot-email-error').textContent === 'Hãy nhập email.', 'required message')
  check(document.activeElement.id === 'forgot-email' && document.querySelector('#forgot-email').getAttribute('aria-describedby').includes('forgot-email-error'), 'field error associated and focused')
  await submit('bad-email')
  check(document.querySelector('#forgot-email-error').textContent === 'Email không đúng định dạng.' && document.querySelector('#forgot-email').value === 'bad-email', 'invalid format preserves email')
  await submit('shared@hr.test')
  const success = document.querySelector('.alert--success').textContent.trim()
  check(success === 'Đã ghi nhận yêu cầu. Nếu email đã đăng ký, mật khẩu mới sẽ được gửi tới email sau khi quản trị viên xác nhận.', 'active HR exact generic success')
  check(!document.querySelector('#forgot-email') && document.activeElement.classList.contains('forgot-status'), 'success removes input and receives focus')
  check(!auth.authenticated, 'request does not log in')
  await open(); await submit('missing@hr.test')
  check(document.querySelector('.alert--success').textContent.trim() === success, 'nonexistent email identical UI')
  for (const email of ['inactive@hr.test', 'locked@hr.test', 'employee@hr.test']) {
    await open(); await submit(email)
    check(document.querySelector('.alert--success').textContent.trim() === success, 'generic success: ' + email)
  }
  await open(); await submit('admin@hr.test')
  check(document.querySelector('.alert--warning').textContent.includes('Vui lòng thử lại sau.'), 'sixth submission rate limited')
  check(/Thử lại sau khoảng \d+ giây/.test(document.querySelector('.alert--warning').textContent), 'retry metadata shown')
  check(document.querySelector('#forgot-email').value === 'admin@hr.test', 'limited input preserved')
  document.querySelector('.login-footer a').click()
  await wait(() => document.getElementById('login-username'))
  check(document.body.textContent.includes('Nhân viên quên mật khẩu? Liên hệ HR'), 'return Login retains employee guidance')
  fill('login-username', 'shared@hr.test'); fill('login-password', 'ForgotFixture@123'); await tick()
  document.querySelector('.login-form').requestSubmit()
  await wait(() => router.currentRoute.value.name === 'hr-home')
  check(auth.role === 'hr', 'existing HR password still logs in via real form')
  await router.replace('/forgot-password')
  await wait(() => document.querySelector('#forgot-email') && !document.querySelector('fieldset').disabled)
  check(auth.role === 'hr', 'public route preserves HR identity')
  document.querySelector('.login-footer a').click()
  await wait(() => router.currentRoute.value.name === 'hr-home')
  check(auth.role === 'hr', 'return Login preserves existing Home redirect')
  await auth.logout()
  for (const account of [
    { company_code: '', username: 'admin@hr.test', role: 'admin' },
    { company_code: 'forgot-1', username: 'employee@hr.test', role: 'employee' },
  ]) {
    await auth.login({ ...account, password: 'ForgotFixture@123' })
    await router.replace('/forgot-password')
    await wait(() => document.querySelector('#forgot-email') && !document.querySelector('fieldset').disabled)
    await submit('missing@hr.test')
    check(auth.role === account.role && document.querySelector('.alert--success'), account.role + ' login and public submission preserve identity')
    document.querySelector('.login-footer a').click()
    await wait(() => router.currentRoute.value.name === account.role + '-home')
    check(auth.role === account.role, account.role + ' return Login redirects Home')
    await auth.logout()
  }
  await router.replace('/forgot-password')
  await wait(() => document.querySelector('#forgot-email') && !document.querySelector('fieldset').disabled)
  check(document.documentElement.scrollWidth <= innerWidth, 'no horizontal overflow')
  return { passed: checks.length, checks }
}
