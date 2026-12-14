import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, mkdirSync, openSync, closeSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

test('Admin company-account list with isolated MySQL and real native sessions', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, DB_NAME: 'hrm_accounts_test_' + randomBytes(6).toString('hex'), SMTP_HOST: '' }
  const fixture = (mode, input = {}) => JSON.parse(execFileSync(php, ['tests/admin-company-accounts-fixture.php', mode], { env, input: JSON.stringify(input), encoding: 'utf8', timeout: 10000 }))
  const { records } = fixture('create')
  const ordered = [...records].sort((a, b) => b.created.localeCompare(a.created) || b.id - a.id)
  mkdirSync('.local', { recursive: true })
  const directory = mkdtempSync(resolve('.local/admin-accounts-')), path = resolve(directory, 'http.log'), log = openSync(path, 'a')
  const servers = [], bases = [], pending = new Set()
  const bounded = (promise, ms) => {
    let timer
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Owned server deadline exceeded')), ms) })]).finally(() => clearTimeout(timer))
  }
  t.after(async () => {
    await Promise.allSettled([...pending])
    for (const server of servers) {
      if (server.exitCode !== null || server.signalCode !== null) continue
      const closed = new Promise(r => server.once('close', r)); server.kill()
      try { await bounded(closed, 3000) } catch { server.kill('SIGKILL'); await bounded(closed, 2000) }
    }
    closeSync(log)
  })
  for (let n = 0; n < 2; n++) {
    const reservation = createServer(); await new Promise(r => reservation.listen(0, '127.0.0.1', r))
    const port = reservation.address().port; await new Promise(r => reservation.close(r))
    servers.push(spawn(php, ['-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env: { ...env, ...(n === 1 ? { DB_PORT: '1' } : {}) }, stdio: ['ignore', log, log], windowsHide: true,
    }))
    bases.push(`http://127.0.0.1:${port}/index.php?route=`)
  }
  const idle = async () => { const r = await fetch(bases[0] + 'session', { signal: AbortSignal.timeout(5000) }); assert.equal(r.status, 200); await r.arrayBuffer() }
  for (const base of bases) {
    const deadline = performance.now() + 10000; let ready = false
    while (performance.now() < deadline) {
      try { const r = await fetch(base + 'hr-forgot-password', { signal: AbortSignal.timeout(3000) }); await r.arrayBuffer(); if (r.status === 200) { ready = true; break } } catch {}
      await delay(50)
    }
    assert.ok(ready, 'owned server readiness')
  }
  t.afterEach(async () => { await Promise.allSettled([...pending]); await idle(); fixture('reset') })
  const client = (base = bases[0]) => ({
    cookie: '', csrf: '',
    request(route = 'admin-company-accounts', { params = {}, rawQuery = '', method = 'GET', body, headers = {} } = {}) {
      const work = (async () => {
        const response = await fetch(base + route + '&' + (rawQuery || new URLSearchParams(params)), {
          method, signal: AbortSignal.timeout(10000), headers: { ...(this.cookie ? { Cookie: this.cookie } : {}), ...(body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': this.csrf } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined,
        })
        const cookie = response.headers.get('set-cookie'); if (cookie) this.cookie = cookie.split(';')[0]
        const payload = response.status === 204 ? null : await response.json()
        if (payload?.data?.csrf_token) this.csrf = payload.data.csrf_token
        return { response, payload }
      })()
      pending.add(work); work.then(() => pending.delete(work), () => pending.delete(work)); return work
    },
  })
  const login = async (username = 'accounts-admin', company_code = '') => {
    const c = client(); await c.request('session')
    assert.equal((await c.request('login', { method: 'POST', body: { username, company_code, password: 'AccountsFixture@123' } })).response.status, 200)
    return c
  }
  const ids = (data) => data.items.map(row => row.id)
  const list = async (c, params = {}) => {
    const { response, payload } = await c.request('admin-company-accounts', { params })
    assert.equal(response.status, 200); assert.equal(payload.success, true); assert.deepEqual(payload.errors, {})
    return payload.data
  }
  const expectedIds = (filter) => ordered.filter(filter).map(row => row.id)

  await t.test('anonymous/forged authority is rejected before query validation', async () => {
    const r = await client().request('admin-company-accounts', { params: { role: 'admin', user_id: 1, company_id: 1, status: 'invalid' } })
    assert.equal(r.response.status, 403); assert.equal(r.payload.errors.auth, 'unauthenticated')
  })
  for (const [username, company] of [['hr.active@accounts.test', ''], ['employee@accounts.test', 'account-2']]) await t.test(`${username} cannot access Admin scope or spoof role`, async () => {
    const c = await login(username, company), r = await c.request('admin-company-accounts', { params: { role: 'admin', company_id: 27 } })
    assert.equal(r.response.status, 403); assert.equal(r.payload.errors.auth, 'forbidden')
    assert.equal((await c.request('session')).payload.data.authenticated, true)
  })
  await t.test('invalid Admin session is destroyed and rejected', async () => {
    const c = await login(); fixture('invalid-session', { directory, id: c.cookie.split('=')[1] })
    const r = await c.request(); assert.equal(r.response.status, 403); assert.equal(r.payload.errors.auth, 'invalid_session')
  })
  await t.test('revoked Admin loses access on next request', async () => {
    const c = await login(); fixture('admin-off')
    const r = await c.request(); assert.equal(r.response.status, 403); assert.equal(r.payload.errors.auth, 'invalid_session')
  })
  await t.test('logged-out Admin session cannot retrieve the list', async () => {
    const c = await login(); assert.equal((await c.request('logout', { method: 'POST', body: {} })).response.status, 200)
    assert.equal((await c.request()).response.status, 403)
  })
  await t.test('default cross-company list: ten rows, count, raw-second ordering and deterministic ties', async () => {
    const c = await login(), data = await list(c, { company_id: 2, user_id: 2 })
    assert.deepEqual(data.pagination, { page: 1, per_page: 10, total: 27, total_pages: 3 })
    assert.deepEqual(ids(data), expectedIds(() => true).slice(0, 10))
    assert.ok(data.items.some(row => row.id !== 2)); assert.equal((await c.request()).response.headers.get('cache-control'), 'no-store')
  })
  await t.test('exact seven-field allowlist; date stays DB-local; unsafe avatars become null', async () => {
    const c = await login(), pages = [await list(c, { per_page: 20 }), await list(c, { per_page: 20, page: 2 })]
    const items = pages.flatMap(p => p.items)
    for (const row of items) {
      assert.deepEqual(Object.keys(row).sort(), ['id','avatar','email','name','status','created','reset_requested'].sort())
      const original = records.find(r => r.id === row.id)
      assert.equal(row.created, original.created.slice(0, 16)); assert.equal(typeof row.status, 'number'); assert.equal(typeof row.reset_requested, 'number')
    }
    for (const id of [1,3,4,5,7]) assert.equal(items.find(r => r.id === id).avatar, null)
    assert.equal(items.find(r => r.id === 2).avatar, 'missing-avatar.png'); assert.equal(items.find(r => r.id === 6).avatar, 'accounts-fixture.png')
    assert.ok(!JSON.stringify(pages).includes('employee@accounts.test'))
  })
  for (const status of ['', '0', '1', '2']) await t.test(`status filter '${status}' has matching count/list`, async () => {
    const c = await login(), data = await list(c, { status, per_page: 20 })
    const expected = expectedIds(row => status === '' || row.status === Number(status))
    assert.equal(data.pagination.total, expected.length); assert.deepEqual(ids(data), expected.slice(0, 20))
  })
  for (const [q, expected] of [
    ['company01@', [1]], ['  Trần Thị Minh\t', [2]], ['Nguyễn Văn An', [3,1]], ['trần thị minh', [2]],
    ['not found', []], ['%', [9,4]], ['_', [9,5]], ['\\', [6]], ["O'Neil", [7]], ['!', [7]],
    ["' OR 1=1 --", []], ['%_\\', []], ['a'.repeat(100), []], ['   ', ordered.slice(0,20).map(r => r.id)],
  ]) await t.test(`keyword literal/Unicode semantics: ${JSON.stringify(q)}`, async () => {
    const data = await list(await login(), { q, per_page: 20 })
    assert.deepEqual(ids(data), expected); assert.equal(data.pagination.total, q.trim() ? expected.length : 27)
  })
  for (const reset_requested of ['0','1']) await t.test(`pending reset=${reset_requested} filters only when enabled`, async () => {
    const data = await list(await login(), { reset_requested, per_page: 20 })
    const expected = expectedIds(row => reset_requested === '0' || row.reset_requested === 1)
    assert.equal(data.pagination.total, expected.length); assert.deepEqual(ids(data), expected.slice(0,20))
  })
  await t.test('combined filters use status AND (email OR name) AND pending', async () => {
    const c = await login()
    const data = await list(c, { status: '1', q: 'Nguyễn', reset_requested: '1', per_page: 20 })
    assert.deepEqual(ids(data), [8]); assert.equal(data.pagination.total, 1)
    assert.deepEqual(ids(await list(c, { status: '1', q: 'Nguyễn Văn An' })), [])
    assert.deepEqual(ids(await list(c, { status: '0', q: 'company01@', reset_requested: '1' })), [])
  })
  await t.test('10/20 pagination has no duplicate/missing rows, correct last/out-of-range pages', async () => {
    const c = await login()
    for (const per_page of [10,20]) {
      const all = []
      for (let page=1; page<=Math.ceil(27/per_page); page++) {
        const data = await list(c, { page, per_page }); all.push(...ids(data))
        assert.equal(data.items.length, Math.min(per_page,27-(page-1)*per_page))
      }
      assert.deepEqual(all, expectedIds(() => true)); assert.equal(new Set(all).size, 27)
      const outside = await list(c, { page: 1000000, per_page }); assert.deepEqual(outside.items, []); assert.equal(outside.pagination.page,1000000)
    }
    const empty = await list(c, { q: 'no-match', page: 2 }); assert.deepEqual(empty.pagination,{page:2,per_page:10,total:0,total_pages:1}); assert.deepEqual(empty.items,[])
  })
  for (const rawQuery of [
    'status=3','status=-1','status=false','status=%20','status[]=1','status[x]=1',
    'reset_requested=','reset_requested=true','reset_requested=2','reset_requested[]=1','reset_requested[x]=0',
    'q[]=x','q[x]=x','q=%FF','q=a%00b','q=%00a','q=a%00','q='+ 'x'.repeat(101),
    'page=0','page=-1','page=1.5','page=NaN','page[]=1','page=1000001','page=999999999999999999999999',
    'per_page=5','per_page=0','per_page=21','per_page[]=20','per_page=9999999999999999999999',
  ]) await t.test(`invalid scalar/pagination query rejected: ${rawQuery.slice(0,60)}`, async () => {
    const c = await login(), before = fixture('inspect'), r = await c.request('admin-company-accounts', { rawQuery })
    assert.equal(r.response.status, 422); assert.equal(r.payload.data, null); assert.ok(Object.keys(r.payload.errors).length)
    assert.deepEqual(fixture('inspect'), before)
  })
  await t.test('real No1 request appears in Admin pending filter without changing password/token', async () => {
    const c = await login(), before = fixture('inspect')
    assert.equal(before.target.reset_requested,0)
    assert.ok(!ids(await list(c,{reset_requested:'1'})).includes(2))
    const hr = client(); await hr.request('hr-forgot-password')
    const saved = await hr.request('hr-forgot-password',{method:'POST',body:{email:'hr.active@accounts.test'}})
    assert.equal(saved.response.status,200)
    const after = fixture('inspect'); assert.equal(after.target.reset_requested,1); assert.ok(after.target.reset_requested_at)
    assert.equal(after.target.protected,before.target.protected)
    assert.ok(ids(await list(c,{status:'1',q:'hr.active@',reset_requested:'1'})).includes(2))
    await login('hr.active@accounts.test')
  })
  await t.test('GET/filter/pagination/wrong methods never modify stored business data', async () => {
    const c = await login(), before = fixture('inspect')
    await list(c); await list(c,{q:'%',per_page:20}); await list(c,{page:3})
    for (const method of ['POST','PUT','DELETE','PATCH']) {
      const r = await c.request('admin-company-accounts',{method,body:{id:2,status:2}})
      assert.equal(r.response.status,405); assert.equal(r.response.headers.get('allow'),'GET')
    }
    assert.deepEqual(fixture('inspect'),before)
  })
  await t.test('CORS and preflight retain shared policy', async () => {
    const c = await login()
    assert.equal((await c.request('admin-company-accounts',{headers:{Origin:'https://untrusted.invalid'}})).response.status,403)
    assert.equal((await c.request('admin-company-accounts',{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:5173'}})).response.status,204)
  })
  await t.test('database failure is generic retryable 503 and keeps existing Admin identity', async () => {
    const c = await login(), down = client(bases[1]); down.cookie=c.cookie
    const r = await down.request(); assert.equal(r.response.status,503); assert.equal(r.payload.data,null); assert.deepEqual(r.payload.errors,{})
    assert.doesNotMatch(JSON.stringify(r.payload), /SQLSTATE|PDO|Stack trace|password|token/)
    assert.equal((await c.request('session')).payload.data.identity.role,'admin')
    await list(c)
  })
  await t.test('API logs contain no credentials or raw SQL details', () => {
    const text=readFileSync(path,'utf8')
    for(const sensitive of ['AccountsFixture@123','SQLSTATE','PDOException','activation_token','Stack trace']) assert.equal(text.includes(sensitive),false)
  })
})
