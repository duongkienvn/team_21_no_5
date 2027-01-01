// Execute on the real Vite app configured to a dedicated test DB backend.
async function homeBrowserTest() {
  const app = document.getElementById('app').__vue_app__
  const auth = app.config.globalProperties.$pinia._s.get('auth')
  const router = app.config.globalProperties.$router
  const results = []
  const check = (ok,label) => { if (!ok) throw new Error(label); results.push(label) }
  const settle = () => new Promise(r=>requestAnimationFrame(r))
  const wait = async condition => { for(let i=0;i<100;i++){if(condition())return;await new Promise(r=>setTimeout(r,50))} throw new Error('Home UI did not settle') }
  const expected = { admin:['home','accounts'], hr:['home','company','departments','employees','attendance','leave','profile'], employee:['home','attendance','leave','leave-create','profile'] }
  for (const [username,company,role,id] of [['admin','','admin',1],['hr@technova.test','','hr',1],['hr@codewave.test','','hr',2],['employee01@example.test','technova','employee',1],['employee01@example.test','codewave','employee',21]]) {
    if(auth.authenticated) await auth.logout()
    await router.replace('/login'); await settle()
    for(const [key,value] of Object.entries({username,company_code:company,password:'Demo@123'})) {
      const field=document.getElementById(`login-${key}`);field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    document.querySelector('form').requestSubmit()
    await wait(()=>router.currentRoute.value.name===`${role}-home`); await settle()
    check(auth.role===role && auth.identity.id===id, `${role} ${company||username}: real account`)
    check(document.querySelector(`[data-home-role="${role}"]`), `${role}: role Home rendered`)
    const displayName=auth.identity.name||auth.identity.login_id
    check(document.querySelector('.account-trigger').textContent.includes(displayName), `${role}: header uses actual display name`)
    if(company) check(auth.company.code===company && document.querySelector('.tenant strong').textContent===auth.company.name, `${company}: employee tenant is correct`)
    const sidebar=document.querySelector('.app-shell > .sidebar')
    check(JSON.stringify([...sidebar.querySelectorAll('[data-nav-id]')].map(n=>n.dataset.navId))===JSON.stringify(expected[role]), `${role}: exact role navigation`)
    const links = [...sidebar.querySelectorAll('a:not([aria-current="page"])')].map(link => link.pathname)
    check(JSON.stringify(links)===JSON.stringify({admin:['/admin/accounts'],hr:['/hr/company','/hr/departments','/hr/employees','/hr/attendance','/hr/leave','/hr/profile'],employee:['/employee/attendance','/employee/leave','/employee/leave/new','/employee/profile']}[role]), `${role}: only implemented features have links`)
    check(sidebar.querySelector('[aria-current="page"]').textContent.trim()==='Trang chủ', `${role}: Home is active`)
    const trigger=document.querySelector('[data-account-trigger]');trigger.click();await settle()
    check(document.querySelectorAll('[data-profile-link]').length===(role==='admin'?0:1), `${role}: profile visibility`)
    check(document.querySelector('.account-dropdown p').textContent.includes(auth.identity.logged_in_at.slice(0,16)), `${role}: session login time`)
    if(role==='employee') check(document.querySelector('.account-dropdown p').textContent.includes(`${auth.identity.code} · ${auth.company.name}`), `${role}: employee/company dropdown metadata`)
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await settle()
    check(document.activeElement===trigger && trigger.getAttribute('aria-expanded')==='false', `${role}: menu keyboard restoration`)
    await router.replace('/login');await settle()
    check(router.currentRoute.value.name===`${role}-home`, `${role}: authenticated login redirects Home`)
    const wrong=role==='admin'?'hr':'admin';await router.replace(`/${wrong}/home`);await settle()
    check(router.currentRoute.value.name==='login' && router.currentRoute.value.query.reason==='forbidden' && auth.authenticated, `${role}: wrong role blocked without losing session`)
    await router.replace(`/${role}/home`);await settle()
    document.querySelector('[data-account-trigger]').click();await settle();document.querySelector('[data-logout]').click()
    await wait(()=>router.currentRoute.value.name==='login' && !auth.authenticated);await settle()
    check(auth.csrfToken===null, `${role}: real logout clears auth metadata`)
    check(!JSON.stringify(auth.$state).includes('Demo@123'), `${role}: no password in store`)
  }
  return results
}

// Run after a real login, with DevTools network emulation set to Offline.
async function homeOfflineBrowserTest() {
  const app = document.getElementById('app').__vue_app__
  const auth = app.config.globalProperties.$pinia._s.get('auth')
  const router = app.config.globalProperties.$router
  const role = auth.role
  if (!auth.authenticated) throw new Error('Log in before testing network failure')
  try { await auth.initialize({ force: true }) } catch { /* Expected offline request. */ }
  await router.replace('/')
  if (!auth.authenticated || auth.role !== role || router.currentRoute.value.name !== 'auth-unavailable' || !document.body.innerText.includes('Thử lại')) {
    throw new Error('Offline restore must preserve identity and render a retry screen')
  }
  return 'Offline restore preserves identity and renders retry without fetching a new view'
}
