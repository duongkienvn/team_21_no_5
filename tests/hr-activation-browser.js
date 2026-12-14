// DevTools helper for the isolated CLI browser fixture. Never return URL query/token values.
async function prepareActivationBrowser() {
  const app=document.getElementById('app').__vue_app__
  const ab=(window.ab={router:app.config.globalProperties.$router,checks:[]})
  const {useAuthStore}=await import('/src/stores/auth.js')
  ab.auth=useAuthStore(app.config.globalProperties.$pinia)
  ab.wait=async test=>{const end=Date.now()+14000;while(Date.now()<end){if(test())return;await new Promise(r=>setTimeout(r,35))}throw Error('Activation UI did not settle')}
  ab.check=(ok,label)=>{if(!ok)throw Error(label);ab.checks.push(label)}
  ab.fill=(id,value)=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))}
  ab.tick=()=>new Promise(r=>requestAnimationFrame(r))
  ab.message=()=>document.querySelector('.activation-status')?.textContent.trim()
  ab.settled=async()=>{await ab.tick();await ab.wait(()=>document.querySelector('.activation-status')?.getAttribute('aria-busy')==='false');await ab.tick()}
  ab.login=async(user='activation-admin',company='')=>{
    await ab.router.replace('/login');await ab.wait(()=>document.getElementById('login-username')&&!document.querySelector('fieldset').disabled)
    ab.fill('login-username',user);ab.fill('login-company_code',company);ab.fill('login-password','ActivationFixture@123');await ab.tick();document.querySelector('.login-form').requestSubmit()
    await ab.wait(()=>ab.router.currentRoute.value.name?.endsWith('-home'));await ab.tick()
  }
  return {ready:true}
}
