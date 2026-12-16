import { spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdirSync, mkdtempSync, cpSync, openSync, closeSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export const check = (condition, label) => { if (!condition) throw new Error(label) }
export async function bounded(promise, ms = 15000) {
  let timer
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Owned registration operation timed out')), ms) })]) }
  finally { clearTimeout(timer) }
}
export async function freePort() {
  const socket = createServer(); socket.listen(0, '127.0.0.1'); await once(socket, 'listening')
  const port = socket.address().port; await new Promise((r) => socket.close(r)); return port
}
export async function registrationHarness({ frontendOrigin = 'http://127.0.0.1:5173' } = {}) {
  const php = process.env.PHP_BIN || 'php'
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/hr-registration-'))
  const root = join(directory, 'api'), avatars = join(root, 'web', 'avatar')
  mkdirSync(join(avatars, 'employee'), { recursive: true })
  cpSync('final-api/app', join(root, 'app'), { recursive: true })
  cpSync('final-api/web/index.php', join(root, 'web', 'index.php'))
  cpSync('final-api/vendor', join(root, 'vendor'), { recursive: true })
  const env = { ...process.env, DB_NAME: 'hrm_registration_test_' + randomBytes(6).toString('hex'),
    REGISTRATION_API_ROOT: root, REGISTRATION_TEST_CLOCK: '1800000000', SESSION_SECURE: '0',
    REGISTRATION_PEER_NONCE: randomBytes(24).toString('hex'),
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_USERNAME: 'fixture', SMTP_PASSWORD: 'fixture-only',
    SMTP_ENCRYPTION: 'tls', SMTP_TIMEOUT: '2', MAIL_FROM_ADDRESS: 'noreply@registration.test',
    FRONTEND_PUBLIC_URL: frontendOrigin, CORS_ORIGINS: frontendOrigin }
  delete env.PHP_CLI_SERVER_WORKERS
  const fixture = (mode, input = {}) => {
    try { return JSON.parse(execFileSync(php, ['tests/hr-registration-fixture.php', mode], {
      env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 12000, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    })) } catch (error) {
      const diagnostic = String(error.stderr || '').match(/Private registration fixture failed \([A-Za-z]+, code [0-9]+\)/)?.[0] || error.code || 'unknown'
      throw new Error('Private registration fixture failed: ' + mode + ' (' + diagnostic + ')')
    }
  }
  const servers = [], sockets = new Set(), pending = new Set(), records = [], origins = [], logs = []
  let outcome = { mode: 'accept', fault: '' }, gate = false, created = false, cleaned = false
  const peer = createServer((socket) => {
    sockets.add(socket); socket.setTimeout(14000, () => socket.destroy()); socket.on('error', () => {})
    socket.on('close', () => sockets.delete(socket)); let buffer = ''
    socket.on('data', (bytes) => {
      buffer += bytes.toString()
      if (buffer.length > 24000) { socket.destroy(); return }
      if (!buffer.includes('\n')) return
      let record
      try { record = JSON.parse(buffer); buffer = '' } catch { socket.destroy(); return }
      if (record.auth !== env.REGISTRATION_PEER_NONCE || !record.recipient.toLowerCase().endsWith('@registration.test')) { socket.destroy(); return }
      delete record.auth
      const reply = { ...outcome }; let released = false
      record.release = () => { if (!released) { released = true; socket.end(JSON.stringify(reply) + '\n') } }
      records.push(record)
      if (!gate) record.release()
    })
  })
  async function cleanup() {
    if (cleaned) return
    cleaned = true
    const failures = []
    for (const record of records) record.release()
    try { await bounded(Promise.allSettled([...pending]), 20000) } catch (error) { failures.push(error) }
    for (const { child, closed } of servers) {
      if (child.exitCode === null && child.signalCode === null) child.kill()
      try { await bounded(closed, 4000) } catch (error) { child.kill('SIGKILL'); failures.push(error) }
    }
    for (const socket of sockets) socket.destroy()
    if (peer.listening) { try { await bounded(new Promise((r) => peer.close(r)), 3000) } catch (error) { failures.push(error) } }
    for (const fd of logs) closeSync(fd)
    for (const record of records) record.body = ''
    records.length = 0
    if (created) { try { fixture('drop') } catch (error) { failures.push(error) } }
    try { rmSync(directory, { recursive: true, force: true }) } catch (error) { failures.push(error) }
    if (failures.length) throw new AggregateError(failures, 'Owned registration cleanup failed')
  }
  try {
    created = true; fixture('create')
    peer.listen(0, '127.0.0.1'); await once(peer, 'listening'); env.REGISTRATION_PEER_PORT = String(peer.address().port)
    for (let worker = 0; worker < 5; worker++) {
      const port = await freePort(); origins.push(`http://127.0.0.1:${port}`)
      const sessions = join(directory, 'sessions-' + worker); mkdirSync(sessions)
      const fd = openSync(join(directory, `worker-${worker}.log`), 'a'); logs.push(fd)
      const args = ['-d', `session.save_path=${sessions}`, '-d', 'display_errors=0', '-d', 'upload_max_filesize=2500K', '-d', 'post_max_size=4M',
        '-S', `127.0.0.1:${port}`, '-t', join(root, 'web')]
      if (worker !== 4) args.push('tests/hr-registration-router.php')
      const child = spawn(php, args, { env: { ...env, ...([2, 4].includes(worker) ? { SMTP_HOST: '' } : {}), REGISTRATION_COLLISION: worker === 3 ? '1' : '0' },
        stdio: ['ignore', fd, fd], windowsHide: true })
      const closed = once(child, 'close'); closed.catch(() => {}); servers.push({ child, closed })
      let ready = false; const deadline = performance.now() + 8000
      while (!ready && performance.now() < deadline) {
        try { const response = await fetch(origins[worker] + '/index.php?route=health', { signal: AbortSignal.timeout(1000) }); ready = response.status === 200; await response.arrayBuffer() } catch {}
        if (!ready) await delay(30)
      }
      check(ready, 'Owned registration PHP server ready')
    }
  } catch (error) { try { await cleanup() } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Registration startup failed') } throw error }
  const client = (worker = 0) => {
    let cookie = '', csrf = ''
    return async (route = 'hr-register', { method = 'GET', body, raw, headers = {}, token, params = {} } = {}) => {
      const request = (async () => {
        const form = body instanceof FormData
        const response = await fetch(origins[worker] + '/index.php?' + new URLSearchParams({ route, ...params }), {
          method, signal: AbortSignal.timeout(18000),
          headers: { ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
            ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}), ...headers,
            ...(token !== undefined ? { 'X-CSRF-Token': token } : {}) },
          body: body === undefined || form || raw ? body : JSON.stringify(body),
        })
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        let payload
        try { payload = await response.json() } catch { throw new Error('Registration endpoint returned non-JSON') }
        csrf = payload.data?.csrf_token ?? csrf
        return { status: response.status, payload, headers: response.headers }
      })()
      pending.add(request); request.then(() => pending.delete(request), () => pending.delete(request)); return request
    }
  }
  async function anonymous(worker = 0) { const call = client(worker); const response = await call(); check(response.status === 200, 'Public registration bootstrap'); return call }
  async function waitRecord(index = 0) {
    const deadline = performance.now() + 7000
    while (performance.now() < deadline) { if (records[index]) return records[index]; await delay(20) }
    throw new Error('Private registration mail barrier not reached')
  }
  async function waitLock(owner, table, index, row) {
    const deadline = performance.now() + 4000
    const observed = new Set()
    while (performance.now() < deadline) {
      const edges = fixture('waiting', { owner })
      for (const edge of edges) observed.add(edge.object_name + '/' + edge.index_name)
      const edge = edges.find((entry) => entry.object_name === table && entry.index_name === index && (row === undefined || entry.lock_data === String(row)))
      if (edge) return edge
      await delay(20)
    }
    throw new Error(`Owned registration lock wait not observed: ${table}/${index}; observed ${[...observed].join(',')}`)
  }
  function holder(id, kind) {
    const child = spawn(php, ['tests/hr-registration-fixture.php', 'hold'], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 16000 })
    child.stderr.resume(); child.stdin.on('error', () => {})
    const closed = once(child, 'close'); closed.catch(() => {})
    child.stdin.write(JSON.stringify({ id, kind }) + '\n')
    let finished = false
    return { ready: bounded(once(child.stdout, 'data').then(([data]) => JSON.parse(data.toString())), 4000),
      async finish(commit = false) { if (finished) return; finished = true; child.stdin.end(commit ? 'commit\n' : 'rollback\n'); try { check((await bounded(closed, 4000))[0] === 0, 'Owned registration lock holder closed') } catch (error) { child.kill(); await closed; throw error } } }
  }
  function secretFree(secrets) {
    const logText = readdirSync(directory).filter((name) => name.endsWith('.log')).map((name) => readFileSync(join(directory, name), 'utf8')).join('')
    for (const secret of secrets) check(!logText.includes(secret), 'No registration secret in PHP logs')
  }
  return { env, root, directory, avatars, origins, records, fixture, client, anonymous, waitRecord, waitLock, holder, cleanup, secretFree,
    configure({ mode = 'accept', fault = '', hold = false } = {}) { outcome = { mode, fault }; gate = hold } }
}

export function registrationForm(fields, file) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.append(key, value)
  if (file) form.append('avatar', new Blob([file.bytes], { type: file.type || 'application/octet-stream' }), file.name)
  return form
}
export function mailToken(record) {
  const match = record.body.match(/https?:\/\/[^\s]+\/activate\?token=([a-f0-9]{64})/)
  check(!!match, 'Prepared activation link has the No4 token format')
  return match[1]
}
