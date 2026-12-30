import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { registrationHarness, bounded } from './hr-registration-harness.mjs'

export async function inactiveUsersHarness() {
  const h = await registrationHarness()
  const php = process.env.PHP_BIN || 'php'
  const batch = join(h.root, 'batch'), script = join(batch, 'delete_inactive_users.php')
  cpSync('final-api/batch', batch, { recursive: true, filter: (path) => !path.includes('batch/log') && !path.includes('batch\\log') })
  const log = join(batch, 'log', 'delete_inactive_users.log')
  const dbPath = join(h.root, 'app', 'common', 'db.php')
  writeFileSync(dbPath, readFileSync(dbPath, 'utf8').replace('new PDO(', 'new InactiveBatchFixturePDO(')
    + '\n' + readFileSync('tests/inactive-users-pdo.php', 'utf8').replace('<?php\ndeclare(strict_types=1);', ''))
  const children = []
  function run(mode, input = {}) {
    return execFileSync(php, [resolve('tests/inactive-users-fixture.php'), mode], {
      env: h.env, input: JSON.stringify(input) + '\n', encoding: 'utf8', windowsHide: true, timeout: 15000,
    })
  }
  function start(mode = '', { cwd = h.directory, args = [], phpArgs = [], env = {} } = {}) {
    const child = spawn(php, [...phpArgs, script, ...args], { cwd, env: { ...h.env, BATCH_TEST_MODE: mode, ...env },
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    child.stdin.on('error', () => {})
    let stdout = '', stderr = '', barrierResolve
    const barrier = new Promise((r) => { barrierResolve = r })
    child.stdout.on('data', (bytes) => {
      stdout += bytes
      const line = stdout.split('\n')[0]
      if (line.startsWith('{')) { try { barrierResolve(JSON.parse(line)) } catch {} }
    })
    child.stderr.on('data', (bytes) => { stderr += bytes })
    const closed = once(child, 'close'); closed.catch(() => {})
    const result = bounded(closed, 16000).then(([code]) => ({ code, stdout, stderr }))
    result.catch(() => {})
    children.push({ child, closed })
    return { child, result, barrier: () => bounded(barrier, 5000), release: () => child.stdin.end('continue\n') }
  }
  async function waitLock(owner, table = 'users') {
    const deadline = performance.now() + 4000
    while (performance.now() < deadline) {
      const edges = h.fixture('waiting', { owner })
      if (edges.some((edge) => edge.object_name === table)) return
      await delay(25)
    }
    throw new Error('Private batch lock waiter was not observed.')
  }
  async function cleanup() {
    for (const { child } of children) if (child.exitCode === null && child.signalCode === null) child.kill()
    const results = await Promise.allSettled(children.map(({ closed }) => bounded(closed, 4000)))
    try { await h.cleanup() }
    finally { for (const result of results) assert.equal(result.status, 'fulfilled', 'private batch process closed') }
  }
  return { ...h, batch, script, log, run, start, waitLock, cleanup,
    lines: () => readFileSync(log, 'utf8').trim().split(/\r?\n/).filter(Boolean) }
}
