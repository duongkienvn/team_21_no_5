import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { inactiveUsersHarness } from './inactive-users-harness.mjs'
import { bounded, freePort, registrationForm } from './hr-registration-harness.mjs'

test('inactive HR batch: strict eligibility, users-only deletion, CLI, logs and concurrent lifecycle', { timeout: 180000 }, async (t) => {
  const h = await inactiveUsersHarness()
  t.after(() => h.cleanup())
  const clock = Number(h.env.REGISTRATION_TEST_CLOCK)
  let sequence = 0
  const seed = (extra = {}) => {
    const key = 'batch-' + ++sequence
    return { ...h.fixture('seed', { code: key, email: key + '@registration.test', age: 90000, avatar: true, ...extra }),
      email: extra.email || key + '@registration.test', code: key }
  }
  const inspect = (account) => JSON.parse(h.run('inspect', { email: account.email }))
  const retire = (account) => h.run('status', { id: account.id, status: 1 })
  const snapshot = () => h.fixture('snapshot')
  const business = () => { const { users, ...tables } = snapshot().tables; return tables }
  const fingerprints = (exclude = []) => JSON.parse(h.run('user-fingerprints', { exclude }))
  const owned = (path) => { const target = resolve(path); assert.ok(target.startsWith(h.directory + sep)); return target }
  const logEntry = () => h.lines().at(-1)
  const assertCleanLog = () => {
    for (const line of h.lines()) assert.match(line, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}  (?:deleted \d+ users|ERROR .+)$/)
  }
  const assertDiagnostics = (result, account, phpLog) => {
    assert.equal(result.stdout, '')
    const diagnostic = result.stderr.trim()
    assert.equal(diagnostic.split(/\r?\n/).length, 1, 'one CLI result on stderr')
    const outputs = [diagnostic]
    if (phpLog) {
      const logged = readFileSync(phpLog, 'utf8')
      assert.equal(logged.split(diagnostic).length - 1, 1, 'preserve one result in configured PHP log')
      outputs.push(logged)
    }
    for (const output of outputs) {
      for (const secret of [account.email, account.token, h.env.DB_PASSWORD, h.env.DB_NAME, h.root,
        'RegistrationFixture9', 'PrivateConfigurationSecret', '$argon2id$', '$2y$', 'PDOException']) {
        if (secret) assert.ok(!output.includes(secret), 'diagnostics contain no sensitive data')
      }
    }
  }

  await t.test('non-CLI execution exits before loading DB/config/log and exposes no HTTP route', async () => {
    const before = snapshot(), source = join(h.root, 'app', 'common', 'db.php')
    const original = readFileSync(source, 'utf8'), probe = join(h.directory, 'db-probe')
    writeFileSync(source, original.replace('declare(strict_types=1);', "declare(strict_types=1);\nfile_put_contents(getenv('BATCH_PROBE_PATH'), 'DB module loaded');"))
    const port = await freePort()
    const child = spawn(process.env.PHP_BIN || 'php', ['-S', `127.0.0.1:${port}`, '-t', h.root], {
      env: { ...h.env, DB_PORT: '1', BATCH_PROBE_PATH: probe }, stdio: 'ignore', windowsHide: true,
    })
    const closed = once(child, 'close'); closed.catch(() => {})
    try {
      const deadline = performance.now() + 5000
      let response
      while (performance.now() < deadline) {
        try { response = await fetch(`http://127.0.0.1:${port}/batch/delete_inactive_users.php`, { signal: AbortSignal.timeout(500) }); break } catch {}
        await delay(30)
      }
      assert.ok(response); assert.equal(response.status, 403); assert.equal(await response.text(), '')
      assert.ok(!existsSync(probe)); assert.ok(!existsSync(dirname(h.log)))
      assert.deepEqual(snapshot(), before)
    } finally { child.kill(); await bounded(closed, 3000); writeFileSync(source, original) }
    const response = await h.client(4)('delete-inactive-users')
    assert.equal(response.status, 404)
  })

  await t.test('strict DB-clock boundary, statuses, token expiry and business tables; repeat is zero', async () => {
    const expired = seed(), withEmployee = seed({ dependency: 'employee' })
    const keep = [seed({ age: 86400 }), seed({ age: 86399 }), seed({ age: 0 }),
      seed({ status: 1, age: 900000 }), seed({ status: 2, age: 900000 }), seed({ age: 10, expiry: clock - 1 })]
    h.run('touch', { id: expired.id, updated: clock + 1000000, last_login: clock + 1000000 })
    h.run('touch', { id: keep[2].id, updated: clock - 1000000, last_login: clock - 1000000 })
    const before = business(), untouched = fingerprints([expired.id, withEmployee.id])
    const result = await h.start('', { cwd: dirname(h.directory) }).result
    assert.equal(result.code, 0); assert.equal(result.stdout.trim(), 'deleted 2 users')
    assert.equal(inspect(expired), null); assert.equal(inspect(withEmployee), null)
    for (const account of keep) assert.ok(inspect(account))
    assert.deepEqual(business(), before); assert.deepEqual(fingerprints(), untouched)
    assert.ok(!existsSync(join(h.avatars, expired.avatar)))
    assert.match(logEntry(), /  deleted 2 users$/)
    assert.equal((await h.start().result).code, 0); assert.match(logEntry(), /  deleted 0 users$/)
    assert.equal((await h.start('advance-clock').result).code, 0)
    assert.ok(inspect(keep[0]), 'a clock advance cannot widen the captured cutoff')
    assertCleanLog()
  })

  await t.test('only committed selected accounts supply cleanup names; NULL/missing/shared and employee images safe', async () => {
    const plain = seed(), absent = seed({ avatar: false }), missing = seed()
    unlinkSync(join(h.avatars, missing.avatar))
    const shared = seed(), retained = seed({ age: 0 })
    h.run('avatar', { id: retained.id, avatar: shared.avatar })
    const employee = seed(); h.run('share-employee', { avatar: employee.avatar })
    const employeeFile = join(h.avatars, 'employee', 'batch-employee.png'); writeFileSync(employeeFile, 'employee fixture')
    const before = business()
    const result = await h.start().result
    assert.equal(result.code, 0); assert.match(logEntry(), /  deleted 5 users$/)
    assert.ok(!existsSync(join(h.avatars, plain.avatar)))
    assert.ok(existsSync(join(h.avatars, shared.avatar))); assert.ok(existsSync(join(h.avatars, employee.avatar)))
    assert.ok(existsSync(employeeFile)); assert.equal(inspect(absent), null)
    assert.deepEqual(business(), before)
  })

  for (const mode of ['delete-error', 'rowcount', 'change-status', 'rollback', 'commit-before', 'commit-after']) {
    await t.test(`${mode}: exact-set checks, rollback/uncertainty, no premature avatar deletion`, async () => {
      const first = seed(), second = seed()
      const before = snapshot()
      try {
        const result = await h.start(mode, { env: { BATCH_TEST_ID: String(first.id) } }).result
        assert.equal(result.code, 1)
        const outcome = ['rollback', 'commit-before', 'commit-after'].includes(mode)
          ? 'transaction_outcome_unknown' : 'database_rolled_back'
        assert.ok(logEntry().includes(`  ERROR ${outcome};`), `exact ${mode} outcome`)
        assert.ok(existsSync(join(h.avatars, first.avatar))); assert.ok(existsSync(join(h.avatars, second.avatar)))
        if (mode === 'commit-after') {
          assert.equal(inspect(first), null); assert.equal(inspect(second), null)
          assert.deepEqual(business(), (({ users, ...tables }) => tables)(before.tables))
        } else { assert.deepEqual(snapshot(), before) }
      } finally { if (inspect(first)) retire(first); if (inspect(second)) retire(second) }
    })
  }
  await t.test('real FK and trigger failures roll back all selected accounts without touching business history', async () => {
    const blocked = seed({ dependency: 'history' }), other = seed()
    const before = snapshot()
    try {
      assert.equal((await h.start().result).code, 1)
      assert.match(logEntry(), /ERROR database_rolled_back/)
      assert.deepEqual(snapshot(), before)
    } finally { retire(blocked) }
    h.run('trigger')
    const triggered = snapshot()
    try { assert.equal((await h.start().result).code, 1); assert.deepEqual(snapshot(), triggered) }
    finally { h.run('untrigger'); retire(other) }
  })

  for (const avatar of ['../outside.png', '/outside.png', 'C:\\outside.png', 'bad.php', 'directory.png', 'linked.png']) {
    await t.test(`post-commit unsafe avatar ${avatar.includes('outside') ? 'path' : avatar} retained with committed warning`, async () => {
      const account = seed(), outside = join(h.directory, 'outside.png')
      writeFileSync(outside, 'outside fixture')
      if (avatar === 'directory.png' && !existsSync(join(h.avatars, avatar))) mkdirSync(join(h.avatars, avatar))
      if (avatar === 'linked.png') symlinkSync(outside, join(h.avatars, avatar))
      h.run('avatar', { id: account.id, avatar })
      const result = await h.start().result
      assert.equal(result.code, 1); assert.equal(inspect(account), null)
      assert.match(logEntry(), /ERROR committed deleted 1 users; avatar_cleanup_pending 1;/)
      assert.equal(readFileSync(outside, 'utf8'), 'outside fixture')
      assert.ok(!result.stderr.includes('../outside.png')); assert.ok(!result.stderr.includes('C:\\outside.png'))
      if (avatar === 'linked.png') unlinkSync(join(h.avatars, avatar))
    })
  }
  await t.test('real unlink permission failure does not undo the database commit', async () => {
    const account = seed(), path = join(h.avatars, account.avatar)
    const restricted = process.platform === 'win32' ? path : h.avatars
    chmodSync(restricted, process.platform === 'win32' ? 0o444 : 0o555)
    try {
      const result = await h.start().result
      assert.equal(result.code, 1); assert.equal(inspect(account), null)
      assert.ok(existsSync(path)); assert.match(logEntry(), /ERROR committed deleted 1 users; avatar_cleanup_pending 1;/)
    } finally { chmodSync(restricted, process.platform === 'win32' ? 0o644 : 0o755) }
  })
  await t.test('redirected avatar directory cannot delete outside the actual HR upload root', async () => {
    const account = seed(), held = h.avatars + '.held', outside = join(h.directory, 'outside-avatar')
    mkdirSync(outside); writeFileSync(join(outside, account.avatar), 'outside avatar')
    renameSync(owned(h.avatars), owned(held)); symlinkSync(outside, h.avatars, process.platform === 'win32' ? 'junction' : 'dir')
    try {
      assert.equal((await h.start().result).code, 1); assert.equal(inspect(account), null)
      assert.equal(readFileSync(join(outside, account.avatar), 'utf8'), 'outside avatar')
      assert.ok(existsSync(join(held, account.avatar)))
    } finally {
      assert.ok(lstatSync(h.avatars).isSymbolicLink())
      if (process.platform === 'win32') rmdirSync(h.avatars); else unlinkSync(h.avatars)
      renameSync(owned(held), owned(h.avatars))
    }
  })

  await t.test('trusted avatar configuration must align with the HR upload scope; mismatches preserve both roots', async () => {
    const account = seed(), outside = join(h.directory, 'configured-avatars')
    mkdirSync(outside); writeFileSync(join(outside, account.avatar), 'configured fixture')
    assert.equal((await h.start('', { env: { AVATAR_DIRECTORY: outside } }).result).code, 1)
    assert.equal(inspect(account), null)
    assert.ok(existsSync(join(h.avatars, account.avatar)))
    assert.equal(readFileSync(join(outside, account.avatar), 'utf8'), 'configured fixture')
    assert.match(logEntry(), /ERROR committed deleted 1 users; avatar_cleanup_pending 1;/)
    const aligned = seed()
    assert.equal((await h.start('', { env: { AVATAR_DIRECTORY: h.avatars } }).result).code, 0)
    assert.ok(!existsSync(join(h.avatars, aligned.avatar)))
  })
  await t.test('files remain before commit; a new reference after commit protects the shared basename', async () => {
    const account = seed(), child = h.start('before-commit')
    await child.barrier()
    assert.ok(inspect(account)); assert.ok(existsSync(join(h.avatars, account.avatar)))
    child.release(); assert.equal((await child.result).code, 0)
    assert.ok(!existsSync(join(h.avatars, account.avatar)))
    const shared = seed(), after = h.start('after-commit')
    await after.barrier(); assert.equal(inspect(shared), null)
    const fresh = seed({ age: 0 }); h.run('avatar', { id: fresh.id, avatar: shared.avatar })
    after.release(); assert.equal((await after.result).code, 0)
    assert.ok(existsSync(join(h.avatars, shared.avatar)))
  })
  await t.test('activation/created refresh winning row lock preserves current eligibility state', async () => {
    for (const kind of ['activate', 'refresh-created']) {
      const account = seed(), held = h.holder(account.id, kind)
      const { owner } = await held.ready
      const child = h.start()
      await h.waitLock(owner)
      await held.finish(true)
      assert.equal((await child.result).code, 0); assert.ok(inspect(account))
      assert.ok(existsSync(join(h.avatars, account.avatar)))
    }
  })
  await t.test('bounded lock timeout rolls back; two overlapping batches delete/clean each selected row once', async () => {
    const account = seed(), held = h.holder(account.id, 'hold')
    await held.ready
    const before = snapshot()
    try {
      const result = await h.start().result
      assert.equal(result.code, 1); assert.match(logEntry(), /ERROR database_rolled_back/)
      assert.deepEqual(snapshot(), before)
    } finally { await held.finish(false) }
    const first = h.start('selected'), { owner } = await first.barrier()
    const second = h.start()
    await h.waitLock(owner); first.release()
    assert.deepEqual((await Promise.all([first.result, second.result])).map((r) => r.code), [0, 0])
    assert.equal(inspect(account), null); assert.ok(!existsSync(join(h.avatars, account.avatar)))
    assert.deepEqual(h.lines().slice(-2).map((line) => /deleted (\d+) users/.exec(line)[1]).sort(), ['0', '1'])
  })
  await t.test('new eligible row inserted after selection is outside the captured ID set', async () => {
    const account = seed(), child = h.start('selected')
    await child.barrier()
    const fresh = seed({ age: 90001 })
    child.release(); assert.equal((await child.result).code, 0)
    assert.equal(inspect(account), null); assert.ok(inspect(fresh)); assert.ok(existsSync(join(h.avatars, fresh.avatar)))
    retire(fresh)
  })
  await t.test('actual No4 activation succeeds first; batch-first deletion makes the old token invalid', async () => {
    const call = await h.anonymous(4), account = seed()
    assert.equal((await call('hr-activation', { method: 'POST', body: { token: account.token } })).status, 200)
    assert.equal((await h.start().result).code, 0); assert.equal(inspect(account).status, 1)
    const expired = seed(), child = h.start('selected'), { owner } = await child.barrier()
    const activating = call('hr-activation', { method: 'POST', body: { token: expired.token } }); activating.catch(() => {})
    await h.waitLock(owner); child.release()
    assert.equal((await child.result).code, 0); assert.equal((await activating).status, 404)
  })
  const fields = (account, code = account.code + '-new') => ({ company_name: 'Batch registration', company_code: code,
    email: account.email, password: 'RegistrationFixture9', password_confirmation: 'RegistrationFixture9', name: 'New HR' })
  await t.test('batch-first concurrent registration cannot overwrite cleanup; old email/new code works and old code stays reserved', async () => {
    const account = seed(), call = await h.anonymous(), child = h.start('selected'), { owner } = await child.barrier()
    const registering = call('hr-register', { method: 'POST', body: fields(account) }); registering.catch(() => {})
    await h.waitLock(owner); child.release()
    assert.equal((await child.result).code, 0); assert.equal((await registering).status, 422)
    const oldCode = await call('hr-register-validate', { method: 'POST', body: fields(account, account.code) })
    assert.equal(oldCode.status, 422); assert.ok(oldCode.payload.errors.company_code)
    const registered = await call('hr-register', { method: 'POST', body: fields(account) })
    assert.equal(registered.status, 201)
    const current = inspect(account); assert.ok(current.id !== account.id); assert.ok(current.company_id !== account.company_id)
    assert.ok(!existsSync(join(h.avatars, account.avatar)))
    assert.equal((await h.start().result).code, 0); assert.ok(inspect(account))
  })
  await t.test('registration winning first leaves its fresh user/avatar safe from the candidate snapshot', async () => {
    const account = seed(), call = await h.anonymous(), start = h.records.length
    const bytes = readFileSync(join(h.avatars, account.avatar))
    h.configure({ hold: true })
    const registering = call('hr-register', { method: 'POST', body: registrationForm(fields(account), { bytes, name: 'new.png' }) })
    registering.catch(() => {})
    try {
      const record = await h.waitRecord(start)
      const child = h.start(); await h.waitLock(record.connection_id)
      record.release()
      assert.equal((await registering).status, 201); assert.equal((await child.result).code, 0)
      const current = inspect(account); assert.ok(current.id !== account.id)
      assert.match(current.avatar, /^[a-f0-9]{32}\.png$/); assert.ok(existsSync(join(h.avatars, current.avatar)))
      assert.match(logEntry(), /deleted 0 users$/)
    } finally { h.configure(); for (const record of h.records.slice(start)) record.release(); await Promise.allSettled([registering]) }
  })

  await t.test('unsupported arguments and connection failures have one safe error result without deletion', async () => {
    const before = snapshot(), count = h.lines().length
    assert.equal((await h.start('', { args: ['--cutoff=1900-01-01'], env: { DB_PORT: '1' } }).result).code, 1)
    assert.match(logEntry(), /ERROR unsupported_arguments/)
    const result = await h.start('', { env: { DB_PORT: '1', DB_PASSWORD: 'PrivateConfigurationSecret' } }).result
    assert.equal(result.code, 1); assert.match(logEntry(), /ERROR database_unavailable/)
    assert.ok(!result.stderr.includes('PrivateConfigurationSecret')); assert.ok(!result.stderr.includes('PDOException'))
    assert.equal(h.lines().length, count + 2); assert.deepEqual(snapshot(), before)
  })
  await t.test('log-file symlink, hardlink and unwritable file fail before DB; outside content stays intact', async () => {
    const account = seed(), outside = join(h.directory, 'outside-log'), saved = h.log + '.held'
    writeFileSync(outside, 'outside log')
    renameSync(owned(h.log), owned(saved))
    try {
      for (const make of [() => symlinkSync(outside, h.log), () => linkSync(outside, h.log)]) {
        make()
        try { assert.equal((await h.start().result).code, 1); assert.ok(inspect(account)); assert.equal(readFileSync(outside, 'utf8'), 'outside log') }
        finally { unlinkSync(h.log) }
      }
    } finally { renameSync(owned(saved), owned(h.log)) }
    chmodSync(h.log, 0o444)
    try { assert.equal((await h.start().result).code, 1); assert.ok(inspect(account)) }
    finally { chmodSync(h.log, 0o640) }
    if (process.platform !== 'win32') {
      chmodSync(dirname(h.log), 0o555)
      try { assert.equal((await h.start().result).code, 1); assert.ok(inspect(account)) }
      finally { chmodSync(dirname(h.log), 0o750) }
    }
    retire(account)
  })
  await t.test('redirected log directory fails closed before database access', async () => {
    const directory = dirname(h.log), saved = directory + '.held', outside = join(h.directory, 'outside-log-dir')
    mkdirSync(outside); const before = snapshot()
    renameSync(owned(directory), owned(saved)); symlinkSync(outside, directory, process.platform === 'win32' ? 'junction' : 'dir')
    try { assert.equal((await h.start().result).code, 1); assert.deepEqual(snapshot(), before); assert.ok(!existsSync(join(outside, 'delete_inactive_users.log'))) }
    finally {
      assert.ok(lstatSync(directory).isSymbolicLink())
      if (process.platform === 'win32') rmdirSync(directory); else unlinkSync(directory)
      renameSync(owned(saved), owned(directory))
    }
  })
  for (const configuredLog of [false, true]) {
    const suffix = configuredLog ? ' with PHP error_log directed to a private file' : ''
    await t.test('log lock deadline fails closed before any deletion and uses a safe stderr result' + suffix, async () => {
      const account = seed(), before = snapshot(), log = readFileSync(h.log, 'utf8')
      const phpLog = configuredLog ? join(h.directory, 'php-lock-errors.log') : null
      const phpArgs = phpLog ? ['-d', 'log_errors=On', '-d', `error_log=${phpLog}`] : []
      const child = spawn(process.env.PHP_BIN || 'php', [resolve('tests/inactive-users-fixture.php'), 'log-hold'], {
        env: h.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 12000,
      })
      const closed = once(child, 'close'); closed.catch(() => {}); child.stderr.resume(); child.stdin.on('error', () => {})
      child.stdin.write('{}\n')
      try {
        const [ready] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(4000) })
        assert.equal(ready.toString().trim(), 'ready')
        const result = await h.start('', { phpArgs }).result
        assert.equal(result.code, 1); assert.match(result.stderr, /log_unavailable; no deletion attempted/)
        assertDiagnostics(result, account, phpLog)
        assert.deepEqual(snapshot(), before)
      } finally {
        child.stdin.end('continue\n'); await bounded(closed, 3000); retire(account)
      }
      // Windows locks are mandatory: inspect the unchanged log only after its holder releases it.
      assert.equal(readFileSync(h.log, 'utf8'), log)
    })
    await t.test('post-commit log rotation reports committed outcome without replaying deletion or corrupting the moved file' + suffix, async () => {
      const account = seed(), before = readFileSync(h.log, 'utf8')
      const phpLog = configuredLog ? join(h.directory, 'php-rotation-errors.log') : null
      const phpArgs = phpLog ? ['-d', 'log_errors=On', '-d', `error_log=${phpLog}`] : []
      try {
        const result = await h.start('log-rotate', { phpArgs }).result
        assert.equal(result.code, 1); assert.equal(inspect(account), null)
        assert.match(result.stderr, /ERROR committed deleted 1 users; .*log_write_failed/)
        assertDiagnostics(result, account, phpLog)
        assert.equal(readFileSync(h.log + '.rotated', 'utf8'), before)
        assert.ok(!existsSync(join(h.avatars, account.avatar)))
      } finally { renameSync(owned(h.log + '.rotated'), owned(h.log)) }
    })
  }
  await t.test('unavailable configured PHP log does not duplicate the safe stderr diagnostic or attempt deletion', async () => {
    const account = seed(), before = snapshot(), phpLog = join(h.directory, 'missing-php-log-dir', 'errors.log')
    try {
      const result = await h.start('', { args: ['--unsupported'],
        phpArgs: ['-d', 'log_errors=On', '-d', `error_log=${phpLog}`] }).result
      assert.equal(result.code, 1); assert.match(result.stderr, /unsupported_arguments; no deletion attempted/)
      assertDiagnostics(result, account, null)
      assert.deepEqual(snapshot(), before); assert.ok(!existsSync(phpLog))
      assert.match(logEntry(), /ERROR unsupported_arguments; no deletion attempted$/)
    } finally { retire(account) }
  })
  await t.test('concurrent zero-result runs append complete noninterleaved log records', async () => {
    const before = h.lines().length
    const results = await Promise.all(Array.from({ length: 6 }, () => h.start().result))
    assert.ok(results.every(({ code }) => code === 0)); assert.equal(h.lines().length, before + 6)
    assert.ok(h.lines().slice(-6).every((line) => /  deleted 0 users$/.test(line)))
    assertCleanLog()
    const log = readFileSync(h.log, 'utf8')
    for (const secret of ['RegistrationFixture9', 'PrivateConfigurationSecret', '@registration.test', '$argon2id$', '$2y$'])
      assert.ok(!log.includes(secret), 'batch log contains no PII or credential material')
  })
})
