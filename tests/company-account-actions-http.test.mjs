import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, openSync, closeSync, existsSync, symlinkSync, lstatSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { actionDeadline, actionChild, actionRace, actionWait } from './company-account-actions-race.mjs'

test('Admin company-account actions, native sessions, InnoDB and private avatar storage',async(t)=>{
  const php=process.env.PHP_BIN||'php'
  mkdirSync('.local',{recursive:true})
  const directory=mkdtempSync(resolve('.local/company-actions-')), storage=join(directory,'avatars'), outside=join(directory,'outside')
  mkdirSync(storage);mkdirSync(outside)
  const linkedRoot=join(directory,'linked-root')
  symlinkSync(outside,linkedRoot,process.platform==='win32'?'junction':'dir')
  writeFileSync(join(outside,'owned.png'),'outside-owner');writeFileSync(join(directory,'outside.png'),'outside-sentinel')
  try {symlinkSync(join(directory,'outside.png'),join(storage,'linked.png'),'file')}
  catch(error){if(process.platform!=='win32'||!['EPERM','EACCES'].includes(error.code))throw error;symlinkSync(outside,join(storage,'linked.png'),'junction')}
  try {symlinkSync(join(storage,'guarded.png'),join(storage,'inside-link.png'),'file')}
  catch(error){if(process.platform!=='win32'||!['EPERM','EACCES'].includes(error.code))throw error;symlinkSync(storage,join(storage,'inside-link.png'),'junction')}
  mkdirSync(join(storage,'failure.png'));writeFileSync(join(storage,'failure.png','sentinel'),'directory-sentinel')
  const restoreFiles=()=>{for(const name of ['owned.png','owned5.png','shared.png','employee-shared.png','guarded.png','page-last.png','blocked.png','resigned.png'])writeFileSync(join(storage,name),'fixture-'+name)}
  restoreFiles()
  const env={...process.env,DB_NAME:'hrm_account_actions_test_'+randomBytes(6).toString('hex'),AVATAR_DIRECTORY:storage,SMTP_HOST:''}
  const fixture=(mode,input={})=>JSON.parse(execFileSync(php,['tests/company-account-actions-fixture.php',mode],{env,input:JSON.stringify(input)+'\n',encoding:'utf8',timeout:10000,windowsHide:true}))
  fixture('create')
  const logPath=join(directory,'http.log'),log=openSync(logPath,'a'),servers=[],bases=[],pending=new Set()
  t.after(async()=>{
    const failures=[]
    await Promise.allSettled([...pending])
    for(const server of servers){
      if(server.exitCode!==null||server.signalCode!==null)continue
      const closed=new Promise(r=>server.once('close',r));server.kill()
      try{await actionDeadline(closed,3000)}catch(error){server.kill('SIGKILL');try{await actionDeadline(closed,2000)}catch(last){failures.push(last)}failures.push(error)}
    }
    closeSync(log)
    if(failures.length)throw new AggregateError(failures,'Owned server cleanup failed')
  })
  for(let n=0;n<4;n++){
    const reservation=createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));const port=reservation.address().port;await new Promise(r=>reservation.close(r))
    servers.push(spawn(php,['-d',`session.save_path=${directory}`,'-S',`127.0.0.1:${port}`,'-t','final-api/web'],{env:{...env,...(n===2?{DB_PORT:'1'}:{}),...(n===3?{AVATAR_DIRECTORY:linkedRoot}:{})},stdio:['ignore',log,log],windowsHide:true}))
    bases.push(`http://127.0.0.1:${port}/index.php?route=`)
  }
  const idle=async(base)=>{const r=await fetch(base+'hr-forgot-password',{signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);await r.arrayBuffer()}
  for(const base of bases){const end=performance.now()+10000;let ready=false;while(performance.now()<end){try{await idle(base);ready=true;break}catch{await delay(50)}}assert.ok(ready,'owned PHP server ready')}
  t.afterEach(async()=>{await Promise.allSettled([...pending]);await Promise.all(bases.map(idle));fixture('reset');restoreFiles()})
  const routes={lock:['admin-company-account-lock','POST'],unlock:['admin-company-account-unlock','POST'],delete:['admin-company-account','DELETE']}
  const client=(base=bases[0])=>({cookie:'',csrf:'',request(route='session',{method='GET',body,csrf=this.csrf,params={},headers={}}={}){
    const work=(async()=>{
      const response=await fetch(base+route+'&'+new URLSearchParams(params),{method,signal:AbortSignal.timeout(15000),headers:{...(this.cookie?{Cookie:this.cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)})
      const cookie=response.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0]
      const payload=response.status===204?null:await response.json();if(payload?.data?.csrf_token)this.csrf=payload.data.csrf_token
      return {response,payload}
    })();pending.add(work);work.then(()=>pending.delete(work),()=>pending.delete(work));return work
  },mutate(action,id,fields={},options={}){const [route,method]=routes[action];return this.request(route,{method,body:{id,...fields},...options})}})
  const login=async(username='actions-admin',company_code='',expected=200,base=bases[0])=>{
    const c=client(base);await c.request();const result=await c.request('login',{method:'POST',body:{username,company_code,password:'ActionFixture@123'}})
    assert.equal(result.response.status,expected);return c
  }
  const success=(result,status=200)=>{assert.equal(result.response.status,status);assert.equal(result.payload.success,true);assert.deepEqual(result.payload.errors,{})}
  const inspect=()=>fixture('inspect')
  const unchanged=before=>assert.deepEqual(inspect(),before)

  for(const action of Object.keys(routes))await t.test(`${action}: anonymous and forged actor cannot mutate`,async()=>{
    const before=inspect(),r=await client().mutate(action,4,{role:'admin',actor_id:1,company_id:4})
    assert.equal(r.response.status,403);assert.equal(r.payload.errors.auth,'unauthenticated');unchanged(before)
  })
  for(const [username,company] of [['hr1@actions.test',''],['employee11@actions.test','action-1']])for(const action of Object.keys(routes))await t.test(`${action}: ${username} denied with real CSRF`,async()=>{
    const c=await login(username,company),before=inspect(),r=await c.mutate(action,4,{role:'admin'})
    assert.equal(r.response.status,403);assert.equal(r.payload.errors.auth,'forbidden');unchanged(before)
    assert.equal((await c.request()).payload.data.authenticated,true)
  })
  for(const action of Object.keys(routes))await t.test(`${action}: missing, invalid and cross-session CSRF rejected`,async()=>{
    const c=await login(),other=await login(),before=inspect()
    for(const csrf of ['', 'invalid', other.csrf]){const r=await c.mutate(action,4,{}, {csrf});assert.equal(r.response.status,403);assert.equal(r.payload.errors.auth,'csrf')}
    unchanged(before)
  })
  for(const mode of ['invalid-session','admin-off'])await t.test(`${mode} rejects mutations and clears revoked identity`,async()=>{
    const c=await login();fixture(mode,{directory,id:c.cookie.split('=')[1]});const before=inspect(),r=await c.mutate('lock',4)
    assert.equal(r.response.status,403);assert.equal(r.payload.errors.auth,'invalid_session');unchanged(before)
  })
  for(const id of [undefined,null,0,-1,1.5,false,[],{},'1 OR 1=1','999999999999999999999999',2147483648])await t.test(`ID scalar/range validation: ${JSON.stringify(id)}`,async()=>{
    const c=await login(),before=inspect()
    for(const action of Object.keys(routes)){const r=await c.mutate(action,id);assert.equal(r.response.status,422);assert.ok(r.payload.errors.id);assert.equal(r.payload.data,null)}
    unchanged(before)
  })
  for(const action of Object.keys(routes))await t.test(`${action}: method whitelist and missing account`,async()=>{
    const c=await login(),[route,method]=routes[action],before=inspect()
    for(const bad of ['GET',...(method==='POST'?['PUT','DELETE']:['POST','PUT'])]){
      const r=await c.request(route,{method:bad,params:{id:4}});assert.equal(r.response.status,405);assert.equal(r.response.headers.get('allow'),method)
    }
    const missing=await c.mutate(action,99999);assert.equal(missing.response.status,404);assert.equal(missing.payload.errors.reason,'account_not_found');unchanged(before)
  })
  for(const [action,id,status] of [['lock',1,2],['unlock',6,1]])await t.test(`${action} only changes target status and preserves password/token/reset/history`,async()=>{
    const c=await login(),before=inspect(),r=await c.mutate(action,id,{status:0,company_id:3,email:'wrong@actions.test',avatar:'../outside.png'})
    success(r);assert.deepEqual(r.payload.data,{id,status})
    const after=inspect();for(const table of ['companies','departments','employees','attendances','leave_requests','admins'])assert.equal(after.tables[table],before.tables[table])
    for(const row of after.users){const original=before.users.find(x=>x.id===row.id);assert.deepEqual(row,{...original,status:row.id===id?status:original.status})}
  })
  for(const [action,id] of [['lock',6],['unlock',1],['lock',7],['unlock',7]])await t.test(`${action} rejects wrong status of ${id}`,async()=>{
    const c=await login(),before=inspect(),r=await c.mutate(action,id,{status:action==='lock'?1:2});assert.equal(r.response.status,409);assert.equal(r.payload.errors.reason,'invalid_status');unchanged(before)
  })
  for(const [action,id] of [['lock',19],['unlock',6]])await t.test(`${action}: two independent Admin workers cannot both update expected status`,async()=>{
    const a=await login(),b=await login('actions-admin','',200,bases[1])
    const results=await Promise.all([a.mutate(action,id),b.mutate(action,id)])
    assert.deepEqual(results.map(r=>r.response.status).sort(),[200,409]);assert.equal(inspect().users.find(r=>r.id===id).status,action==='lock'?2:1)
  })
  await t.test('company-wide revocation and unlocking reuse real auth/session policy',async()=>{
    const admin=await login(),hrA=await login('hr1@actions.test'),nvA=await login('employee11@actions.test','action-1'),hrB=await login('hr2@actions.test'),nvB=await login('employee21@actions.test','action-2'),before=inspect()
    success(await admin.mutate('lock',1))
    for(const [c,route] of [[hrA,'departments'],[nvA,'attendance']]){const r=await c.request(route);assert.equal(r.response.status,403);assert.equal(r.payload.errors.auth,'invalid_session')}
    await login('hr1@actions.test','',403);await login('employee11@actions.test','action-1',401)
    success(await hrB.request('departments'));assert.equal((await nvB.request()).payload.data.identity.role,'employee');assert.equal((await admin.request()).payload.data.identity.role,'admin')
    success(await admin.mutate('unlock',1))
    for(const c of [hrA,nvA])assert.equal((await c.request()).payload.data.authenticated,false)
    await login('hr1@actions.test');await login('employee11@actions.test','action-1')
    await login('employee12@actions.test','action-1',401);await login('employee13@actions.test','action-1',401)
    const after=inspect();assert.deepEqual(after.employment,before.employment);assert.equal(after.tables.attendances,before.tables.attendances);assert.equal(after.tables.leave_requests,before.tables.leave_requests)
    for(const row of after.users)assert.deepEqual(row,before.users.find(x=>x.id===row.id))
  })
  for(const [id,departments,cleanup] of [[4,[],'removed'],[5,[51,52],'removed'],[6,[],'none'],[7,[],'none'],[21,[211,212],'removed']])await t.test(`delete ${id}: exact users/departments/company graph and committed cleanup`,async()=>{
    const c=await login(),before=inspect(),r=await c.mutate('delete',id,{company_id:1,status:1,email:'hr1@actions.test',avatar:'../outside.png',role:'hr'})
    success(r);assert.deepEqual(r.payload.data,{id,deleted:true,avatar_cleanup:cleanup})
    const after=inspect();assert.deepEqual(after.ids.users,before.ids.users.filter(x=>x!==id));assert.deepEqual(after.ids.companies,before.ids.companies.filter(x=>x!==id));assert.deepEqual(after.ids.departments,before.ids.departments.filter(x=>!departments.includes(x)))
    assert.deepEqual(after.users,before.users.filter(x=>x.id!==id));for(const table of ['admins','employees','attendances','leave_requests'])assert.equal(after.tables[table],before.tables[table])
    assert.equal((await c.mutate('delete',id)).response.status,404)
    if(id===4)assert.equal(existsSync(join(storage,'owned.png')),false)
    if(id===5)assert.equal(existsSync(join(storage,'owned5.png')),false)
    if(id===21)assert.equal(existsSync(join(storage,'page-last.png')),false)
    assert.equal(readFileSync(join(directory,'outside.png'),'utf8'),'outside-sentinel')
  })
  for(const [id,file] of [[1,'blocked.png'],[3,'resigned.png']])await t.test(`any employees including resigned block deletion ${id}, preserving history and avatar`,async()=>{
    const c=await login(),before=inspect(),r=await c.mutate('delete',id)
    assert.equal(r.response.status,409);assert.equal(r.payload.message,'Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.');unchanged(before);assert.ok(existsSync(join(storage,file)))
    if(id===3){
      fixture('zero-employee');const zeroBefore=inspect(),zero=await c.mutate('delete',4)
      assert.equal(zero.response.status,409);assert.equal(zero.payload.errors.reason,'has_employees');unchanged(zeroBefore)
      const shared=await c.mutate('delete',16);success(shared);assert.equal(shared.payload.data.avatar_cleanup,'retained');assert.equal(readFileSync(join(storage,'guarded.png'),'utf8'),'fixture-guarded.png')
    }
  })
  for(const [mode,expected] of [['trigger-failure',503],['foreign-key-guard',409]])await t.test(`${mode}: rollback users and departments before company failure; keep avatar`,async()=>{
    const c=await login();fixture(mode);const before=inspect(),r=await c.mutate('delete',16)
    assert.equal(r.response.status,expected);assert.equal(r.payload.data,null);unchanged(before);assert.ok(existsSync(join(storage,'guarded.png')))
  })
  await t.test('shared user and Employee avatar references are preserved',async()=>{
    const c=await login();let r=await c.mutate('delete',8);success(r);assert.equal(r.payload.data.avatar_cleanup,'retained');assert.ok(existsSync(join(storage,'shared.png')))
    r=await c.mutate('delete',9);success(r);assert.equal(r.payload.data.avatar_cleanup,'removed');assert.equal(existsSync(join(storage,'shared.png')),false)
    r=await c.mutate('delete',10);success(r);assert.equal(r.payload.data.avatar_cleanup,'retained');assert.ok(existsSync(join(storage,'employee-shared.png')))
  })
  for(const [id,cleanup] of [[11,'pending'],[12,'pending'],[13,'pending'],[14,'missing'],[15,'pending'],[19,'pending']])await t.test(`avatar ${id}: unsafe/link/unremovable/missing storage never pretends DB rollback`,async()=>{
    const c=await login(),r=await c.mutate('delete',id);success(r);assert.equal(r.payload.data.avatar_cleanup,cleanup);assert.equal(r.payload.data.deleted,true);assert.ok(!inspect().ids.companies.includes(id))
    if(cleanup==='pending')assert.match(r.payload.message,/Đã xóa.*chưa được dọn/)
    assert.doesNotMatch(JSON.stringify(r.payload),/outside|untrusted|SQLSTATE|PDOException/);assert.equal(JSON.stringify(r.payload).includes(directory),false)
    assert.equal(readFileSync(join(directory,'outside.png'),'utf8'),'outside-sentinel');assert.ok(lstatSync(join(storage,'linked.png')).isSymbolicLink());assert.equal(readFileSync(join(storage,'failure.png','sentinel'),'utf8'),'directory-sentinel')
    assert.equal(readFileSync(join(storage,'guarded.png'),'utf8'),'fixture-guarded.png')
  })
  await t.test('configured symlink/junction root is rejected after commit without following it',async()=>{
    const a=await login(),c=client(bases[3]);c.cookie=a.cookie;c.csrf=a.csrf
    const r=await c.mutate('delete',4);success(r);assert.equal(r.payload.data.avatar_cleanup,'pending');assert.equal(readFileSync(join(outside,'owned.png'),'utf8'),'outside-owner');assert.ok(!inspect().ids.users.includes(4))
  })
  await t.test('unlink I/O failure after a real commit preserves the file and reports cleanup pending',async()=>{
    const result=fixture('cleanup-failure');assert.deepEqual(result,{deleted:true,avatar_cleanup:'pending'})
    const after=inspect();assert.ok(!after.ids.users.includes(16));assert.ok(!after.ids.companies.includes(16));assert.ok(!after.ids.departments.includes(161));assert.equal(readFileSync(join(storage,'guarded.png'),'utf8'),'fixture-guarded.png')
  })
  await t.test('two Admin deletions serialize without partially deleting another company',async()=>{
    const a=await login(),b=await login('actions-admin','',200,bases[1]),before=inspect()
    const results=await Promise.all([a.mutate('delete',20),b.mutate('delete',20)])
    assert.deepEqual(results.map(r=>r.response.status).sort(),[200,404]);assert.deepEqual(inspect().ids.companies,before.ids.companies.filter(id=>id!==20))
  })
  await t.test('employee insertion already holding parent FK lock commits before deletion, which then refuses',async()=>{
    const c=await login(),before=inspect()
    const r=await actionRace({php,env,kind:'employee',operation:()=>c.mutate('delete',17),settle:()=>idle(bases[0])})
    assert.equal(r.response.status,409);assert.equal(r.payload.errors.reason,'has_employees')
    const after=inspect();assert.deepEqual(after.ids.companies,before.ids.companies);assert.deepEqual(after.ids.users,before.ids.users);assert.ok(after.ids.employees.includes(171));assert.ok(after.ids.departments.includes(171))
  })
  await t.test('locking an account while its deletion holds the user row waits and cannot report a new lock after deletion',async()=>{
    const deleting=await login(),locking=await login('actions-admin','',200,bases[1]);let work,failure,result,locked
    try {
      result=await actionRace({php,env,kind:'department',operation:()=>deleting.mutate('delete',18),settle:()=>idle(bases[0]),blocked:async(edge)=>{
        work=locking.mutate('lock',18).then(value=>({value}),error=>({error}))
        await actionWait(php,env,{blocker:edge.requester,table:'users',row:18})
      }})
    }catch(error){failure=error}
    const cleanup=[]
    if(work){try{locked=await actionDeadline(work,16000);failure??=locked.error}catch(error){cleanup.push(error)}}
    try{await idle(bases[1])}catch(error){cleanup.push(error)}
    if(cleanup.length)throw new AggregateError([...(failure?[failure]:[]),...cleanup],'Status request cleanup failed')
    if(failure)throw failure
    success(result);assert.equal(locked.value.response.status,404);assert.ok(!inspect().ids.companies.includes(18))
  })
  await t.test('employee insertion after deletion existence check cannot bypass parent/range locks or FKs',async()=>{
    const c=await login(),before=inspect();let inserter, failure, result
    try {
      result=await actionRace({php,env,kind:'department',operation:()=>c.mutate('delete',18),settle:()=>idle(bases[0]),blocked:async(edge)=>{
        inserter=actionChild(php,env,'insert');const ready=await actionDeadline(inserter.ready,4000)
        await actionWait(php,env,{blocker:edge.requester,requester:ready.connection_id})
      }})
    }catch(error){failure=error}
    const cleanup=[];let inserted
    if(inserter){try{inserted=await actionDeadline(inserter.result,7000)}catch(error){cleanup.push(error)}try{await inserter.finish()}catch(error){cleanup.push(error)}}
    if(cleanup.length)throw new AggregateError([...(failure?[failure]:[]),...cleanup],'Inserter cleanup failed')
    if(failure)throw failure
    assert.ok([200,409].includes(result.response.status))
    const after=inspect()
    if(result.response.status===200){assert.equal(inserted.inserted,false);assert.ok([1452,1213,1205].includes(inserted.code));assert.ok(!after.ids.users.includes(18));assert.ok(!after.ids.departments.includes(181));assert.ok(!after.ids.companies.includes(18));assert.ok(!after.ids.employees.includes(181))}
    else {assert.deepEqual(after.ids.companies,before.ids.companies);assert.deepEqual(after.ids.users,before.ids.users);assert.deepEqual(after.ids.departments,before.ids.departments)}
    for(const id of [1,2,3])assert.ok(after.ids.companies.includes(id))
  })
  await t.test('CORS and retryable database failures preserve Admin session without exposing SQL',async()=>{
    const c=await login(),down=client(bases[2]);down.cookie=c.cookie;down.csrf=c.csrf
    for(const action of Object.keys(routes)){const r=await down.mutate(action,4);assert.equal(r.response.status,503);assert.equal(r.payload.errors.reason,'verify_required');assert.doesNotMatch(JSON.stringify(r.payload),/SQLSTATE|PDO|Stack trace/)}
    assert.equal((await c.request()).payload.data.identity.role,'admin')
    const r=await c.mutate('lock',4,{}, {headers:{Origin:'https://untrusted.invalid'}});assert.equal(r.response.status,403)
  })
  await t.test('logs contain only safe operation/cleanup diagnostics',()=>{
    const text=readFileSync(logPath,'utf8');for(const forbidden of ['ActionFixture@123','activation_token','SQLSTATE','PDOException','Stack trace','../outside.png','test-only deletion failure'])assert.equal(text.includes(forbidden),false)
  })
})
