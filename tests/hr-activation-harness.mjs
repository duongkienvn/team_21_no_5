import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Never print/assert secret-bearing values. Synthetic fixture tokens stay in private pipes/RAM.
export const check = (ok, label) => { if (!ok) throw new Error(label) }
export function deadline(promise, ms=7000) {
  let timer
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Activation fixture deadline exceeded')),ms)})]).finally(()=>clearTimeout(timer))
}
export async function activationHarness() {
  const php=process.env.PHP_BIN||'php',env={...process.env,DB_NAME:'hrm_activation_test_'+randomBytes(6).toString('hex'),SMTP_HOST:'',FRONTEND_PUBLIC_URL:'http://127.0.0.1:5173'}
  mkdirSync('.local',{recursive:true});const directory=mkdtempSync(resolve('.local/activation-'))
  const servers=[],bases=[],pending=new Set(),owners=new Set()
  let tokens={},log
  const fixture=(mode,input={})=>{
    try{return JSON.parse(execFileSync(php,['tests/hr-activation-fixture.php',mode],{env,input:JSON.stringify(input)+'\n',encoding:'utf8',timeout:10000,windowsHide:true,stdio:['pipe','pipe','pipe']}))}
    catch{throw new Error('Activation fixture failed: '+mode)}
  }
  const idle=async(base)=>{const r=await fetch(base+'hr-activation',{signal:AbortSignal.timeout(4000)});check(r.status===200,'Owned activation worker reached completion barrier');await r.arrayBuffer()}
  const cleanup=async()=>{
    const failures=[]
    for(const owner of [...owners]){try{await owner.finish()}catch(error){failures.push(error)}}
    await Promise.allSettled([...pending])
    for(const server of servers){
      if(server.exitCode!==null||server.signalCode!==null)continue
      const closed=new Promise(r=>server.once('close',r));server.kill()
      try{await deadline(closed,3000)}catch(error){server.kill('SIGKILL');try{await deadline(closed,2000)}catch(last){failures.push(last)}failures.push(error)}
    }
    if(log!==undefined)closeSync(log)
    tokens={}
    if(failures.length)throw new AggregateError(failures,'Owned activation cleanup failed')
  }
  try{
    tokens=fixture('create').tokens;log=openSync(join(directory,'http.log'),'a')
    for(let n=0;n<3;n++){
      const reservation=createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));const port=reservation.address().port;await new Promise(r=>reservation.close(r))
      const server=spawn(php,['-d',`session.save_path=${directory}`,'-S',`127.0.0.1:${port}`,'-t','final-api/web'],{env:n===2?{...env,DB_PORT:'1'}:env,stdio:['ignore',log,log],windowsHide:true})
      server.on('error',()=>{});servers.push(server);bases.push(`http://127.0.0.1:${port}/index.php?route=`)
    }
    for(const base of bases){const end=performance.now()+10000;let ready=false;while(performance.now()<end){try{await idle(base);ready=true;break}catch{}await delay(35)}check(ready,'Owned activation PHP server ready')}
  }catch(error){try{await cleanup()}catch(last){throw new AggregateError([error,last],'Activation setup/cleanup failed')}throw error}
  const client=(worker=0)=>({cookie:'',csrf:'',request(route='hr-activation',{method='GET',body,raw,csrf=this.csrf,headers={},signal}={}){
    const work=(async()=>{
      const response=await fetch(bases[worker]+route,{method,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(13000)]):AbortSignal.timeout(13000),headers:{...(this.cookie?{Cookie:this.cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(body!==undefined||raw!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw!==undefined?raw:body===undefined?undefined:JSON.stringify(body)})
      const cookie=response.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0]
      const payload=response.status===204?null:await response.json();if(payload?.data?.csrf_token)this.csrf=payload.data.csrf_token
      return {status:response.status,headers:response.headers,payload}
    })();pending.add(work);work.then(()=>pending.delete(work),()=>pending.delete(work));return work
  },activate(token,extras={},options={}){return this.request('hr-activation',{method:'POST',body:{token,...extras},...options})}})
  const login=async(username='activation-admin',company_code='',expected=200,worker=0)=>{
    const c=client(worker);await c.request();const r=await c.request('login',{method:'POST',body:{username,company_code,password:'ActivationFixture@123'}});check(r.status===expected,'Real fixture login outcome');return c
  }
  const inspect=()=>fixture('inspect')
  const holder=(mutation='none')=>{
    const child=spawn(php,['tests/hr-activation-fixture.php','hold'],{env,stdio:['pipe','pipe','pipe'],timeout:16000,killSignal:'SIGKILL',windowsHide:true})
    child.stdin.on('error',()=>{});child.stderr.resume();let buffer='',finished=false
    const closed=new Promise(r=>child.once('close',code=>r(code)))
    const ready=new Promise((accept,reject)=>{
      child.on('error',()=>reject(new Error('Activation lock owner failed')));child.once('close',()=>reject(new Error('Activation owner closed before readiness')))
      child.stdout.on('data',bytes=>{buffer+=bytes;if(buffer.length>4096){reject(new Error('Invalid activation barrier'));return}if(buffer.includes('\n')){try{accept(JSON.parse(buffer.split('\n')[0]))}catch{reject(new Error('Invalid activation barrier'))}}})
    });ready.catch(()=>{});child.stdin.write(JSON.stringify({mutation,token:tokens.valid})+'\n')
    const owner={ready,async finish(command='rollback'){
      if(finished)return;finished=true
      try{child.stdin.end(command+'\n');check(await deadline(closed,5000)===0,'Activation owner exited cleanly')}
      catch(error){child.kill('SIGKILL');await deadline(closed,2000);throw error}
      finally{owners.delete(owner)}
    }};owners.add(owner);return owner
  }
  const waitLock=async(owner,predecessor=0)=>{
    const end=performance.now()+4000
    while(performance.now()<end){const edge=fixture('waiting',{owner,predecessor,token:tokens.valid}).edges.find(e=>Number(e.requester)!==predecessor);if(edge)return {requester:Number(edge.requester),blocker:Number(edge.blocker),index:edge.index_name};await delay(20)}
    throw new Error('Expected live activation row/index wait not observed')
  }
  const reset=async()=>{for(const owner of [...owners])await owner.finish();await Promise.allSettled([...pending]);await Promise.all(bases.map(idle));tokens=fixture('reset').tokens}
  const secretFree=()=>{const content=readdirSync(directory).map(name=>readFileSync(join(directory,name),'utf8')).join('');for(const token of Object.values(tokens))check(!content.includes(token),'No activation token in access/error logs or sessions')}
  return {env,directory,bases,fixture,client,login,inspect,holder,waitLock,reset,cleanup,secretFree,get tokens(){return tokens}}
}
