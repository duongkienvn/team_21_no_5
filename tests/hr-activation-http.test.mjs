import { test } from 'node:test'
import { activationHarness, check, deadline } from './hr-activation-harness.mjs'

test('No4 HR activation: public native sessions, atomic single-use tokens and isolated MySQL',async t=>{
  const h=await activationHarness();t.after(h.cleanup);t.afterEach(h.reset)
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const unchanged=before=>check(same(h.inspect(),before),'Activation left all persisted state unchanged')
  const publicClient=async(worker=0)=>{const c=h.client(worker);await c.request();return c}
  const invalid=r=>check(r.status===404&&same(r.payload,{success:false,code:404,message:'Liên kết kích hoạt không hợp lệ hoặc đã được sử dụng.',data:null,errors:{link:'invalid'}}),'Uniform invalid/used response')
  const expired=r=>check(r.status===410&&r.payload.message==='Liên kết kích hoạt đã hết hạn. Vui lòng đăng ký lại.'&&r.payload.errors.link==='expired'&&r.payload.data===null,'Distinct expired response')
  const success=r=>check(r.status===200&&r.payload.success&&r.payload.message==='Kích hoạt tài khoản thành công. Bạn có thể đăng nhập.'&&same(r.payload.data,{activated:true})&&same(r.payload.errors,{}),'Minimal confirmed activation success')
  await t.test('GET is public CSRF bootstrap only, no-store/no-referrer and never activates',async()=>{
    const before=h.inspect(),c=h.client(),r=await c.request();check(r.status===200&&same(Object.keys(r.payload.data),['csrf_token']),'Minimal public bootstrap');check(/^[a-f0-9]{64}$/.test(c.csrf),'Valid CSRF metadata')
    check(r.headers.get('cache-control')==='no-store'&&r.headers.get('referrer-policy')==='no-referrer','Private headers');check(/HttpOnly.*SameSite=Lax/.test(r.headers.get('set-cookie')),'Secure native cookie policy');unchanged(before)
    check((await c.request('session')).payload.data.authenticated===false,'No automatic login')
  })
  for(const token of [undefined,null,'','wrong',123,false,[],{},'A'.repeat(64),'a'.repeat(63),'a'.repeat(65),'a'.repeat(63)+'\n',"' OR 1=1 --"] )await t.test(`Malformed token type/shape ${typeof token}/${Array.isArray(token)?'array':String(token).length}`,async()=>{
    const c=await publicClient(),before=h.inspect();invalid(await c.activate(token));unchanged(before)
  })
  await t.test('Well-formed unknown token is indistinguishable from missing/used',async()=>{const c=await publicClient(),before=h.inspect();invalid(await c.activate('f'.repeat(64)));unchanged(before)})
  for(const csrf of ['', 'wrong', 'cross-session'])await t.test(`CSRF ${csrf} rejected without write`,async()=>{
    const c=await publicClient(),other=await publicClient(),before=h.inspect(),r=await c.activate(h.tokens.valid,{}, {csrf:csrf==='cross-session'?other.csrf:csrf});check(r.status===403&&r.payload.errors.auth==='csrf','CSRF enforced');unchanged(before)
  })
  await t.test('Method, JSON/content-type and untrusted origin checks preserve state/private headers',async()=>{
    const c=await publicClient(),before=h.inspect()
    for(const method of ['PUT','DELETE','PATCH']){const r=await c.request('hr-activation',{method});check(r.status===405&&r.headers.get('allow')==='GET, POST','Method whitelist')}
    for(const [raw,headers,expected] of [['{',{},400],['[]',{},400],['{}',{'Content-Type':'text/plain'},415]])check((await c.request('hr-activation',{method:'POST',raw,headers})).status===expected,'Shared JSON boundary')
    const r=await c.activate(h.tokens.valid,{}, {headers:{Origin:'https://untrusted.invalid'}});check(r.status===403&&r.headers.get('referrer-policy')==='no-referrer','Origin rejected with privacy header');unchanged(before)
  })
  await t.test('Only token selects target; guarded update clears nullable token/expiry and preserves all other data',async()=>{
    const c=await publicClient(),before=h.inspect(),r=await c.activate(h.tokens.valid,{id:8,email:'hr8@activation.test',company_id:8,status:2,role:'admin',token_expired:'2099-01-01'})
    success(r);check(r.headers.get('cache-control')==='no-store'&&r.headers.get('referrer-policy')==='no-referrer','Mutation privacy headers')
    const after=h.inspect(),target=after.users.find(x=>x.id===1),old=before.users.find(x=>x.id===1)
    check(target.status===1&&target.token_cleared&&target.expiry_cleared&&target.protected===old.protected,'Only status/token/expiry changed; password/reset fields unchanged')
    check(same(after.tables,before.tables)&&same(after.users.filter(x=>x.id!==1),before.users.filter(x=>x.id!==1)),'Other tenants, companies and related tables unchanged')
    invalid(await c.activate(h.tokens.valid));check(same(h.inspect(),after),'Replay cannot mutate again')
    check((await c.request('session')).payload.data.authenticated===false,'Success did not log in')
    for(const token of Object.values(h.tokens))check(!JSON.stringify(r.payload).includes(token),'No token/identity in response');h.secretFree()
  })
  await t.test('Expired link is distinct and leaves account available for future registration handling',async()=>{const c=await publicClient(),before=h.inspect();expired(await c.activate(h.tokens.expired));unchanged(before)})
  for(const kind of ['active','locked','null_expiry','deleted'])await t.test(`${kind} is invalid, never activated/unlocked`,async()=>{const c=await publicClient(),before=h.inspect();invalid(await c.activate(h.tokens[kind]));unchanged(before)})
  for(const active of [false,true])await t.test(`Duplicate token including ${active?'active':'unactivated'} account fails closed`,async()=>{const c=await publicClient();h.fixture('duplicate',{token:h.tokens.valid,active});const before=h.inspect();invalid(await c.activate(h.tokens.valid));unchanged(before)})
  await t.test('Database-clock expiry boundary: equal and before accepted, one second after expired',async()=>{
    const r=h.fixture('boundary',{token:h.tokens.valid,beta:h.tokens.beta});check(same(r,{after:'expired',equal:'success',before:'success'}),'Inclusive expiry boundary with fixed connection clock');check(h.inspect().users.filter(x=>[1,8].includes(x.id)).every(x=>x.status===1&&x.token_cleared&&x.expiry_cleared),'Boundary activations persisted')
  })
  await t.test('Initial HR login denied, activation preserves password, subsequent real HR login succeeds',async()=>{
    await h.login('hr1@activation.test','',403);const c=await publicClient(),before=h.inspect();success(await c.activate(h.tokens.valid));check(h.inspect().users[0].protected===before.users[0].protected,'Password and profile unchanged')
    const hr=await h.login('hr1@activation.test');check((await hr.request('session')).payload.data.identity.role==='hr','Activated HR login/session works')
  })
  for(const [username,company,role] of [['activation-admin','','admin'],['hr2@activation.test','','hr'],['employee@activation.test','activation-2','employee']])for(const outcome of ['success','invalid','expired'])await t.test(`${role} session preserved on ${outcome}`,async()=>{
    const c=await h.login(username,company),before=(await c.request('session')).payload.data,cookie=c.cookie,csrf=c.csrf
    await c.request();check(c.csrf===csrf,'Bootstrap preserves existing CSRF');const r=await c.activate(h.tokens[outcome==='success'?'valid':outcome==='expired'?'expired':'active'])
    if(outcome==='success')success(r);else if(outcome==='expired')expired(r);else invalid(r)
    const after=(await c.request('session')).payload.data;check(same(after,before)&&c.cookie===cookie&&c.csrf===csrf,'Identity, company, cookie and CSRF preserved')
  })
  await t.test('Public activation does not revoke/revalidate an already locked HR session',async()=>{
    const c=await h.login('hr2@activation.test'),cookie=c.cookie,csrf=c.csrf;h.fixture('revoke-hr')
    const fs=await import('node:fs'),path=await import('node:path'),sessionFile=path.join(h.directory,'sess_'+c.cookie.split('=')[1]),before=fs.readFileSync(sessionFile,'utf8')
    await c.request();success(await c.activate(h.tokens.valid));check(c.cookie===cookie&&c.csrf===csrf&&fs.readFileSync(sessionFile,'utf8')===before,'Public operation preserves raw existing session without auth_current');h.secretFree()
  })
  await t.test('Unavailable DB is retryable service failure, not invalid/expired; bootstrap still works',async()=>{
    const c=await publicClient(2),before=h.inspect(),r=await c.activate(h.tokens.valid);check(r.status===503&&r.payload.errors.activation==='unavailable'&&r.payload.data===null,'Generic DB failure');check(!/SQLSTATE|PDO|password|activation_token/.test(JSON.stringify(r.payload)),'No raw diagnostics');unchanged(before)
  })
  for(const mode of ['trigger-failure','zero-update'])await t.test(`${mode}: rollback/affected rows prevent false success`,async()=>{
    const c=await publicClient();h.fixture(mode);const before=h.inspect(),r=await c.activate(h.tokens.valid);check(r.status===503,'An unchanged valid row is service failure, never false success/invalid');unchanged(before);h.secretFree()
  })
  const race=async(mutation,operation,verify,command='commit')=>{
    const owner=h.holder(mutation);let work,failure,commit=false,result
    try{const ready=await deadline(owner.ready);work=operation();await h.waitLock(ready.connection_id);commit=true}
    catch(error){failure=error}
    try{await owner.finish(commit?command:'rollback')}catch(error){if(failure)throw new AggregateError([failure,error],'Activation race/cleanup failed');throw error}
    if(work){try{result=await deadline(work,14000)}catch(error){failure??=error}}
    if(failure)throw failure;await verify(result)
  }
  for(const [mutation,status] of [['replace',404],['expire',410],['active',404],['locked',404],['delete',404],['natural-expiry',410]])await t.test(`Current-state race ${mutation} while activation waits`,async()=>{
    const c=await publicClient(),token=h.tokens.valid
    await race(mutation,()=>c.activate(token),async r=>{check(r.status===status,'Current token/status/expiry rechecked after actual wait');const target=h.inspect().users.find(x=>x.id===1);if(mutation!=='delete')check(!target.token_cleared&&!target.expiry_cleared,'Losing activation never clears current token/expiry')},mutation==='natural-expiry'?'elapsed':'commit')
  })
  for(const sharedSession of [false,true])await t.test(`Two independent workers, ${sharedSession?'same':'different'} cookie: one activation and one replay failure`,async()=>{
    const a=await publicClient(),b=await publicClient(1),owner=h.holder();let first,second,failure,release=false
    if(sharedSession){b.cookie=a.cookie;b.csrf=a.csrf}
    try{const ready=await deadline(owner.ready);first=a.activate(h.tokens.valid);const edge=await h.waitLock(ready.connection_id);second=b.activate(h.tokens.valid);const other=await h.waitLock(ready.connection_id,edge.requester);check(other.requester!==edge.requester,'Independent PHP connections observed waiting');release=true}
    catch(error){failure=error}
    try{await owner.finish(release?'commit':'rollback')}catch(error){if(failure)throw new AggregateError([failure,error],'Concurrent activation cleanup failed');throw error}
    const results=await Promise.allSettled([first,second].filter(Boolean));if(failure)throw failure
    check(results.every(r=>r.status==='fulfilled'),'Both HTTP workers complete');check(same(results.map(r=>r.value.status).sort(),[200,404]),'Exactly one successful activation')
    check(h.inspect().users[0].status===1&&h.inspect().users[0].token_cleared,'Consistent final state')
  })
  await t.test('Bounded lock wait returns service failure, preserves token and permits later intentional retry',async()=>{
    const c=await publicClient(),before=h.inspect(),owner=h.holder();let work,failure
    try{const ready=await deadline(owner.ready);work=c.activate(h.tokens.valid);await h.waitLock(ready.connection_id);check((await deadline(work,8000)).status===503,'Bounded InnoDB timeout')}
    catch(error){failure=error}
    try{await owner.finish()}catch(error){if(failure)throw new AggregateError([failure,error],'Timeout cleanup failed');throw error}
    if(work)await Promise.allSettled([work]);if(failure)throw failure;unchanged(before);success(await c.activate(h.tokens.valid))
  })
  await t.test('Lost HTTP acknowledgement cannot become fabricated success on replay',async()=>{
    const c=await publicClient(),owner=h.holder(),abort=new AbortController();let work,failure,released=false
    try{const ready=await deadline(owner.ready);work=c.activate(h.tokens.valid,{}, {signal:abort.signal});await h.waitLock(ready.connection_id);abort.abort();const outcome=await Promise.allSettled([work]);check(outcome[0].status==='rejected','Client lost acknowledgement');released=true}
    catch(error){failure=error}
    try{await owner.finish(released?'commit':'rollback')}catch(error){if(failure)throw new AggregateError([failure,error],'Lost-response cleanup failed');throw error}
    await c.request();if(failure)throw failure;check(h.inspect().users[0].status===1,'Server committed before response write');invalid(await c.activate(h.tokens.valid))
  })
  await t.test('Assertion-failure cleanup releases owned transaction and drains pending HTTP',async()=>{
    const c=await publicClient(),owner=h.holder(),marker=new Error('Expected cleanup exercise');let work,caught
    try{const ready=await deadline(owner.ready);work=c.activate(h.tokens.valid);await h.waitLock(ready.connection_id);throw marker}catch(error){caught=error}
    try{await owner.finish()}catch(error){throw new AggregateError([caught,error],'Failure exercise cleanup failed')}
    if(work)success(await work);check(caught===marker,'Original assertion retained');await c.request();h.secretFree()
  })
})
