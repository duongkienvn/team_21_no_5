import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const { chromium } = createRequire(import.meta.url)('playwright')
const php = process.env.PHP_BIN || 'php'
const env = { ...process.env, DB_NAME: 'hrm_employee_attendance_test_'+randomBytes(6).toString('hex'),
  SMTP_HOST:'', CORS_ORIGINS:'http://127.0.0.1:5196', VITE_API_BASE_URL:'http://127.0.0.1:8196' }
const fixture = operation => execFileSync(php,['tests/employee-attendance-fixture.php',operation],{env,timeout:20000})
const dir=mkdtempSync(join(tmpdir(),'grid-'))
const workers=[]
async function start(command,args,url,cwd='.') {
  const child=spawn(command,args,{cwd,env,stdio:'ignore'})
  workers.push({child,closed:once(child,'close')})
  for(let i=0;i<80 && child.exitCode===null;i++){
    await delay(100)
    if(await fetch(url,{signal:AbortSignal.timeout(1000)}).then(r=>r.ok,()=>false)){
      assert.equal(child.exitCode,null)
      return
    }
  }
  throw Error('Cannot start '+url)
}
let browser
try{
  fixture('create')
  fixture('grid')
  await start(php,['-d','session.save_path='+dir,'-S','127.0.0.1:8196','-t','final-api/web'],env.VITE_API_BASE_URL+'/index.php?route=health')
  await start(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5196','--strictPort'],env.CORS_ORIGINS,'final-frontend')
  browser=await chromium.launch()
  for(const width of [1440,390]){
    const login=async(employee=false)=>{
      const page=await browser.newPage({viewport:{width,height:860}})
      page.setDefaultTimeout(7000)
      await page.goto(env.CORS_ORIGINS+'/login')
      if(employee) await page.fill('#login-company_code','technova')
      await page.fill('#login-username',employee?'employee01@example.test':'hr@technova.test')
      await page.fill('#login-password','Demo@123')
      await page.click('.login-submit')
      await page.waitForURL('**/home')
      return page
    }
    const page=await login()
    await page.goto(env.CORS_ORIGINS+'/hr/attendance')
    await page.locator('.attendance tbody th').first().waitFor()
    await page.fill('#attendance-month','2024-02')
    await page.click('.attendance [type=submit]')
    await page.locator('.attendance h2').filter({hasText:'2024-02'}).waitFor()
    await page.click('[aria-label="Trang sau"]')
    await page.locator('.page-number').filter({hasText:'2'}).waitFor()
    await page.selectOption('#department','1')
    await page.fill('#keyword','NV0001')
    await page.route('**/*route=attendance-grid',r=>r.abort(),{times:1})
    await page.click('.attendance [type=submit]')
    await page.getByText('Thử lại',{exact:true}).click()
    const cell=page.locator('[title^="NV0001 · 2024-02-02"]')
    await cell.focus()
    assert.match(await page.innerText('.tip'),/08:46:00/)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.close()
    console.log('PASS',width)
  }
}finally{
  await browser?.close()
  for(const {child,closed} of workers){
    if(child.exitCode===null) child.kill('SIGKILL')
    await closed
  }
  rmSync(dir,{recursive:true,force:true})
  fixture('drop')
}
