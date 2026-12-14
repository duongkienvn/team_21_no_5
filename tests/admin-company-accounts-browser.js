// Manual DevTools harness. Use a fresh isolated accounts fixture and real Vue/PHP/MySQL (docs/testing.md).
async function adminCompanyAccountsBrowserTest() {
  const app=document.getElementById('app').__vue_app__
  const router=app.config.globalProperties.$router
  const {useAuthStore}=await import('/src/stores/auth.js')
  const auth=useAuthStore(app.config.globalProperties.$pinia)
  const checks=[]
  const check=(ok,label)=>{if(!ok)throw Error(label);checks.push(label)}
  const wait=async(test)=>{const end=Date.now()+12000;while(Date.now()<end){if(test())return;await new Promise(r=>setTimeout(r,40))}throw Error('Account UI did not settle')}
  const tick=()=>new Promise(r=>requestAnimationFrame(r))
  const fill=(id,value)=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))}
  const ready=async()=>{await tick();await wait(()=>document.querySelector('.accounts-summary')?.textContent.includes('Số tài khoản tìm thấy:'));await tick()}
  const cells=()=>[...document.querySelectorAll('tbody tr')].filter(r=>r.querySelectorAll('td').length===7).map(r=>[...r.querySelectorAll('td')].map(c=>c.textContent.trim()))
  const count=()=>Number(document.querySelector('.accounts-summary').textContent.match(/\d+/)[0])
  const login=async(username='accounts-admin',company='')=>{
    await router.replace('/login');await wait(()=>document.getElementById('login-username')&&!document.querySelector('fieldset').disabled)
    fill('login-company_code',company);fill('login-username',username);fill('login-password','AccountsFixture@123');await tick()
    document.querySelector('.login-form').requestSubmit();await wait(()=>router.currentRoute.value.name?.endsWith('-home'));await tick()
  }
  const search=async({status='',q='',pending=false}={})=>{
    fill('accounts-status',status);fill('accounts-keyword',q)
    const checkbox=document.getElementById('accounts-reset');if(checkbox.checked!==pending)checkbox.click()
    await tick();document.querySelector('.accounts-filters').requestSubmit();await ready()
  }
  const clear=async()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Xóa bộ lọc').click();await ready()}
  const page=async(label)=>{document.querySelector(`[aria-label="${label}"]`).click();await ready()}
  await auth.initialize({force:true});check(!auth.authenticated,'fresh anonymous browser')
  await login();check(auth.role==='admin','real Admin Login form')
  check([...document.querySelectorAll('a[href="/admin/accounts"]')].filter(a=>a.getClientRects().length).length===2,'one visible sidebar entry and one Home shortcut')
  document.querySelector('.home-feature[data-feature=accounts] a').click();await ready()
  check(router.currentRoute.value.name==='admin-accounts','Home navigation opens list')
  check(cells().length===10&&count()===27&&cells()[0][2]==='company27@accounts.test','default list/count/date descending')
  check(cells().every(r=>r[6].includes('Xóa')&&r[6].includes('Reset mật khẩu')===r[4].includes('Yêu cầu reset')),'reset action follows pending flag alongside existing actions')
  check(document.querySelector('[aria-label="Trang trước"]').disabled,'first-page previous disabled')
  await search({q:'company01@'});check(count()===1&&cells()[0][3]==='Nguyễn Văn An','email search')
  check(!document.querySelector('tbody .avatar img')&&!!document.querySelector('tbody .avatar .sr-only'),'missing-avatar accessible fallback')
  await search({q:'Nguyễn Văn An'});check(count()===2,'Vietnamese name search')
  for(const [status,label] of [['0','Chưa kích hoạt'],['1','Hoạt động'],['2','Bị khóa']]){
    await search({status});check(count()===9&&cells().every(r=>r[4].includes(label)),'status '+status+' exact filter and text label')
  }
  await search({pending:true});check(count()===6&&cells().every(r=>r[4].includes('Yêu cầu reset')),'pending-reset filter')
  await search({status:'1',q:'Nguyễn',pending:true});check(count()===1&&cells()[0][2].startsWith('a'.repeat(64)),'combined AND/OR filters and long text')
  await clear();check(document.querySelector('#accounts-status').value===''&&!document.querySelector('#accounts-reset').checked,'clear default filters')
  await page('Trang sau');check(cells()[0][0]==='11'&&cells().length===10,'page two continuous numbering')
  await page('Trang sau');check(cells()[0][0]==='21'&&cells().length===7&&document.querySelector('[aria-label="Trang sau"]').disabled,'last page count and disabled Next')
  const size=document.querySelector('.page-size select');size.value='20';size.dispatchEvent(new Event('change',{bubbles:true}));await ready()
  check(cells().length===20&&cells()[0][0]==='1','page size20 resets to page1')
  await page('Trang sau');check(cells().length===7&&cells()[0][0]==='21','page size20 final page')
  await search({q:'no-match'});check(count()===0&&document.querySelector('.empty-state').textContent.includes('Không tìm thấy tài khoản'),'empty results')
  await search({q:'100%'});check(count()===1&&cells()[0][3]==='100% Chuẩn','literal SQL wildcard')
  await search({q:'Đường\\dẫn'});check(count()===1,'literal backslash')
  // When the optional temporary PNG is installed for manual review, check actual image rendering.
  const image=document.querySelector('tbody .avatar img')
  if(image){await wait(()=>image.complete||!image.isConnected);check(image.naturalWidth>0||!document.querySelector('tbody .avatar img'),image.naturalWidth>0?'existing avatar rendered from API origin':'unavailable image uses fallback')}
  await search({q:'hr.active@'});check(!cells()[0][4].includes('Yêu cầu reset'),'target initially has no pending request')
  await auth.logout();await router.replace('/forgot-password')
  await wait(()=>document.querySelector('#forgot-email')&&!document.querySelector('fieldset').disabled)
  fill('forgot-email','hr.active@accounts.test');await tick();document.querySelector('.forgot-form').requestSubmit()
  await wait(()=>document.querySelector('.alert--success'))
  check(!auth.authenticated,'real No1 request succeeds without login')
  await login();await router.replace('/admin/accounts');await ready()
  await search({q:'hr.active@',pending:true,status:'1'});check(count()===1&&cells()[0][4].includes('Yêu cầu reset'),'No1 request appears in Admin pending search')
  await auth.logout()
  for(const account of [{username:'hr.active@accounts.test',company:'',role:'hr'},{username:'employee@accounts.test',company:'account-2',role:'employee'}]){
    await login(account.username,account.company);check(auth.role===account.role,account.role+' real login (HR old password unchanged)')
    await router.push('/admin/accounts');await wait(()=>router.currentRoute.value.name==='login')
    check(router.currentRoute.value.query.reason==='forbidden'&&!document.querySelector('.company-accounts'),account.role+' route blocked')
    const response=await fetch('http://127.0.0.1:8021/index.php?route=admin-company-accounts&role=admin&company_id=1',{credentials:'include'})
    const data=await response.json();check(response.status===403&&data.errors.auth==='forbidden',account.role+' direct API blocked')
    check(auth.role===account.role,account.role+' identity preserved on forbidden request')
    await auth.logout()
  }
  await login();await router.replace('/admin/accounts');await ready()
  check(document.documentElement.scrollWidth<=innerWidth,'table overflow contained within page')
  return {passed:checks.length,checks}
}
