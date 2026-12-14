// Manual real-browser helpers for the private No2 action fixture; never imported by the application.
async function companyActionBrowser() {
  const app=document.getElementById('app').__vue_app__,router=app.config.globalProperties.$router
  const {useAuthStore}=await import('/src/stores/auth.js'),auth=useAuthStore(app.config.globalProperties.$pinia)
  const wait=async(test)=>{const end=Date.now()+15000;while(Date.now()<end){if(test())return;await new Promise(r=>setTimeout(r,40))}throw Error('Account action UI did not settle')}
  const tick=()=>new Promise(r=>requestAnimationFrame(r))
  const fill=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))}
  const ready=async()=>{await tick();await wait(()=>document.querySelector('.accounts-summary')?.textContent.includes('Số tài khoản tìm thấy:'));await tick()}
  const login=async(username='actions-admin',company='',expectedRole='admin')=>{
    await router.replace('/login');await wait(()=>document.getElementById('login-username')&&!document.querySelector('fieldset').disabled)
    fill('login-company_code',company);fill('login-username',username);fill('login-password','ActionFixture@123');await tick();document.querySelector('.login-form').requestSubmit()
    await tick();await wait(()=>!auth.loading&&!auth.initializing&&(expectedRole?router.currentRoute.value.name===expectedRole+'-home':document.querySelector('.login-error')));await tick()
    if(expectedRole&&auth.role!==expectedRole)throw Error('Unexpected authenticated role')
    return expectedRole?auth.role:document.querySelector('.login-error').textContent.trim()
  }
  const search=async(q='',status='',pending=false)=>{
    await router.replace('/admin/accounts');await ready();fill('accounts-keyword',q);fill('accounts-status',status)
    if(document.querySelector('#accounts-reset').checked!==pending)document.querySelector('#accounts-reset').click()
    await tick();document.querySelector('.accounts-filters').requestSubmit();await ready()
  }
  const button=(action,email)=>document.querySelector(`button[aria-label="${action} tài khoản ${email}"]`)
  const open=async(action,email)=>{const b=button(action,email);if(!b)throw Error('Missing account action');b.focus();b.click();await wait(()=>document.querySelector('dialog.modal[open]'));await tick();return b}
  const confirm=async()=>{
    const b=document.querySelector('[data-account-confirm]');b.click();b.click()
    await wait(()=>!document.querySelector('dialog.modal[open]')||document.querySelector('dialog.modal[open] .alert--danger'))
    if(!document.querySelector('dialog.modal[open]'))await ready();await tick()
  }
  return{auth,router,wait,tick,fill,ready,login,search,button,open,confirm}
}
