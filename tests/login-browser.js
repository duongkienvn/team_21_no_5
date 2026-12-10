// Run against a Vite dev page configured to a dedicated test DB backend.
// All authentication below calls the real PHP endpoint; there is no response interception.
async function loginBrowserTest() {
  const app = document.getElementById('app').__vue_app__
  const router = app.config.globalProperties.$router
  const { useAuthStore } = await import('/src/stores/auth.js')
  const auth = useAuthStore(app.config.globalProperties.$pinia)
  const results = []
  const check = (ok, name) => { if (!ok) throw new Error(name); results.push(name) }
  const settle = () => new Promise((r) => requestAnimationFrame(r))
  const waitFor = async (condition) => { for (let i = 0; i < 100; i++) { if (condition()) return; await new Promise((r) => setTimeout(r, 50)) } throw new Error('Login UI did not settle') }
  const fill = (id, value) => { const input = document.getElementById(`login-${id}`); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })) }
  if (auth.authenticated) await auth.logout()
  await router.replace('/login'); await settle()
  document.querySelector('.login-form').requestSubmit(); await settle()
  check(document.activeElement.id === 'login-username', 'required validation focuses first invalid field')
  check(document.querySelector('#login-username-error') && document.querySelector('#login-password-error'), 'required errors are linked to fields')
  fill('username', 'abc'); fill('password', '12345'); document.querySelector('.login-form').requestSubmit(); await settle()
  check(document.getElementById('login-password').value === '', 'invalid submission clears password')
  fill('username', 'admin'); fill('password', 'Wrong@123')
  document.querySelector('.password-toggle').click(); await settle()
  check(document.getElementById('login-password').type === 'text', 'password visibility can be enabled')
  document.querySelector('.password-toggle').click(); await settle()
  check(document.getElementById('login-password').type === 'password', 'password visibility returns to masked')
  document.querySelector('.login-form').requestSubmit()
  await Promise.resolve()
  check(auth.loading && document.querySelector('.login-fields').disabled, 'pending login disables form')
  await waitFor(() => !auth.loading); await settle()
  check(!!document.querySelector('.login-error'), 'real invalid credentials show API error')
  check(document.getElementById('login-password').value === '' && document.getElementById('login-username').value === 'admin', 'failed login keeps username and clears password')
  check(document.activeElement.classList.contains('login-error'), 'API error receives keyboard focus')
  for (const [username, company_code, role, id] of [
    ['admin', '', 'admin', 1], ['hr@technova.test', '', 'hr', 1], ['hr@codewave.test', '', 'hr', 2],
    ['employee01@example.test', 'technova', 'employee', 1], ['employee01@example.test', 'codewave', 'employee', 21],
  ]) {
    if (auth.authenticated) await auth.logout()
    await router.replace('/login'); await settle()
    fill('company_code', company_code); fill('username', username); fill('password', 'Demo@123')
    document.querySelector('.login-form').requestSubmit()
    await waitFor(() => router.currentRoute.value.name === `${role}-home`); await settle()
    check(auth.identity.role === role && auth.identity.id === id, `real login ${role} ${company_code || username}`)
    check(router.currentRoute.value.meta.roles.length === 1 && router.currentRoute.value.meta.roles[0] === role, `role destination ${role} ${company_code || username}`)
    check(!JSON.stringify(auth.$state).includes('Demo@123'), 'credentials never enter auth state')
  }
  check(localStorage.length === 0 && sessionStorage.length === 0, 'no auth credentials persisted in browser storage')
  await router.replace('/admin/home'); await waitFor(() => router.currentRoute.value.name === 'login')
  check(router.currentRoute.value.name === 'login', 'role Home cannot display another role')
  return results
}
