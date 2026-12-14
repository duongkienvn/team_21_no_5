import { test } from 'node:test'
import { resetHarness, check, passwordFrom, deadline } from './hr-password-reset-harness.mjs'

test('Admin HR reset: real PHP sessions, controlled shared mail, MySQL and lock ordering', async t => {
  const h = await resetHarness(); t.after(h.cleanup); t.afterEach(h.reset)
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
  const unchanged = before => check(same(h.inspect(),before),'No persisted changes after rejected/rolled back operation')
  const send = async (c,id=1) => c.reset(id)
  const verifyMail = (record,id) => {
    const password=passwordFrom(record)
    check(record.recipient===`hr${id}@reset.test`,'Current DB recipient used')
    check(record.subject==='[Quản lý nhân sự (HRM)] Mật khẩu mới của bạn','Exact subject')
    check(record.body===`Xin chào HR thử ${id},\n\nTheo yêu cầu của bạn, quản trị viên đã cấp lại mật khẩu.\n\nMật khẩu mới: ${password}\n\nHãy đăng nhập và đổi mật khẩu ngay tại màn hình Hồ sơ.\n\nNếu bạn không yêu cầu, hãy liên hệ quản trị viên.`,'Exact UTF-8 text')
    check(/[A-Z]/.test(password)&&/[a-z]/.test(password)&&/[0-9]/.test(password),'All credential character classes')
    return password
  }
  for(const [actor,company] of [['anonymous',''],['hr1@reset.test',''],['employee@reset.test','reset-1']])await t.test(`Authorization: ${actor}`,async()=>{
    const c=actor==='anonymous'?h.client():await h.login(actor,'ResetFixture@123',0,company),before=h.inspect(),r=await send(c)
    check(r.status===403,'Unauthorized denied');unchanged(before);check(h.records.length===0,'No unauthorized mail')
  })
  for(const mode of ['admin-off','invalid-session'])await t.test(`Revoked Admin: ${mode}`,async()=>{
    const c=await h.login();h.fixture(mode,{directory:h.directory,id:c.cookie.split('=')[1]});const before=h.inspect(),r=await send(c)
    check(r.status===403&&r.payload.errors.auth==='invalid_session','Live session revalidation');unchanged(before);check(!h.records.length,'No mail')
  })
  for(const csrf of ['', 'invalid'])await t.test(`CSRF ${csrf||'missing'}`,async()=>{
    const c=await h.login(),before=h.inspect();check((await c.reset(1,{}, {csrf})).status===403,'CSRF denied');unchanged(before);check(!h.records.length,'No mail')
  })
  await t.test('Cross-session CSRF cannot authorize a reset',async()=>{
    const a=await h.login(),b=await h.login(),before=h.inspect();check((await a.reset(1,{}, {csrf:b.csrf})).status===403,'Session-bound CSRF');unchanged(before);check(!h.records.length,'No mail')
  })
  for(const id of [undefined,null,0,-1,1.5,false,[],{},'1 OR 1=1','999999999999999999999999',2147483648])await t.test(`Invalid scalar ID: ${JSON.stringify(id)}`,async()=>{
    const c=await h.login(),before=h.inspect();check((await c.reset(id)).status===422,'Invalid ID rejected');unchanged(before);check(!h.records.length,'No mail')
  })
  await t.test('Method whitelist, missing and non-HR account scope',async()=>{
    const c=await h.login(),before=h.inspect()
    for(const method of ['GET','PUT','DELETE'])check((await c.request('admin-company-account-reset-password',{method})).status===405,'Wrong method rejected')
    check((await send(c,9999)).status===404,'Missing account');check((await send(c,2147483647)).status===404,'Largest schema ID passes validation');check((await send(c,11)).status===404,'Employee PK is not user scope');unchanged(before);check(!h.records.length,'No mail')
  })
  await t.test('No pending request is conflict without password change or mail',async()=>{
    const c=await h.login(),before=h.inspect(),r=await send(c,2);check(r.status===409&&r.payload.errors.reason==='reset_not_pending','Not pending');unchanged(before);check(!h.records.length,'No mail')
  })
  for(const id of [1,3,4])await t.test(`Successful guarded reset preserves unrelated fields, account ${id}`,async()=>{
    const c=await h.login(),before=h.inspect(),r=await c.reset(id,{email:'attacker@reset.test',name:'spoof',role:'admin',company_id:99,reset_requested:0})
    check(r.status===200&&r.payload.message===`Đã gửi mật khẩu mới tới hr${id}@reset.test.`,'Exact confirmed success')
    check(h.records.length===1,'One shared mail submission');const password=verifyMail(h.records[0],id),after=h.inspect(password),account=after.users.find(x=>x.id===id),old=before.users.find(x=>x.id===id)
    check(account.pending===0&&account.candidate&&account.bcrypt&&!account.old&&account.hash!==old.hash,'Hash changed and verifies only new credential')
    check(account.status===old.status&&account.at===old.at&&account.other===old.other,'Status, token, request timestamp and unrelated fields preserved')
    check(same(after.tables,before.tables),'No related table changes');check(after.users.filter(x=>x.id!==id).every(x=>{const previous=before.users.find(y=>y.id===x.id);return x.hash===previous.hash&&x.other===previous.other&&x.pending===previous.pending}),'Other companies unchanged')
    check(!JSON.stringify(r.payload).includes(password),'No password response');h.secretFree()
    await h.login(`hr${id}@reset.test`,'ResetFixture@123',0,'',401)
    await h.login(`hr${id}@reset.test`,password,0,'',id===1?200:403)
    check((await send(c,id)).status===409&&h.records.length===1,'Already processed has no resend')
  })
  for(const mode of ['reject','throw','configuration'])await t.test(`Mail ${mode}: rollback then intentional retry`,async()=>{
    const c=await h.login('reset-admin','ResetFixture@123',mode==='configuration'?2:0),before=h.inspect();h.configure({mode});const r=await send(c)
    check(r.status===502&&r.payload.message==='Không gửi được email, vui lòng thử lại.','Required mail failure');unchanged(before)
    check(h.records.length===(mode==='configuration'?0:1),'Only configured transport is attempted')
    check(r.payload.errors.mail_outcome===(mode==='configuration'?'not_submitted':'unknown'),'Submission uncertainty distinguished')
    if(h.records[0]){check(!JSON.stringify(r.payload).includes(passwordFrom(h.records[0])),'Failure has no secret');h.secretFree()}
    await h.login('hr1@reset.test');h.configure({mode:'accept'});check((await send(await h.login())).status===200,'Explicit subsequent retry succeeds')
  })
  for(const mode of ['update-failure','zero-update'])await t.test(`${mode}: no mail before affected-row success`,async()=>{
    const c=await h.login();h.fixture(mode);const before=h.inspect(),r=await send(c);check(r.status===(mode==='zero-update'?409:503),'Generic guarded update failure');unchanged(before);check(!h.records.length,'No mail before successful update');check(!JSON.stringify(r.payload).includes('SQLSTATE'),'Sanitized SQL failure')
  })
  for(const fault of ['rollback-throw','commit-throw'])await t.test(`SMTP accepted, ${fault}: uncertain outcome without retry`,async()=>{
    const c=await h.login(),before=h.inspect();h.configure({fault});const r=await send(c)
    check(r.status===503&&r.payload.errors.reason==='reset_outcome_unknown','Never report success or ordinary mail failure on uncertain commit');check(h.records.length===1,'No automatic resubmission')
    const password=verifyMail(h.records[0],1),after=h.inspect(password).users[0]
    check(fault==='commit-throw'?after.pending===0&&after.candidate:after.pending===1&&after.hash===before.users[0].hash,'Actual commit outcome checked independently');h.secretFree()
  })
  await t.test('No1 → pending No2 list → reset → pending removal → real Login API',async()=>{
    const guest=h.client();await guest.request('hr-forgot-password');check((await guest.request('hr-forgot-password',{method:'POST',body:{email:'hr2@reset.test'}})).status===200,'Public request accepted')
    check(h.inspect().users[1].pending===1&&h.inspect().users[1].at!=='2020-01-01 00:00:00','Flag and timestamp persisted');await h.login('hr2@reset.test')
    const c=await h.login(),list=()=>c.request('admin-company-accounts',{params:{reset_requested:'1',per_page:'20'}})
    check((await list()).payload.data.items.some(x=>x.id===2),'Visible pending request');check((await send(c,2)).status===200,'Reset confirmed')
    const password=verifyMail(h.records[0],2);check(!(await list()).payload.data.items.some(x=>x.id===2),'Removed from pending filter');await h.login('hr2@reset.test','ResetFixture@123',0,'',401);await h.login('hr2@reset.test',password);check((await send(c,2)).status===409,'No repeated processing')
  })
  await t.test('No1 + mail rejection preserves pending list and old login',async()=>{
    const guest=h.client();await guest.request('hr-forgot-password');await guest.request('hr-forgot-password',{method:'POST',body:{email:'hr2@reset.test'}})
    const c=await h.login(),before=h.inspect();h.configure({mode:'reject'});check((await send(c,2)).status===502,'Rejected');unchanged(before);await h.login('hr2@reset.test');check((await c.request('admin-company-accounts',{params:{reset_requested:'1'}})).payload.data.items.some(x=>x.id===2),'Pending remains visible')
  })
  const gated = async (t,{id=5,other,table='users',row=id,mode='accept',verify}) => {
    const a=await h.login(),b=await h.login('reset-admin','ResetFixture@123',1);h.configure({gate:true,mode});let first,second
    try { first=send(a,id);const record=await h.waitRecord();second=other(b);await h.waitLock(record.connection_id,table,row);record.release();const [r,s]=await deadline(Promise.all([first,second]),18000);await verify(r,s,record) }
    finally{for(const record of h.records)record.release();await Promise.allSettled([first,second].filter(Boolean))}
  }
  await t.test('Two independent Admin workers: observed user wait, one committed mail',async t=>gated(t,{other:b=>send(b,5),verify:async(r,s,record)=>{check(r.status===200&&s.status===409,'One winner');check(h.records.length===1,'One mail');check(h.inspect(passwordFrom(record)).users[4].candidate,'Losing worker did not overwrite')}}))
  await t.test('Failed first transaction releases lock: waiting explicit attempt can process',async()=>{
    const a=await h.login(),b=await h.login('reset-admin','ResetFixture@123',1);h.configure({gate:true,mode:'reject'});let first,second
    try{first=send(a,5);const record=await h.waitRecord();h.configure({mode:'accept'});second=send(b,5);await h.waitLock(record.connection_id,'users',5);record.release();const [r,s]=await deadline(Promise.all([first,second]),18000);check(r.status===502&&s.status===200&&h.records.length===2,'Rollback allows independent intentional attempt');check(h.inspect(passwordFrom(h.records[1])).users[4].candidate,'Only committed credential verifies')}
    finally{for(const record of h.records)record.release();await Promise.allSettled([first,second].filter(Boolean))}
  })
  await t.test('Later real No1 request waits for reset then remains pending',async t=>gated(t,{other:async()=>{const guest=h.client(1);await guest.request('hr-forgot-password');return guest.request('hr-forgot-password',{method:'POST',body:{email:'hr5@reset.test'}})},verify:async(r,s,record)=>{check(r.status===200&&s.status===200,'Both operations complete');const account=h.inspect(passwordFrom(record)).users[4];check(account.pending===1&&account.candidate&&account.at!=='2020-01-01 00:00:00','Later request survives with new credential')}}))
  for(const [action,id,status] of [['lock',5,2],['unlock',3,1]])await t.test(`Reset serializes with ${action} without restoring status`,async t=>gated(t,{id,other:b=>b.request('admin-company-account-'+action,{method:'POST',body:{id}}),verify:async(r,s,record)=>{check(r.status===200&&s.status===200,'Both complete');const account=h.inspect(passwordFrom(record)).users.find(x=>x.id===id);check(account.status===status&&account.candidate&&account.pending===0,'Status transition and reset both preserved')}}))
  await t.test('Reset first prevents deletion until email and commit; parent row wait observed',async t=>gated(t,{other:b=>b.request('admin-company-account',{method:'DELETE',body:{id:5}}),table:'companies',verify:async(r,s)=>{check(r.status===200&&s.status===200&&!h.inspect().users.some(x=>x.id===5),'Valid reset-before-delete ordering');check(h.records.length===1,'One submission before deletion')}}))
  for(const kind of ['request','delete'])await t.test(`${kind} first: reset observes locked current state`,async()=>{
    const owner=h.holder(kind),id=kind==='delete'?5:2,c=await h.login();let work,commit=false,failure
    try{const ready=await deadline(owner.ready);work=send(c,id);await h.waitLock(ready.connection_id,kind==='delete'?'companies':'users',id);commit=true}
    catch(error){failure=error}
    try{await owner.finish(commit)}catch(error){if(failure)throw new AggregateError([failure,error],'Private reset race failed');throw error}
    if(failure){if(work)await Promise.allSettled([work]);throw failure}
    const r=await work;check(r.status===(kind==='delete'?404:200),'Reset follows earlier transaction');check(h.records.length===(kind==='delete'?0:1),'No credentials for already deleted account')
  })
  await t.test('Bounded InnoDB lock timeout rolls back without mail and releases own locks',async()=>{
    const owner=h.holder('request'),c=await h.login(),before=h.inspect();let work,failure
    try{const ready=await deadline(owner.ready);work=send(c,2);await h.waitLock(ready.connection_id,'users',2);const r=await deadline(work,8000);check(r.status===409&&r.payload.errors.reason==='concurrent_change','Lock wait is bounded and sanitized');check(!h.records.length,'No mail during lock failure')}
    catch(error){failure=error}
    try{await owner.finish(false)}catch(error){if(failure)throw new AggregateError([failure,error],'Private reset timeout cleanup failed');throw error}
    if(work)await Promise.allSettled([work]);if(failure)throw failure
    unchanged(before);check((await send(c,1)).status===200,'Next operation succeeds after timeout rollback')
  })
})
