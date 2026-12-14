// Interactive local browser fixture. STDIN commands are trusted CLI control, never HTTP overrides.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resetHarness, check, passwordFrom, deadline } from './hr-password-reset-harness.mjs'
const h=await resetHarness()
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1'],{cwd:'final-frontend',env:{...process.env,VITE_API_BASE_URL:h.bases[0].split('/index.php')[0]},stdio:'ignore',windowsHide:true})
const closed=new Promise(r=>vite.once('close',r))
console.log(JSON.stringify({ready:true,frontend:'http://127.0.0.1:5173',backend:h.bases[0],database:h.env.DB_NAME}))
try{
  for await(const line of createInterface({input:process.stdin})){
    const command=JSON.parse(line)
    if(command.action==='stop')break
    let stage='command'
    try{
      if(command.action==='configure')h.configure(command)
      else if(command.action==='reset')await h.reset()
      else if(command.action==='release')for(const record of h.records)record.release()
      else if(command.action==='verify'){
        stage='memory-mail'
        const record=h.records.at(command.index??-1),password=passwordFrom(record),id=Number(record.recipient.match(/hr(\d+)@/)[1]),account=h.inspect(password).users.find(x=>x.id===id)
        stage='committed-hash'
        check(account.candidate&&!account.old&&account.pending===0,'Private credential matches committed state')
        stage='old-login';await h.login(record.recipient,'ResetFixture@123',1,'',401)
        stage='new-login';await h.login(record.recipient,password,1,'',account.status===1?200:403)
        stage='sensitive-scan';h.secretFree()
      }else if(command.action==='old-login')await h.login(command.email||'hr1@reset.test','ResetFixture@123',1)
      else if(command.action!=='inspect')throw new Error('Unknown private command')
      console.log(JSON.stringify({ok:true,action:command.action,mailAttempts:h.records.length,users:h.inspect().users.map(({id,status,pending,old})=>({id,status,pending,old}))}))
    }catch{console.log(JSON.stringify({ok:false,action:command.action,stage}))}
  }
}finally{
  try{
    vite.kill()
    try{await deadline(closed,3000)}catch(error){vite.kill('SIGKILL');await deadline(closed,2000);throw error}
  }finally{await h.cleanup();process.stdin.pause();process.stdin.unref?.()}
}
