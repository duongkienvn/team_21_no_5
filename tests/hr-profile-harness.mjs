import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function profileDeadline(promise, milliseconds = 5000) {
  let timer
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Private profile cleanup deadline exceeded.')), milliseconds)
    })])
  } finally { clearTimeout(timer) }
}

export async function profileHarness(frontend = 'http://127.0.0.1:5173', { setup, router } = {}) {
  const php = process.env.PHP_BIN || 'php'
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/hr-profile-'))
  const root = join(directory, 'api'), avatars = join(root, 'web', 'avatar')
  const env = { ...process.env, DB_HOST: '127.0.0.1', DB_NAME: 'hrm_login_test_' + randomBytes(6).toString('hex'),
    SESSION_SECURE: '0', SMTP_HOST: '', CORS_ORIGINS: frontend }
  delete env.PHP_CLI_SERVER_WORKERS
  const children = [], pending = new Set()
  let created = false, cleaned = false, logs = ''
  const run = (mode, input = {}) => execFileSync(php, ['tests/hr-profile-fixture.php', mode], {
    env, input: JSON.stringify(input) + '\n', encoding: 'utf8', timeout: 15000, windowsHide: true,
  })
  async function cleanup() {
    if (cleaned) return
    cleaned = true
    const failures = []
    try { await profileDeadline(Promise.allSettled([...pending]), 18000) } catch (error) { failures.push(error) }
    for (const { child } of children) if (child.exitCode === null) child.kill()
    try { await profileDeadline(Promise.all(children.map(({ closed }) => closed))) }
    catch (error) {
      failures.push(error)
      for (const { child } of children) if (child.exitCode === null) child.kill('SIGKILL')
      try { await profileDeadline(Promise.allSettled(children.map(({ closed }) => closed))) } catch (error) { failures.push(error) }
    }
    if (created) { try { run('drop') } catch (error) { failures.push(error) } }
    // directory is the fixed absolute mkdtemp result under this workspace's .local.
    try { rmSync(directory, { force: true, recursive: true }) } catch (error) { failures.push(error) }
    if (failures.length) throw new AggregateError(failures, 'Private profile cleanup failed')
  }
  async function serve(fault = '') {
    const socket = createServer().listen(0, '127.0.0.1')
    await once(socket, 'listening')
    const port = socket.address().port
    await new Promise((r) => socket.close(r))
    const child = spawn(php, ['-d', `session.save_path=${directory}`, '-d', 'display_errors=0',
      '-d', 'upload_max_filesize=2500K', '-d', 'post_max_size=3M', '-S', `127.0.0.1:${port}`, '-t', join(root, 'web'), ...(router ? [router] : [])], {
      env: { ...env, PROFILE_TEST_FAULT: fault, PROFILE_API_ROOT: root }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const closed = once(child, 'close'); closed.catch(() => {})
    children.push({ child, closed })
    child.stdout.on('data', (v) => { logs += v }); child.stderr.on('data', (v) => { logs += v })
    const base = `http://127.0.0.1:${port}`
    const deadline = performance.now() + 8000
    while (performance.now() < deadline) {
      try { if ((await fetch(base + '/index.php?route=health', { signal: AbortSignal.timeout(500) })).ok) return base } catch {}
      await delay(30)
    }
    throw new Error('Private profile API did not start.')
  }
  function client(base) {
    let cookie = '', csrf = ''
    const call = async (route, body, options = {}) => {
      const request = (async () => {
        const multipart = body instanceof FormData
        const response = await fetch(base + '/index.php?route=' + route, {
          method: options.method || (body === undefined ? 'GET' : 'POST'),
          signal: AbortSignal.timeout(16000), headers: {
            ...(cookie && { Cookie: cookie }), ...(csrf && { 'X-CSRF-Token': csrf }),
            ...(body !== undefined && !multipart && { 'Content-Type': 'application/json' }), ...options.headers,
          }, body: options.raw || multipart ? body : JSON.stringify(body),
        })
        cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
        const payload = await response.json()
        assert.equal(payload.code, response.status)
        assert.match(response.headers.get('cache-control'), /no-store/)
        csrf = payload.data?.csrf_token ?? csrf
        return payload
      })()
      pending.add(request)
      try { return await request } finally { pending.delete(request) }
    }
    call.sessionId = () => cookie.split('=')[1]
    return call
  }
  async function login(base, username = 'hr@technova.test', company_code = '') {
    const call = client(base)
    await call('session')
    assert.equal((await call('login', { username, company_code, password: 'Demo@123' })).code, 200)
    return call
  }
  async function holder() {
    const child = spawn(php, ['tests/hr-profile-fixture.php', 'hold'], { env, windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'], timeout: 14000 })
    child.stdin.on('error', () => {}); child.stderr.resume()
    const closed = once(child, 'close'); closed.catch(() => {})
    children.push({ child, closed })
    child.stdin.write('{}\n')
    const [bytes] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
    const owner = Number(bytes.toString().trim()); assert.ok(owner > 0)
    const release = async (action = 'commit') => { child.stdin.end(action + '\n'); assert.equal((await closed)[0], 0) }
    release.wait = async (count = 1) => {
      const deadline = performance.now() + 6000
      while (performance.now() < deadline) {
        if (JSON.parse(run('waiting', { owner })).count >= count) return
        await delay(30)
      }
      throw new Error('Expected profile user-row lock wait was not observed.')
    }
    return release
  }
  try {
    created = true
    execFileSync(php, ['tests/login-fixture.php', 'create'], { env, stdio: 'pipe', timeout: 15000, windowsHide: true })
    mkdirSync(join(avatars, 'employee'), { recursive: true })
    cpSync('final-api/app', join(root, 'app'), { recursive: true })
    cpSync('final-api/web/index.php', join(root, 'web', 'index.php'))
    const dbPath = join(root, 'app', 'common', 'db.php')
    const dbSource = readFileSync(dbPath, 'utf8')
    assert.ok(dbSource.includes('new PDO('))
    writeFileSync(dbPath, dbSource.replace('new PDO(', 'new ProfileFaultPDO(') + '\n' + readFileSync('tests/hr-profile-faults.php', 'utf8').replace('<?php\ndeclare(strict_types=1);', ''))
    if (setup) await setup({ root, directory, env })
    const base = await serve()
    return { base, avatars, root, directory, env, run, serve, client, login, holder, cleanup, logs: () => logs }
  } catch (error) { await cleanup(); throw error }
}

export function profileForm(name, bytes, filename = 'avatar.png') {
  const body = new FormData()
  body.append('name', name)
  if (bytes) body.append('avatar', new Blob([bytes]), filename)
  return body
}
