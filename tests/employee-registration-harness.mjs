import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer as createTlsServer } from 'node:tls'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

export async function startRegistrationFixture(frontend = 'http://127.0.0.1:5173') {
  const php = process.env.PHP_BIN || 'php'
  const directory = mkdtempSync(join(tmpdir(), 'hrm-46-'))
  const web = join(directory, 'api', 'web')
  const avatars = join(web, 'avatar', 'employee')
  const mailFile = join(directory, 'mail.json')
  const key = join(directory, 'smtp.key')
  const cert = join(directory, 'smtp.pem')
  const opensslConfig = join(directory, 'openssl.cnf')
  const messages = []
  const sockets = new Set()
  const children = []
  let smtp, creating, delivery = 'accepted', onDeliver
  const env = {
    ...process.env,
    DB_HOST: '127.0.0.1',
    DB_PORT: process.env.DB_PORT || '3306',
    DB_USER: process.env.DB_USER || 'root',
    DB_PASSWORD: process.env.DB_PASSWORD || '',
    DB_NAME: 'hrm_login_test_' + randomBytes(6).toString('hex'),
    SESSION_SECURE: '0',
    CORS_ORIGINS: frontend,
    FRONTEND_PUBLIC_URL: frontend,
    SMTP_HOST: '127.0.0.1',
    SMTP_USERNAME: 'fixture',
    SMTP_PASSWORD: 'fixture-only',
    SMTP_ENCRYPTION: 'smtps',
    SMTP_TIMEOUT: '2',
    MAIL_FROM_ADDRESS: 'hrm@fixture.test',
  }
  delete env.PHP_CLI_SERVER_WORKERS

  function run(script, mode) {
    return execFileSync(php, [`tests/${script}.php`, mode], {
      env, encoding: 'utf8', timeout: 10000, windowsHide: true,
    })
  }
  const fixture = (mode) => run('employee-registration-fixture', mode)
  const inspect = () => JSON.parse(fixture('inspect'))

  async function close() {
    try {
      for (const { child } of children) {
        if (child.exitCode === null && child.signalCode === null) child.kill()
      }
      await Promise.allSettled(children.map(({ closed }) => closed))
      if (smtp?.listening) {
        for (const socket of sockets) socket.destroy()
        await new Promise((done) => smtp.close(done))
      }
      if (creating) fixture('drop')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }

  async function serve(noMailConfig = false) {
    const reservation = createServer().listen(0, '127.0.0.1')
    await once(reservation, 'listening')
    const port = reservation.address().port
    await new Promise((done) => reservation.close(done))
    const child = spawn(php, [
      '-d', `session.save_path=${directory}`, '-d', `openssl.cafile=${cert}`,
      '-d', 'upload_max_filesize=2M', '-d', 'post_max_size=4M',
      '-S', `127.0.0.1:${port}`, '-t', web,
    ], { env: { ...env, ...(noMailConfig ? { FRONTEND_PUBLIC_URL: '' } : {}) }, stdio: 'ignore', windowsHide: true })
    const closed = once(child, 'close')
    closed.catch(() => {})
    children.push({ child, closed })
    const base = `http://127.0.0.1:${port}`
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        if ((await fetch(base + '/index.php?route=health', { signal: AbortSignal.timeout(300) })).ok) return base
      } catch { /* Wait for the isolated server to listen. */ }
      await delay(30)
    }
    throw new Error('Registration API did not become healthy.')
  }

  try {
    writeFileSync(opensslConfig, '[req]\ndistinguished_name=dn\n[dn]\n')
    execFileSync(process.env.OPENSSL_BIN || 'openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
      '-config', opensslConfig,
      '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert,
    ], { timeout: 7000, stdio: 'ignore', windowsHide: true })
    smtp = createTlsServer({ key: readFileSync(key), cert: readFileSync(cert) }, (socket) => {
      socket.setEncoding('utf8')
      socket.setTimeout(5000, () => socket.destroy())
      socket.on('error', () => socket.destroy())
      socket.write('220 hrm fixture\r\n')
      let buffer = '', auth = 0, receiving = false, recipient, body = []
      socket.on('data', (chunk) => {
        buffer += chunk
        for (let newline; (newline = buffer.indexOf('\r\n')) >= 0;) {
          const line = buffer.slice(0, newline)
          buffer = buffer.slice(newline + 2)
          if (receiving) {
            if (line !== '.') {
              body.push(line.startsWith('..') ? line.slice(1) : line)
              continue
            }
            receiving = false
            const outcome = delivery
            const record = { recipient, raw: body.join('\r\n'), accepted: outcome !== 'rejected' }
            messages.push(record)
            Promise.resolve().then(() => {
              assert.match(recipient, /@[^@]+\.test$/)
              return onDeliver?.(record)
            }).then(() => {
              writeFileSync(mailFile, JSON.stringify(messages), { mode: 0o600 })
              if (outcome === 'unacknowledged') socket.end()
              else socket.write(outcome === 'rejected' ? '550 Fixture rejection\r\n' : '250 Stored by fixture\r\n')
            }).catch(() => socket.end('451 Fixture inspection failed\r\n'))
          } else if (line.startsWith('EHLO ')) socket.write('250-hrm fixture\r\n250 AUTH LOGIN\r\n')
          else if (line === 'AUTH LOGIN') { auth = 1; socket.write('334 VXNlcm5hbWU6\r\n') }
          else if (auth === 1) { auth = 2; socket.write('334 UGFzc3dvcmQ6\r\n') }
          else if (auth === 2) { auth = 0; socket.write('235 Accepted\r\n') }
          else if (line.startsWith('MAIL FROM:')) socket.write('250 Accepted\r\n')
          else if (line.startsWith('RCPT TO:')) {
            recipient = /^RCPT TO:<([^>]+)>/.exec(line)?.[1]
            socket.write(/@[^@]+\.test$/.test(recipient) ? '250 Accepted\r\n' : '550 Fixture addresses only\r\n')
          } else if (line === 'DATA') { body = []; receiving = true; socket.write('354 Send data\r\n') }
          else if (line === 'QUIT') socket.end('221 Bye\r\n')
          else socket.write('500 Unexpected command\r\n')
        }
      })
    })
    smtp.on('connection', (socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
    })
    smtp.listen(0, '127.0.0.1')
    await once(smtp, 'listening')
    env.SMTP_PORT = String(smtp.address().port)

    creating = true
    run('login-fixture', 'create')
    fixture('seed')
    mkdirSync(avatars, { recursive: true })
    cpSync('final-api/app', join(directory, 'api', 'app'), { recursive: true })
    cpSync('final-api/vendor', join(directory, 'api', 'vendor'), { recursive: true })
    cpSync('final-api/web/index.php', join(web, 'index.php'))
    const base = await serve()

    async function holdCompany(companyId) {
      const child = spawn(php, ['tests/employee-registration-fixture.php', 'hold-company', String(companyId)], {
        env, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], timeout: 10000,
      })
      child.stdin.on('error', () => {})
      const closed = once(child, 'close')
      closed.catch(() => {})
      children.push({ child, closed })
      const [ready] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
      assert.equal(ready.toString().trim(), 'ready')
      return async () => {
        child.stdin.end('commit\n')
        assert.equal((await closed)[0], 0)
      }
    }

    return {
      base, avatars, mailFile, messages, inspect, fixture, run, serve, close, holdCompany,
      reject() { delivery = 'rejected' },
      dropAcknowledgement() { delivery = 'unacknowledged' },
      acceptMail() { delivery = 'accepted' },
      observeDelivery(observer) { onDeliver = observer },
    }
  } catch (error) {
    await close()
    throw error
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const fixture = await startRegistrationFixture(process.argv[2])
  console.log(JSON.stringify({ api: fixture.base, mailFile: fixture.mailFile }))
  try {
    process.stdin.resume()
    await Promise.race([once(process.stdin, 'end'), once(process, 'SIGINT'), once(process, 'SIGTERM')])
  } finally {
    await fixture.close()
  }
}
