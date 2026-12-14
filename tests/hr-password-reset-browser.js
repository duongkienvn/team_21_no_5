// Run as a DevTools function against the CLI-owned browser fixture, never a seeded/production DB.
async function prepareHrResetBrowser() {
  const bt = (window.bt = { checks: [] })
  bt.check = (ok, label) => { if (!ok) throw Error(label); bt.checks.push(label) }
  bt.wait = async (test) => { const end = Date.now() + 12000; while (Date.now() < end) { if (test()) return; await new Promise(r => setTimeout(r, 35)) } throw Error('Reset UI did not settle') }
  bt.tick = () => new Promise(r => requestAnimationFrame(r))
  bt.fill = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) }
  const app = document.getElementById('app').__vue_app__
  bt.router = app.config.globalProperties.$router
  const { useAuthStore } = await import('/src/stores/auth.js')
  bt.auth = useAuthStore(app.config.globalProperties.$pinia)
  bt.ready = async () => { await bt.tick(); await bt.wait(() => document.querySelector('.accounts-summary')?.textContent.includes('Số tài khoản tìm thấy:')); await bt.tick() }
  bt.login = async () => {
    await bt.router.replace('/login'); await bt.wait(() => document.getElementById('login-username') && !document.querySelector('fieldset').disabled)
    bt.fill('login-username', 'reset-admin'); bt.fill('login-password', 'ResetFixture@123'); await bt.tick(); document.querySelector('.login-form').requestSubmit()
    await bt.wait(() => bt.router.currentRoute.value.name === 'admin-home'); await bt.tick()
  }
  bt.accounts = async () => { await bt.router.replace('/admin/accounts'); await bt.ready() }
  bt.search = async (q = '', pending = true) => {
    bt.fill('accounts-keyword', q); const cb = document.getElementById('accounts-reset'); if (cb.checked !== pending) cb.click()
    await bt.tick(); document.querySelector('.accounts-filters').requestSubmit(); await bt.ready()
  }
  bt.button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text)
  bt.action = async (email, action = 'Reset mật khẩu') => {
    const el = document.querySelector(`[aria-label="${action} tài khoản ${email}"]`); bt.check(!!el, `Action available: ${action}`); el.focus(); el.click()
    await bt.wait(() => document.querySelector('dialog[open]')); await bt.tick(); return el
  }
  bt.confirm = () => document.querySelector('[data-account-confirm]').click()
  bt.close = async () => { await bt.wait(() => !document.querySelector('dialog[open]')); await bt.tick() }
  return { ready: true }
}
