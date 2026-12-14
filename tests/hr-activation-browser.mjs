// Trusted CLI browser fixture. The loopback launcher redirects synthetic links without logging tokens.
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createServer as reservePort } from 'node:net'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { activationHarness, check, deadline } from './hr-activation-harness.mjs'

const reservation=reservePort()
await new Promise((accept,reject)=>{reservation.once('error',()=>reject(new Error('Browser fixture needs free port 5173')));reservation.listen(5173,'127.0.0.1',accept)})
await new Promise(r=>reservation.close(r))
const h=await activationHarness(),nonce=randomBytes(24).toString('hex')
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1'],{cwd:'final-frontend',env:{...process.env,VITE_API_BASE_URL:h.bases[0].split('/index.php')[0]},stdio:'ignore',windowsHide:true})
const closed=new Promise(r=>vite.once('close',r));vite.on('error',()=>{})
const launcher=createServer((request,response)=>{
  const [key,kind]=request.url.split('/').slice(1)
  if(request.method!=='GET'||key!==nonce||(!Object.hasOwn(h.tokens,kind)&&kind!=='missing')){response.writeHead(404);response.end();return}
  const url=h.fixture('url',{token:kind==='missing'?'malformed':h.tokens[kind]}).url
  response.writeHead(302,{'Location':url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});response.end()
})
let owner,ownerReady,failure
try{
  await new Promise(r=>launcher.listen(0,'127.0.0.1',r))
  let ready=false;const end=performance.now()+12000
  while(performance.now()<end){
    if(vite.exitCode!==null)break
    try{const response=await fetch('http://127.0.0.1:5173/src/services/api.js',{signal:AbortSignal.timeout(1000)});const source=await response.text();if(source.includes(h.bases[0].split('/index.php')[0])){ready=true;break}}catch{}
    await delay(40)
  }
  check(ready,'Owned activation Vue server ready')
  console.log(JSON.stringify({ready:true,launch:`http://127.0.0.1:${launcher.address().port}/${nonce}/`,frontend:'http://127.0.0.1:5173',database:h.env.DB_NAME}))
  for await(const line of createInterface({input:process.stdin})){
    const command=JSON.parse(line)
    if(command.action==='stop')break
    try{
      if(command.action==='reset')await h.reset()
      else if(command.action==='hold'){check(!owner,'Only one private holder');owner=h.holder();ownerReady=await deadline(owner.ready)}
      else if(command.action==='observe'){check(!!owner,'Private holder required');await h.waitLock(ownerReady.connection_id)}
      else if(command.action==='release'){await owner?.finish('commit');owner=undefined;ownerReady=undefined}
      else if(command.action==='login')await h.login(command.email||'hr1@activation.test','',command.expected||200,1)
      else if(command.action!=='inspect')throw new Error('Unknown private activation command')
      h.secretFree()
      console.log(JSON.stringify({ok:true,action:command.action,users:h.inspect().users.map(({id,status,token_cleared,expiry_cleared})=>({id,status,token_cleared,expiry_cleared}))}))
    }catch{console.log(JSON.stringify({ok:false,action:command.action}))}
  }
}catch(error){failure=error}
const failures=[]
try{await owner?.finish()}catch(error){failures.push(error)}
try{vite.kill();await deadline(closed,3000)}catch(error){vite.kill('SIGKILL');try{await deadline(closed,2000)}catch(last){failures.push(last)}failures.push(error)}
try{launcher.closeAllConnections();if(launcher.listening)await deadline(new Promise(r=>launcher.close(r)),2000)}catch(error){failures.push(error)}
try{await h.cleanup()}catch(error){failures.push(error)}
process.stdin.pause();process.stdin.unref?.()
if(failures.length)throw new AggregateError([...(failure?[failure]:[]),...failures],'Activation browser cleanup failed')
if(failure)throw failure
