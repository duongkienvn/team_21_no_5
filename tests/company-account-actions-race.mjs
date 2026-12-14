// Owned CLI processes and live Performance Schema edges, following the corrected No13 race pattern.
import { spawn, execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const fixture='tests/company-account-actions-fixture.php'
export function actionDeadline(promise, ms, message='Owned account fixture timed out') {
  let timer
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms)})]).finally(()=>clearTimeout(timer))
}
export function actionChild(php,env,mode,input={}) {
  const child=spawn(php,[fixture,mode],{env,stdio:['pipe','pipe','pipe'],windowsHide:true,timeout:20000,killSignal:'SIGKILL'})
  let exit=null, buffer='', readySeen=false, resultSeen=false
  const closed=new Promise(resolve=>child.once('close',(code,signal)=>{exit={code,signal};resolve(exit)}))
  child.stdin.on('error',()=>{});child.stderr.resume()
  let acceptReady,rejectReady,acceptResult,rejectResult
  const ready=new Promise((a,b)=>{acceptReady=a;rejectReady=b})
  const result=new Promise((a,b)=>{acceptResult=a;rejectResult=b})
  // Handlers attach before readiness can reject, even when a caller is awaiting another barrier.
  ready.catch(()=>{});result.catch(()=>{})
  child.on('error',()=>{rejectReady(new Error('Owned fixture failed'));rejectResult(new Error('Owned fixture failed'))})
  child.on('close',()=>{if(!readySeen)rejectReady(new Error('Fixture exited before readiness'));if(!resultSeen)rejectResult(new Error('Fixture exited without insert result'))})
  child.stdout.on('data',data=>{
    buffer+=data.toString()
    if(buffer.length>8192){rejectReady(new Error('Invalid fixture output'));return}
    while(buffer.includes('\n')){
      const end=buffer.indexOf('\n'),line=buffer.slice(0,end);buffer=buffer.slice(end+1)
      try {
        const value=JSON.parse(line)
        if(value.ready===true&&Number.isInteger(value.connection_id)){readySeen=true;acceptReady(value)}
        else if(typeof value.inserted==='boolean'){resultSeen=true;acceptResult(value)}
      } catch {rejectReady(new Error('Invalid fixture response'));rejectResult(new Error('Invalid fixture response'))}
    }
  })
  child.stdin.write(JSON.stringify(input)+'\n')
  if(mode==='insert')child.stdin.end()
  return {ready,result,get exited(){return exit},async finish(commit=false){
    if(mode==='hold'&&!child.stdin.destroyed)child.stdin.end(commit?'commit\n':'rollback\n')
    let outcome
    try {outcome=await actionDeadline(closed,5000)} catch(error){child.kill('SIGKILL');await actionDeadline(closed,2000);throw error}
    if(outcome.code!==0)throw new Error('Owned fixture exited unexpectedly')
  }}
}
export async function actionWait(php,env,{blocker,requester,table,row,pending}) {
  const end=performance.now()+5000
  while(performance.now()<end){
    const result=await new Promise((accept,reject)=>{
      const child=execFile(php,[fixture,'waiting'],{env,timeout:3000,killSignal:'SIGKILL',windowsHide:true,maxBuffer:8192},(error,stdout)=>{
        if(error){reject(new Error('Lock observer failed'));return}
        try{accept(JSON.parse(stdout))}catch{reject(new Error('Invalid lock edge'))}
      })
      child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({blocker,requester})+'\n')
    })
    const edge=result.waits.find(edge=>(!table||edge.object_name===table)&&(!row||(edge.index_name==='PRIMARY'&&edge.lock_data===String(row))))
    if(edge)return {...edge,requester:Number(edge.requester)}
    if(pending?.done)throw new Error('Operation finished before the required lock edge')
    await delay(25)
  }
  throw new Error('Required live lock edge not observed')
}
/** Always release/rollback owned transactions and drain HTTP, keeping the original assertion first. */
export async function actionRace({php,env,kind,operation,settle,blocked}) {
  const owner=actionChild(php,env,'hold',{kind})
  let work, failure, commit=false, outcome
  const cleanups=[]
  try {
    const ready=await actionDeadline(owner.ready,4000)
    const state={done:false}
    work=Promise.resolve().then(operation).then(value=>{state.done=true;outcome={value}},error=>{state.done=true;outcome={error}})
    const edge=await actionWait(php,env,{blocker:ready.connection_id,table:kind==='employee'?'companies':'departments',row:kind==='employee'?17:181,pending:state})
    await blocked?.(edge)
    commit=true
  } catch(error){failure=error}
  try{await owner.finish(commit)}catch(error){cleanups.push(error)}
  if(work){try{await actionDeadline(work,16000);failure??=outcome.error}catch(error){cleanups.push(error)}}
  try{await settle()}catch(error){cleanups.push(error)}
  if(cleanups.length)throw new AggregateError([...(failure?[failure]:[]),...cleanups],'Account race cleanup failed')
  if(failure)throw failure
  return outcome.value
}
