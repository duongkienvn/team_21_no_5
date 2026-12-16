import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { registrationHarness, freePort, bounded, mailToken } from './hr-registration-harness.mjs'

// Interactive acceptance launcher outside the app. No password, token or mail body is printed or stored.
const port = await freePort(), origin = `http://127.0.0.1:${port}`
const h = await registrationHarness({ frontendOrigin: origin })
const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: new URL('../final-frontend', import.meta.url), env: { ...process.env, VITE_API_BASE_URL: h.origins[0] }, stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true,
})
const frontendClosed = new Promise((resolve) => frontend.once('close', resolve))
let expired
const nonce = randomBytes(18).toString('hex')
const launcher = createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  if (request.url === `/${nonce}/activate` && h.records.length) {
    const token = mailToken(h.records.at(-1))
    response.writeHead(302, { Location: origin + '/activate?token=' + token }); response.end(); return
  }
  if (request.url === `/${nonce}/expired`) {
    expired ??= h.fixture('seed', { code: 'browser-expired', email: 'browser-expired@registration.test', age: 86401, expiry: 1500000000, avatar: true })
    response.writeHead(302, { Location: origin + '/activate?token=' + expired.token }); response.end(); return
  }
  response.writeHead(404); response.end()
})
launcher.listen(0, '127.0.0.1')
await new Promise((resolve) => launcher.once('listening', resolve))
let stopping
function stop() {
  return stopping ??= (async () => {
    const failures = []
    frontend.kill()
    try { await bounded(frontendClosed, 4000) } catch (error) { failures.push(error) }
    try { await bounded(new Promise((resolve) => launcher.close(resolve)), 3000) } catch (error) { failures.push(error) }
    try { await h.cleanup() } catch (error) { failures.push(error) }
    if (failures.length) throw new AggregateError(failures, 'Owned browser fixture cleanup failed')
  })()
}
try {
  const deadline = performance.now() + 8000
  let ready = false
  while (!ready && performance.now() < deadline) {
    try { const response = await fetch(origin, { signal: AbortSignal.timeout(1000) }); ready = response.ok; await response.arrayBuffer() } catch {}
    if (!ready) await delay(30)
  }
  if (!ready) throw new Error('Owned frontend did not start')
} catch {
  await stop()
  throw new Error('Owned registration browser startup failed')
}
console.log(JSON.stringify({ frontend: origin, activationLauncher: `http://127.0.0.1:${launcher.address().port}/${nonce}/`, api: h.origins[0] }))
const input = createInterface({ input: process.stdin })
input.on('line', async (line) => {
  try {
    const command = JSON.parse(line)
    if (command.action === 'stop') { await stop(); input.close() }
    else if (command.action === 'mail') { h.configure({ mode: command.mode === 'deny' ? 'deny' : 'accept' }); console.log('Mail mode updated') }
    else if (command.action === 'inspect') {
      const email = command.email || 'browser@registration.test'
      const account = h.fixture('account', { email, password: 'RegistrationFixture9' })
      console.log(JSON.stringify({ mails: h.records.length, account: account ? { status: account.status, password_valid: account.password_valid, code: account.code, token_cleared: account.token_cleared } : null }))
    }
  } catch { console.log('Private browser control failed'); process.exitCode = 1 }
})
input.on('close', () => { void stop() })
process.on('SIGINT', () => { void stop().then(() => process.exit()) })
