import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const deliver = async (port) => {
  const result = await run(process.env.PHP_BIN || 'php', ['-r',
    "require 'final-api/app/common/mail.php'; echo json_encode(mail_send('test@example.test', 'SMTP test', 'private-body private-token'));",
  ], {
    env: { ...process.env, SMTP_HOST: '127.0.0.1', SMTP_PORT: String(port), SMTP_ENCRYPTION: 'tls',
      SMTP_USERNAME: 'test-user', SMTP_PASSWORD: 'private-password', MAIL_FROM_ADDRESS: 'sender@example.test',
      MAIL_FROM_NAME: 'Test', SMTP_TIMEOUT: '1' },
    timeout: 10000,
  })
  assert.deepEqual(JSON.parse(result.stdout), { success: false, error: 'transport' })
  assert.doesNotMatch(result.stdout + result.stderr, /private-password|private-body|private-token|test-user|Stack trace/i)
  return result
}

async function peer(t, onConnection) {
  const sockets = new Set()
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.once('close', () => sockets.delete(socket))
    onConnection(socket)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { for (const socket of sockets) socket.destroy(); server.close() })
  return server
}

test('real SMTP connection failure is safe', async (t) => {
  const server = await peer(t, () => {})
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  await deliver(port)
})

test('real SMTP read timeout is bounded and never retries', async (t) => {
  let attempts = 0
  const server = await peer(t, () => { attempts++ }) // Accept TCP but never greet.
  const start = performance.now()
  await deliver(server.address().port)
  const elapsed = performance.now() - start
  assert.ok(elapsed >= 800 && elapsed < 6000, `bounded read timeout: ${elapsed}ms`)
  assert.equal(attempts, 1)
})

test('STARTTLS rejection prevents plaintext authentication and message delivery', async (t) => {
  const commands = []
  let attempts = 0
  const server = await peer(t, (socket) => {
    attempts++
    socket.write('220 localhost SMTP test\r\n')
    let pending = ''
    socket.on('data', (data) => {
      pending += data.toString()
      while (pending.includes('\r\n')) {
        const end = pending.indexOf('\r\n')
        const line = pending.slice(0, end)
        pending = pending.slice(end + 2)
        commands.push(line)
        if (line.startsWith('EHLO')) socket.write('250-localhost\r\n250 STARTTLS\r\n')
        else if (line === 'STARTTLS') socket.write('454 TLS unavailable\r\n')
        else if (line === 'QUIT') socket.end('221 Bye\r\n')
      }
    })
  })
  await deliver(server.address().port)
  assert.ok(commands.includes('STARTTLS'))
  assert.ok(!commands.some((line) => /^(AUTH|MAIL|RCPT|DATA)/.test(line)))
  assert.equal(attempts, 1)
})
