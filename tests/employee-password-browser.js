// Paste in DevTools, then call with tokens from the private CLI fixture. Never commit live links.
// Uses the real Vue components, PHP API and isolated MySQL; no request interception.
async function employeePasswordBrowserTest(tokens, mode = 'invite') {
  const app = document.getElementById('app').__vue_app__
  const router = app.config.globalProperties.$router
  const { useAuthStore } = await import('/src/stores/auth.js')
  const auth = useAuthStore(app.config.globalProperties.$pinia)
  const results = []
  const check = (condition, label) => { if (!condition) throw new Error(label); results.push(label) }
  const wait = async (condition) => { for (let n = 0; n < 150; n++) { if (condition()) return; await new Promise((r) => setTimeout(r, 50)) } throw new Error('Password UI did not settle') }
  const tick = () => new Promise((r) => requestAnimationFrame(r))
  const fill = (id, value) => { const field = document.getElementById(id); field.value = value; field.dispatchEvent(new Event('input', { bubbles: true })) }
  const open = async (token) => { await router.replace({ name: 'employee-password', query: token ? { token } : {} }); await wait(() => document.querySelector('.password-form') || document.querySelector('.password-status .alert')); await tick() }
  await auth.initialize({ force: true })
  if (auth.authenticated) await auth.logout()
  if (mode === 'reset') {
    await auth.login({ company_code: '', username: 'admin', password: 'Demo@123' })
    check(auth.role === 'admin', 'existing Admin session established through real API')
  }
  const identityBefore = JSON.stringify(auth.identity)
  const password = mode === 'invite' ? 'BrowserInvite@123' : 'BrowserReset@123'
  await open(tokens[mode])
  check(document.querySelector('.password-identity').textContent.includes('Công ty Alpha'), 'correct company identity')
  check(document.querySelector('.password-identity').textContent.includes(mode === 'invite' ? 'PW101' : 'PW102'), 'correct employee identity')
  check(document.querySelectorAll('.password-identity input').length === 0, 'account identity is read-only')
  check(document.querySelector('#setup-password').autocomplete === 'new-password', 'new-password autocomplete')
  check(document.querySelector('meta[name=referrer]').content === 'no-referrer', 'no-referrer meta policy')
  check(!Object.keys(localStorage).some((k) => /password|token/i.test(k)) && !Object.keys(sessionStorage).some((k) => /password|token/i.test(k)), 'no credential/token browser-storage keys')
  document.querySelector('.password-form').requestSubmit(); await tick()
  check(document.activeElement.id === 'setup-password', 'required validation focuses password')
  check(document.querySelector('#setup-password').getAttribute('aria-invalid') === 'true', 'required error is accessible')
  check(document.querySelector('#setup-password').getAttribute('aria-describedby').includes('setup-password-error'), 'field error is associated')
  fill('setup-password', password); fill('setup-password_confirmation', 'Mismatch123')
  document.querySelector('.password-form').requestSubmit(); await tick()
  check(document.querySelector('#setup-password_confirmation-error').textContent.includes('không khớp'), 'confirmation mismatch validation')
  fill('setup-password_confirmation', password)
  document.querySelector('[aria-controls=setup-password]').click(); await tick()
  check(document.querySelector('#setup-password').type === 'text', 'password visibility toggle')
  document.querySelector('[aria-controls=setup-password]').click(); await tick()
  check(document.querySelector('#setup-password').type === 'password', 'password masked again')
  document.querySelector('.password-form').requestSubmit(); await tick()
  check(document.querySelector('.login-fields')?.disabled, 'pending save disables duplicate submission')
  await wait(() => document.querySelector('.alert--success'))
  check(document.querySelector('.alert--success').textContent.includes('Đặt mật khẩu thành công. Đăng nhập với Mã công ty pw-alpha và email'), 'specified completion message')
  check(!document.querySelector('#setup-password'), 'password controls removed after success')
  check(JSON.stringify(auth.identity) === identityBefore, 'saving never replaces or creates authenticated identity')
  const session = await (await fetch('http://127.0.0.1:8019/index.php?route=session', { credentials: 'include' })).json()
  check(session.data.authenticated === (mode === 'reset'), 'server session unchanged by password save')
  if (mode === 'reset') {
    document.querySelector('.login-footer a').click()
    await wait(() => router.currentRoute.value.name === 'admin-home')
    check(auth.role === 'admin', 'Login link respects current-role Home redirect')
    await auth.logout()
  }
  await router.replace({ name: 'employee-password', query: {} }); await tick()
  await open(tokens[mode])
  check(document.querySelector('.alert--warning').textContent.includes('Liên kết không hợp lệ'), 'consumed link is invalid on reopening')
  check(!document.querySelector('.password-identity'), 'invalid link hides old identity')
  await router.replace('/login'); await wait(() => document.getElementById('login-username'))
  fill('login-company_code', 'pw-alpha')
  fill('login-username', mode === 'invite' ? 'shared@password.example.test' : 'reset@password.example.test')
  if (mode === 'reset') {
    fill('login-password', 'FixtureOld@123'); document.querySelector('.login-form').requestSubmit()
    await wait(() => !!document.querySelector('.login-error'))
    check(!auth.authenticated, 'old reset password rejected by real login')
  }
  fill('login-password', password); document.querySelector('.login-form').requestSubmit()
  await wait(() => router.currentRoute.value.name === 'employee-home')
  check(auth.role === 'employee' && auth.identity.id === (mode === 'invite' ? 101 : 102), 'new password authenticates correct company/employee through Login UI')
  await open(tokens.beta)
  check(document.querySelector('.password-identity').textContent.includes('Công ty Beta'), 'same email in second tenant resolves to Beta only')
  check(!document.querySelector('.password-identity').textContent.includes('PW101'), 'no stale Alpha identity')
  check(document.documentElement.scrollWidth <= innerWidth, 'no horizontal page overflow')
  return { mode, passed: results.length, checks: results }
}
