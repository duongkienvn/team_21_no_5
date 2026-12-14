// Credentials received by this private transport stay in RAM; never assert/print secret-bearing objects.
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
export const check = (condition, label) => { if (!condition) throw new Error(label) }
export function deadline(promise, ms = 8000) {
  let timer
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Private reset operation timed out')), ms) })]).finally(() => clearTimeout(timer))
}
export async function resetHarness() {
  const php = process.env.PHP_BIN || 'php'
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/hr-reset-'))
  const env = { ...process.env, DB_NAME: 'hrm_hr_reset_test_' + randomBytes(6).toString('hex'), SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_USERNAME: 'fixture', SMTP_PASSWORD: 'fixture-only', SMTP_ENCRYPTION: 'tls', MAIL_FROM_ADDRESS: 'noreply@reset.test', SMTP_TIMEOUT: '2', RESET_PEER_NONCE: randomBytes(24).toString('hex') }
  const fixture = (mode, input = {}) => {
    try { return JSON.parse(execFileSync(php, ['tests/hr-password-reset-fixture.php', mode], { env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 10000, windowsHide: true, stdio: ['pipe','pipe','pipe'] })) }
    catch { throw new Error('Private reset fixture failed: ' + mode) }
  }
  const records = [], sockets = new Set(), servers = [], pending = new Set(), bases = []
  let mode = 'accept', fault = '', gate = false, log
  const peer = createServer(socket => {
    sockets.add(socket); socket.setTimeout(14000, () => socket.destroy()); socket.on('error', () => {}); socket.on('close', () => sockets.delete(socket))
    let buffer = ''
    socket.on('data', bytes => {
      buffer += bytes.toString()
      if (buffer.length > 16000) { socket.destroy(); return }
      if (!buffer.includes('\n')) return
      let record
      try { record = JSON.parse(buffer); buffer = '' } catch { socket.destroy(); return }
      if (record.auth !== env.RESET_PEER_NONCE || !record.recipient.endsWith('@reset.test')) { socket.destroy(); return }
      delete record.auth
      const outcome = { mode, fault }; let released = false
      record.release = () => { if (released) return; released = true; socket.end(JSON.stringify(outcome) + '\n') }
      records.push(record)
      if (!gate) record.release()
    })
  })
  const cleanup = async () => {
    const failures = []
    for (const record of records) record.release()
    await Promise.allSettled([...pending])
    for (const server of servers) {
      if (server.exitCode !== null || server.signalCode !== null) continue
      const closed = new Promise(r => server.once('close', r)); server.kill()
      try { await deadline(closed, 3000) } catch (error) { server.kill('SIGKILL'); try { await deadline(closed, 3000) } catch (last) { failures.push(last) } failures.push(error) }
    }
    for (const socket of sockets) socket.destroy()
    if (peer.listening) { try { await deadline(new Promise(r => peer.close(r)), 2000) } catch(error) { failures.push(error) } }
    if (log !== undefined) closeSync(log)
    for (const record of records) record.body = ''
    records.length = 0
    if (failures.length) throw new AggregateError(failures, 'Private reset cleanup failed')
  }
  try {
    fixture('create')
    await new Promise(r => peer.listen(0, '127.0.0.1', r)); env.RESET_PEER_PORT = String(peer.address().port)
    log = openSync(join(directory, 'http.log'), 'a')
    for (let n = 0; n < 3; n++) {
      const reservation = createServer(); await new Promise(r => reservation.listen(0, '127.0.0.1', r)); const port = reservation.address().port; await new Promise(r => reservation.close(r))
      servers.push(spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web', 'tests/hr-password-reset-router.php'], { env: { ...env, ...(n === 2 ? { SMTP_HOST: '' } : {}) }, stdio: ['ignore', log, log], windowsHide: true }))
      bases.push(`http://127.0.0.1:${port}/index.php?route=`)
    }
    for (const base of bases) {
      const end = performance.now() + 10000; let ready = false
      while (performance.now() < end) { try { const r = await fetch(base + 'health', { signal: AbortSignal.timeout(1000) }); await r.arrayBuffer(); if (r.status === 200) { ready = true; break } } catch {} await delay(40) }
      check(ready, 'Owned PHP server ready')
    }
  } catch (error) { try { await cleanup() } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Private reset setup and cleanup failed') } throw error }
  const client = (worker = 0) => ({ cookie: '', csrf: '', request(route = 'session', { method = 'GET', body, csrf = this.csrf, params = {} } = {}) {
    const work = (async () => {
      const response = await fetch(bases[worker] + route + '&' + new URLSearchParams(params), { method, signal: AbortSignal.timeout(18000), headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
      const cookie = response.headers.get('set-cookie'); if (cookie) this.cookie = cookie.split(';')[0]
      const payload = await response.json(); if (payload?.data?.csrf_token) this.csrf = payload.data.csrf_token
      return { status: response.status, payload }
    })(); pending.add(work); work.then(() => pending.delete(work), () => pending.delete(work)); return work
  }, reset(id, fields = {}, options = {}) { return this.request('admin-company-account-reset-password', { method: 'POST', body: { id, ...fields }, ...options }) } })
  const login = async (username = 'reset-admin', password = 'ResetFixture@123', worker = 0, company_code = '', expected = 200) => {
    const c = client(worker); await c.request(); const r = await c.request('login', { method: 'POST', body: { username, password, company_code } }); check(r.status === expected, 'Real login has expected outcome'); return c
  }
  const inspect = (password) => fixture('inspect', password === undefined ? {} : { password })
  const waitRecord = async (index = 0) => { const end = performance.now() + 7000; while (performance.now() < end) { if (records[index]) return records[index]; await delay(15) } throw new Error('Mail barrier not reached') }
  const waitLock = async (blocker, table, row) => {
    const end = performance.now() + 4000
    while (performance.now() < end) { const edge = fixture('waiting', { blocker }).waits.find(e => e.object_name === table && e.index_name === 'PRIMARY' && e.lock_data === String(row)); if (edge) return edge; await delay(20) }
    throw new Error('Required Performance Schema row lock edge not observed')
  }
  const holder = (kind) => {
    const child = spawn(php, ['tests/hr-password-reset-fixture.php', 'hold'], { env, stdio: ['pipe','pipe','pipe'], timeout: 16000, killSignal: 'SIGKILL', windowsHide: true })
    child.stderr.resume(); child.stdin.on('error', () => {}); let buffer = ''
    const closed = new Promise(r => child.once('close', code => r(code)))
    const ready = new Promise((accept, reject) => { child.on('error', () => reject(new Error('Private lock owner failed'))); child.once('close', () => reject(new Error('Private owner closed'))); child.stdout.on('data', bytes => { buffer += bytes; if(buffer.includes('\n')) { try { accept(JSON.parse(buffer.split('\n')[0])) } catch { reject(new Error('Invalid private barrier')) } } }) })
    ready.catch(() => {}); child.stdin.write(JSON.stringify({ kind }) + '\n')
    return { ready, async finish(commit = false) { child.stdin.end(commit ? 'commit\n' : 'rollback\n'); try { check(await deadline(closed, 3000) === 0, 'Private owner exited cleanly') } catch (error) { child.kill('SIGKILL'); await deadline(closed, 2000); throw error } } }
  }
  const reset = async () => { for (const r of records) r.release(); await Promise.allSettled([...pending]); for(const base of bases) { const r=await fetch(base+'health',{signal:AbortSignal.timeout(3000)});await r.arrayBuffer() } fixture('reset'); for(const r of records)r.body='';records.length=0;mode='accept';fault='';gate=false }
  const secretFree = () => {
    const persisted = readdirSync(directory).map(name => readFileSync(join(directory, name), 'utf8')).join('')
    for (const record of records) { const password = passwordFrom(record); check(!persisted.includes(password), 'No temporary credential in logs or sessions') }
  }
  return { env, directory, bases, fixture, records, client, login, inspect, waitRecord, waitLock, holder, reset, cleanup, secretFree, configure(options = {}) { mode = options.mode || 'accept'; fault = options.fault || ''; gate = options.gate || false } }
}
export function passwordFrom(record) {
  const match = record.body.match(/Mật khẩu mới: ([A-Za-z0-9]{10})\n/)
  check(!!match, 'Private mail contains the required credential format')
  return match[1]
}
