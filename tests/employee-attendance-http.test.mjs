import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, openSync, closeSync, rmSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

test('employee attendance history and Home use real PHP sessions and scoped database records', async (t) => {
  const php = process.env.PHP_BIN || 'php'
  const env = { ...process.env, SMTP_HOST:'', FRONTEND_PUBLIC_URL:'https://hrm.example.test', DB_NAME: `hrm_employee_attendance_test_${randomBytes(6).toString('hex')}` }
  const directory = mkdtempSync(join(tmpdir(), 'employee-attendance-'))
  const fixture = (operation) => execFileSync(php, ['tests/employee-attendance-fixture.php', operation], { env, timeout: 20000 })
  const workers = []
  const client = (worker = 0) => {
    let cookie = ''
    let token = ''
    return async (route, method = 'GET', body, headers = {}, timeout = 6000) => {
      const response = await fetch(workers[worker].base + route, {
        method,
        headers: { Cookie: cookie, 'X-CSRF-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
      })
      if (response.headers.get('content-type')?.startsWith('text/csv')) return response
      const json = await response.json()
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
      token = json.data?.csrf_token ?? token
      assert.equal(json.code, response.status)
      assert.equal(json.success, response.ok)
      return json
    }
  }
  async function startWorker(index) {
    const socket = createServer()
    await new Promise((resolve, reject) => {
      socket.once('error', reject)
      socket.listen(0, '127.0.0.1', resolve)
    })
    const port = socket.address().port
    await new Promise((resolve) => socket.close(resolve))
    const path = join(directory, `http-${index}.log`)
    const log = openSync(path, 'a')
    const server = spawn(php, ['-d', `error_log=${path}`, '-d', `session.save_path=${directory}`, '-S', `127.0.0.1:${port}`, '-t', 'final-api/web'], {
      env, stdio: ['ignore', log, log],
    })
    const closed = new Promise((resolve) => server.once('close', resolve))
    workers.push({ base: `http://127.0.0.1:${port}/index.php?route=`, server, closed, log, path })
    let startupError
    server.once('error', (error) => { startupError = error })
    const deadline = performance.now() + 6000
    while (performance.now() < deadline && server.exitCode === null && !startupError) {
      try {
        if ((await client(index)('health')).success) return
      } catch {
        // PHP may still be starting.
      }
      await delay(40)
    }
    assert.fail(startupError?.message || readFileSync(path, 'utf8'))
  }
  const accepted = () => workers.map(({ path }) => [...readFileSync(path, 'utf8').matchAll(/Accepted/g)].length)
  async function race(actions, operation='hold-punch') {
    const owner = spawn(php, ['tests/employee-attendance-fixture.php', operation], {
      env, stdio: ['pipe', 'pipe', 'inherit'], timeout: 7000, killSignal: 'SIGKILL',
    })
    const closed = once(owner, 'close')
    let outcomes
    try {
      const [message] = await once(owner.stdout, 'data', { signal: AbortSignal.timeout(4000) })
      assert.equal(message.toString().trim(), 'ready')
      const before = accepted()
      outcomes = Promise.allSettled(actions.map((send) => send()))
      const deadline = performance.now() + 3000
      while (performance.now() < deadline && !accepted().every((count, index) => count > before[index])) {
        await delay(10)
      }
      assert.ok(accepted().every((count, index) => count > before[index]), 'both PHP workers accepted a request while the fixture held the lock')
    } finally {
      owner.stdin.end()
      await outcomes
      assert.equal((await closed)[0], 0)
    }
    return (await outcomes).map((outcome) => {
      if (outcome.status === 'rejected') throw outcome.reason
      return outcome.value
    })
  }
  try {
    fixture('create')
    await startWorker(0)
    await startWorker(1)
    const login = async (username, company_code = '', worker = 0) => {
      const request = client(worker)
      await request('session')
      const response = await request('login', 'POST', { username, company_code, password: 'Demo@123' })
      assert.equal(response.code, 200, response.message)
      return request
    }
    const get = async (request, route) => {
      const response = await request(route)
      assert.equal(response.code, 200, response.message)
      return response.data
    }
    const history = 'employee-attendance'
    const overview = 'employee-attendance-overview'
    const february = history + '&month=2024-02'
    const employee = await login('employee01@example.test', 'technova')
    const coworker = await login('employee02@example.test', 'technova')
    const otherTenant = await login('employee01@example.test', 'codewave')
    const row = (result, day) => result.days.find(({ date }) => date === `2024-02-${day}`)

    await t.test('role, method and active employee/HR are enforced through the existing auth contract', async () => {
      const admin = await login('admin')
      const hr = await login('hr@technova.test')
      for (const route of [history, overview, 'employee-leave']) {
        assert.equal((await client()(route)).errors.auth, 'unauthenticated')
        assert.equal((await admin(route)).errors.auth, 'forbidden')
        assert.equal((await hr(route)).errors.auth, 'forbidden')
        assert.equal((await employee(route, 'POST')).code, 405)
      }
    })

    await t.test('No15 history isolates tenants, preserves reservations and sorts all states', async () => {
      const route = 'employee-leave'
      const data = await get(employee, route)
      assert.equal(data.year, data.years[0])
      assert.equal(data.years.at(-1), 2024)
      const prior = await get(employee,route+"&year="+(data.year-1))
      assert.ok(prior.items.some(i=>i.end_date===data.year+"-01-01"))
      assert.equal(prior.balance.reserved,1)
      assert.deepEqual(data.balance, { year:data.year, entitlement:12.5, used:1.5, reserved:12.5, annual_remaining:-1.5, pending_count:3 })
      assert.deepEqual(data.items.map(i=>i.status).sort(), [1,1,2,2,2,3,4])
      assert.ok(data.items.every((r,i,a)=>!i || a[i-1].created>r.created || a[i-1].id>r.id))
      for (const user of [otherTenant,coworker]) assert.deepEqual((await get(user,route)).items,[])
      for (const query of ['year=2023','year=9999','year[]=2024','year=','year=2e03','employee_id=1','cid=2'])
        assert.equal((await employee(route+'&'+query)).code,422)
      const old = await get(employee,route+'&year=2024')
      assert.equal(old.balance.used,3)
      assert.ok(old.items.some(i=>i.start_date==='2024-02-29' && !i.can_cancel))
      assert.ok(old.items.some(i=>i.days===0.5 && i.approver===null))
    })

    await t.test('server default month, leap year, month length and validation', async () => {
      const home = await get(employee, overview)
      assert.match(home.server_time, /\+07:00$/)
      assert.equal(home.today.date, home.server_time.slice(0, 10))
      const current = await get(employee, history)
      assert.equal(current.month, current.current_month)
      assert.equal(current.days.at(-1).date, home.today.date)
      assert.equal((await get(employee, february)).days.length, 29)
      assert.equal((await get(employee, history + '&month=2024-03')).days.length, 31)
      assert.equal((await get(employee, history + '&month=2024-04')).days.length, 30)
      for (const invalidMonth of ['month=2024-13', 'month=9999-01', 'month=2024-2', 'month=2024-02-29', 'month=', 'month[]=2024-02', 'month=%202024-02']) {
        const response = await employee(history + '&' + invalidMonth)
        assert.equal(response.code, 422)
        assert.ok(response.errors.month)
      }
    })

    await t.test('saved minutes, work/leave totals, overlapping requests and status priority', async () => {
      fixture('change-config')
      const result = await get(employee, february)
      assert.deepEqual(result.summary, {
        work_days: 4.5, late_count: 3, late_minutes: 28, early_count: 3, leave_days: 5, unpaid_leave_days: 0.5,
      })
      for (const [day, status] of [
        ['01', 'gray'], ['02', 'M'], ['03', '✓'], ['05', 'P'], ['07', '½P'], ['08', 'KL'],
        ['09', '½P'], ['12', 'T'], ['13', 'MS'], ['14', 'V'], ['15', 'V'], ['29', 'P'],
      ]) assert.equal(row(result, day).status, status, day)
      assert.equal(row(result, '02').work_minutes, 439)
      assert.equal(row(result, '02').late_minutes, 17)
      assert.equal(row(result, '02').edited_reason, 'Bổ sung theo HR')
      assert.equal(row(result, '03').is_work_day, false)
      assert.equal(row(result, '07').early_minutes, 42)
      assert.equal(row(result, '12').check_out, null)
      assert.equal(row(result, '12').work_minutes, null)
      assert.deepEqual(row(result, '08').approved_leave, ['Nghỉ ốm', 'Nghỉ không lương'])
      assert.equal((await get(employee, history + '&month=2024-03')).summary.leave_days, 2)
      assert.doesNotMatch(JSON.stringify(result), /192\.0\.2\.5|check_in_ip|employee_id|company_id|Cùng công ty|Khác công ty/)
    })

    await t.test('No11 grid uses six selects, scoped paging and No14 calendar arithmetic', async () => {
      const hr = await login('hr@technova.test')
      const other = await login('hr@codewave.test')
      const grid = 'attendance-grid&month=2024-02'
      const [queries, days] = JSON.parse(fixture('grid'))
      assert.equal(queries, 6)
      assert.equal(days[11].status, '•')
      assert.ok(days.slice(12).every((d) => !d.editable && d.status === ''))
      for (const user of [employee, await login('admin'), client()]) assert.equal((await user(grid)).code, 403)
      for (const bad of [
        'page=0',
        'page[]=1',
        'department_id[]=1',
        'q[]=x',
        'month=9999-01',
        'per_page=10',
        'q=' + 'x'.repeat(101),
      ]) {
        assert.equal((await hr(grid + '&' + bad)).code, 422, bad)
      }
      assert.equal((await other(grid + '&department_id=1')).code, 404)
      const first = await get(hr, grid + '&company_id=2')
      const second = await get(hr, grid + '&page=2')
      assert.equal(first.items.length, 20)
      assert.equal(first.pagination.total, 22)
      assert.equal(second.items.length, 2)
      assert.equal((await get(hr, grid + '&page=3')).items.length, 0)
      const all = first.items.concat(second.items)
      assert.equal(new Set(all.map((r) => r.id)).size, 22)
      assert.deepEqual(
        all,
        [...all].sort(
          (a, b) =>
            first.departments.findIndex((d) => d.name === a.department_name) -
              first.departments.findIndex((d) => d.name === b.department_name) || a.code.localeCompare(b.code),
        ),
      )
      assert.equal((await get(hr, grid + '&q=%25_')).pagination.total, 20)
      assert.equal(
        (await get(hr, grid + '&q=' + encodeURIComponent('Lưới') + '&department_id=1')).pagination.total,
        all.filter(
          (r) => r.department_name === first.departments.find((d) => d.id === 1).name && r.code.startsWith('Z'),
        ).length,
      )
      const item = (await get(hr, grid + '&q=NV0001&department_id=1')).items.find((r) => r.id === 1)
      const personal = await get(employee, february)
      assert.deepEqual(
        item.days.map((d) => d.status),
        personal.days.map((d) => d.status),
      )
      assert.equal(item.days[1].work_minutes, 439)
      assert.deepEqual(item.summary, { ...personal.summary, paid_leave_days: 4.5, absent_days: 11 })
      assert.doesNotMatch(JSON.stringify(first), /edited_reason|check_in_ip|888|Khác công ty/)
      assert.equal((await get(other, grid)).items[0].days[1].work_minutes, 888)
      for (const [month, n] of [
        ['2023-02', 28],
        ['2024-02', 29],
        ['2024-03', 31],
        ['2024-04', 30],
      ]) {
        assert.equal((await get(hr, 'attendance-grid&month=' + month)).calendar.length, n)
      }
      const march = (await get(hr, 'attendance-grid&month=2024-03&q=NV0002')).items.find((r) => r.id === 2)
      assert.equal(march.days[13].editable, true)
      assert.equal(march.days[14].editable, false)
      fixture('lock-hr')
      assert.equal((await hr(grid)).errors.auth, 'invalid_session')
      fixture('unlock-hr')
    })

    async function csv(month, filter, user) {
      const response = await user('attendance-export&month=' + month + filter)
      assert.equal(response.status, 200, response.message)
      assert.equal(response.headers.get('content-type'), 'text/csv; charset=UTF-8')
      assert.equal(
        response.headers.get('content-disposition'),
        'attachment; filename="attendance_' + month + '.csv"',
      )
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.equal(bytes.length, Number(response.headers.get('content-length')))
      assert.equal(bytes.subarray(0, 3).toString('hex'), 'efbbbf')
      assert.doesNotMatch(bytes.toString(), /192\.0\.2\.5|password|check_in_ip/)
      return JSON.parse(
        execFileSync(
          php,
          ['-r', `while (($r=fgetcsv(STDIN,0,',','"',''))!==false) $rows[]=$r; echo json_encode($rows);`],
          { input: bytes.subarray(3) },
        ),
      )
    }
    await t.test('No11 CSV matches all grid pages and validates filters', async () => {
      const hr = await login('hr@technova.test')
      const other = await login('hr@codewave.test')
      const route = 'attendance-export'
      for (const user of [employee, await login('admin'), client()]) assert.equal((await user(route)).code, 403)
      assert.equal((await hr(route, 'POST')).code, 405)
      for (const param of [
        'month=9999-01',
        'month=2024-2',
        'q[]=a',
        'q=' + 'x'.repeat(101),
        'department_id=0',
        'page=1',
        'company_id=2',
      ])
        assert.equal((await hr(route + '&' + param)).code, 422)
      assert.equal((await other(route + '&department_id=1')).code, 404)
      const monthNow = (await get(hr, 'attendance-grid')).month
      for (const [month, filter = '', user = hr] of [
        ['2023-02'],
        ['2024-02'],
        ['2024-03'],
        ['2024-04'],
        [monthNow],
        ['2024-02', '&q=NV0001&department_id=1'],
        ['2024-02', '&q=xxxmissing'],
        ['2024-02', '', other],
      ]) {
        const [header, ...rows] = await csv(month, filter, user)
        const grid = 'attendance-grid&month=' + month + filter
        const first = await get(user, grid)
        const all = [...first.items]
        for (let page = 2; page <= first.pagination.total_pages; page++)
          all.push(...(await get(user, grid + '&page=' + page)).items)
        assert.deepEqual(header, [
          'Mã',
          'Họ và tên',
          'Phòng ban',
          ...first.calendar.map((_, i) => String(i + 1)),
          'Công',
          'Muộn',
          'Sớm',
          'Phép',
          'KL',
          'Vắng',
        ])
        assert.deepEqual(
          rows,
          all.map((r) => [
            r.code,
            r.name,
            r.department_name,
            ...r.days.map((d) => (d.status === 'gray' ? '' : d.status)),
            ...[
              'work_days',
              'late_count',
              'early_count',
              'paid_leave_days',
              'unpaid_leave_days',
              'absent_days',
            ].map((k) => String(r.summary[k])),
          ]),
        )
        if (month === '2024-02' && !filter && user === hr) {
          assert.ok(all.length > 20)
          assert.deepEqual(
            JSON.parse(fixture('csv-snapshot')),
            all.map((r) => r.name),
          )
        }
      }
      fixture('lock-hr')
      try {
        assert.equal((await hr(route)).errors.auth, 'invalid_session')
      } finally {
        fixture('unlock-hr')
      }
    })
    await t.test('No15 quota follows server year, excludes other types and can be negative', async () => {
      const past = await get(employee, february)
      const home = await get(employee, overview + '&company_id=2&employee_id=21')
      assert.deepEqual(past.leave, home.leave)
      assert.equal(home.leave.annual_remaining, -1.5)
      assert.equal(home.leave.pending_count, 3)
      assert.equal(home.leave.year, Number(home.today.date.slice(0, 4)))
    })

    const checkIn = 'employee-attendance-check-in'
    const checkOut = 'employee-attendance-check-out'
    const observed = (today) => ({
      expected_date: today.date,
      expected_check_in: today.check_in,
      expected_check_out: today.check_out,
    })
    const state = () => JSON.parse(fixture('punch-state'))
    const own = () => state().find(({ employee_id }) => employee_id === 1)
    const anotherSession = await login('employee01@example.test', 'technova', 1)
    let first
    let snapshot
    const waitPast = async (time) => {
      const deadline = performance.now() + 4000
      while (performance.now() < deadline) {
        const home = await get(employee, overview)
        if (home.server_time.slice(0, 19).replace('T', ' ') > time) return
        await delay(30)
      }
      assert.fail('server clock did not advance')
    }

    await t.test('mutation method, auth, CSRF, validation and no missing-checkout carryover', async () => {
      const today = (await get(employee, overview)).today
      const body = observed(today)
      const admin = await login('admin')
      const hr = await login('hr@technova.test')
      assert.equal((await client()(checkIn, 'POST', body)).errors.auth, 'unauthenticated')
      for (const route of [checkIn, checkOut]) {
        assert.equal((await admin(route, 'POST', body)).errors.auth, 'forbidden')
        assert.equal((await hr(route, 'POST', body)).errors.auth, 'forbidden')
        assert.equal((await employee(route)).code, 405)
        assert.equal((await employee(route, 'POST', body, { 'X-CSRF-Token': '' })).errors.auth, 'csrf')
        assert.equal((await employee(route, 'POST', body, { 'X-CSRF-Token': 'invalid' })).errors.auth, 'csrf')
        assert.equal((await employee(route, 'POST', { expected_date: ['2024-02-29'] })).code, 422)
        assert.equal((await employee(route, 'POST', { ...body, expected_date: '2024-02-30' })).code, 422)
        assert.equal((await employee(route, 'POST', { ...body, expected_date: '2024-02-29' })).errors.attendance, 'date_changed')
      }
      assert.equal((await employee(checkOut, 'POST', { expected_date: today.date })).code, 422)
      assert.equal((await employee(checkOut, 'POST', body)).message, 'Bạn chưa check-in hôm nay.')
      assert.equal((await get(employee, overview)).has_missing_checkout, true)
      assert.equal(row(await get(employee, february), '12').status, 'T')
      assert.equal((await coworker(checkIn, 'POST', body)).errors.attendance, 'outside_employment')
      assert.equal(own(), undefined)
    })

    await t.test('independent check-in sessions produce one server-stamped punch on approved leave and a non-work day', async () => {
      fixture('prepare-punch')
      const home = await get(employee, overview)
      assert.equal(home.today.is_work_day, false)
      assert.ok(home.today.approved_leave.includes('Nghỉ ốm'))
      assert.equal(home.today.action, 'check-in')
      assert.deepEqual(Object.keys(home.schedule).sort(), ['break_end', 'break_start', 'late_grace_minutes', 'work_days', 'work_end', 'work_start'])
      const body = { expected_date: home.today.date, company_id: 2, employee_id: 21, check_in: '2024-01-01 00:00:00', work_date: '2024-01-01', ip: '192.0.2.255' }
      const forwarded = { 'X-Forwarded-For': '192.0.2.255' }
      const results = await race([
        () => employee(checkIn, 'POST', body, forwarded),
        () => anotherSession(checkIn, 'POST', body, forwarded),
      ])
      assert.deepEqual(results.map(({ code }) => code).sort(), [200, 409])
      const result = results.find(({ success }) => success)
      const duplicate = results.find(({ success }) => !success)
      assert.equal(duplicate.errors.attendance, 'already_checked_in')
      assert.equal(duplicate.message, `Bạn đã check-in hôm nay lúc ${result.data.today.check_in.slice(0, 5)}.`)
      assert.equal(duplicate.data.today.check_in, result.data.today.check_in)
      first = own()
      assert.equal(state().length, 2)
      assert.equal(first.company_id, 1)
      assert.equal(first.work_date, home.today.date)
      assert.equal(first.check_in, `${home.today.date} ${result.data.today.check_in}`)
      assert.equal(first.check_out, null)
      assert.equal(first.check_in_ip, '127.0.0.1')
      assert.equal(first.late_minutes, result.data.today.late_minutes)
      assert.ok(first.check_in >= home.server_time.slice(0, 19).replace('T', ' '))
      assert.ok(first.check_in <= result.data.server_time.slice(0, 19).replace('T', ' '))
      assert.doesNotMatch(JSON.stringify(result), /check_in_ip|127\.0\.0\.1|employee_id|company_id/)
      assert.equal((await otherTenant(checkIn, 'POST', body)).errors.attendance, 'record_without_check_in')
      assert.equal(state().find(({ employee_id }) => employee_id === 21).edited_reason, 'Chờ kiểm tra của HR')
      assert.deepEqual(own(), first)
      snapshot = result.data.today
    })

    await t.test('first and repeated checkout races require the observed state and preserve saved audit', async () => {
      fixture('punch-audit-and-config')
      await waitPast(first.check_in)
      const before = (await get(employee, history)).summary.work_days
      const body = { ...observed(snapshot), employee_id: 21, company_id: 2, check_out: '01:00:00' }
      const wrongCheckIn = snapshot.check_in === '00:00:00' ? '00:00:01' : '00:00:00'
      assert.equal((await employee(checkOut, 'POST', { ...body, expected_check_in: wrongCheckIn })).errors.attendance, 'checkout_conflict')
      assert.equal(own().check_out, null)
      const sendBoth = (expectation) => race([
        () => employee(checkOut, 'POST', expectation, { 'X-Forwarded-For': '192.0.2.255' }),
        () => anotherSession(checkOut, 'POST', expectation, { 'X-Forwarded-For': '192.0.2.255' }),
      ])
      for (const [expected, original] of [[body, null], [null, 'repeat']]) {
        const prior = own()
        if (original === 'repeat') await waitPast(prior.check_out)
        const request = expected ?? observed((await get(employee, overview)).today)
        const results = await sendBoth(request)
        assert.deepEqual(results.map(({ code }) => code).sort(), [200, 409])
        assert.equal(results.find(({ code }) => code === 409).errors.attendance, 'checkout_conflict')
        const current = own()
        assert.equal(current.check_in, first.check_in)
        assert.equal(current.check_in_ip, first.check_in_ip)
        assert.equal(current.late_minutes, first.late_minutes)
        assert.equal(current.edited_by, 1)
        assert.equal(current.edited_reason, 'HR kiểm tra')
        assert.equal(current.check_out_ip, '127.0.0.1')
        assert.equal(current.work_minutes, Math.floor((Date.parse(current.check_out.replace(' ', 'T') + '+07:00') - Date.parse(first.check_in.replace(' ', 'T') + '+07:00')) / 60000))
        assert.equal((await employee(checkOut, 'POST', request)).errors.attendance, 'checkout_conflict')
        assert.deepEqual(own(), current)
      }
      assert.equal((await get(employee, history)).summary.work_days, before + 1)
      assert.equal((await get(employee, overview)).today.action, 'repeat-check-out')
    })

    await t.test('fixed model clock verifies midnight, out at/before in, grace and partial break in stored data', () => {
      const fixed = JSON.parse(fixture('fixed-punch'))
      assert.deepEqual(fixed.errors, ['checkout_too_soon', 'checkout_too_soon', 'date_changed', 'date_changed'])
      assert.deepEqual(fixed.rows, [
        { check_in: '2025-03-01 08:35:01', check_out: '2025-03-01 12:30:01', late_minutes: 5, early_minutes: 299, work_minutes: 204 },
        { check_in: '2025-03-02 08:35:00', check_out: null, late_minutes: 0, early_minutes: 0, work_minutes: 0 },
      ])
    })

    await t.test('No11 detail, edit, stale HR, punch race, audit and No14 refresh', async () => {
      const hr = await login('hr@technova.test')
      const hr2 = await login('hr@technova.test', '', 1)
      const other = await login('hr@codewave.test')
      const edit = 'attendance-edit'
      const date = '2024-02-14'
      const detail = (day = date, id = 1) => 'attendance-detail&employee_id=' + id + '&date=' + day
      const snapshot = await get(hr, detail())
      assert.equal(snapshot.record, null)
      const input = {
        employee_id: 1,
        date,
        version: snapshot.version,
        check_in: '08:35',
        check_out: '16:30:00',
        edited_reason: 'ế'.repeat(255),
        company_id: 2,
        edited_by: 2,
        work_minutes: 9,
        check_in_ip: 'fake',
      }
      for (const user of [employee, await login('admin'), client()]) {
        assert.equal((await user(detail())).code, 403)
        assert.equal((await user(edit, 'POST', input)).code, 403)
      }
      assert.equal((await other(detail())).code, 404)
      assert.equal((await other(edit, 'POST', input)).code, 404)
      assert.equal((await hr(edit, 'POST', input, { 'X-CSRF-Token': '' })).code, 403)
      for (const invalid of [
        { date: '2099-01-01' },
        { date: '2024-02-30' },
        { date: '2024-02-01' },
        { employee_id: 0 },
        { employee_id: [] },
        { check_in: null },
        { check_out: '08:35' },
        { check_out: '07:00' },
        { check_out: '24:00' },
        { check_in: [] },
        { edited_reason: '　 ' },
        { edited_reason: 'ế'.repeat(256) },
        { version: false },
      ]) {
        assert.equal((await hr(edit, 'POST', { ...input, ...invalid })).code, 422, JSON.stringify(invalid))
      }
      assert.equal((await get(hr, detail())).record, null)
      fixture('block-attendance')
      try {
        assert.equal((await hr(edit, 'POST', input)).code, 500)
        assert.equal((await get(hr, detail())).record, null)
      } finally {
        fixture('unblock-attendance')
      }
      const deleted = await get(hr, detail(date, 41))
      const deletion = await race(
        [hr, hr2].map((user) => () => user(edit, 'POST', { ...input, employee_id: 41, version: deleted.version })),
        'delete-grid-employee',
      )
      assert.deepEqual(
        deletion.map((r) => r.code),
        [404, 404],
      )
      const writes = await race([hr, hr2].map((user) => () => user(edit, 'POST', input)))
      assert.deepEqual(writes.map((r) => r.code).sort(), [200, 409])
      const created = await get(hr, detail())
      const a = created.record
      assert.deepEqual(
        [a.late_minutes, a.early_minutes, a.work_minutes, a.edited_by, a.edited_reason, a.check_in_ip],
        [0, 60, 415, 1, input.edited_reason, null],
      )
      assert.ok(created.editor)
      const personal = await get(employee, february)
      assert.equal(row(personal, '14').edited_reason, input.edited_reason)
      assert.equal(row(personal, '14').status, 'S')
      assert.equal(row(personal, '02').work_minutes, 439)
      const grid = await get(hr, 'attendance-grid&month=2024-02&q=NV0001')
      assert.equal(grid.items.find((i) => i.id === 1).summary.work_days, 5.5)
      const leave = await get(hr, detail('2024-02-07'))
      assert.equal(leave.approved_leave.length, 1)
      const update = { ...input, date: leave.date, version: leave.version, check_in: '08:36:01', check_out: null }
      assert.equal((await hr(edit, 'POST', update)).code, 200)
      const partial = await get(hr, detail(leave.date))
      assert.equal(partial.record.late_minutes, 6)
      assert.equal(partial.record.check_in_ip, '192.0.2.5')
      assert.equal(partial.record.check_out, null)
      assert.deepEqual(leave.approved_leave, partial.approved_leave)
      assert.equal((await hr(edit, 'POST', update)).code, 409)
      assert.equal((await hr(edit, 'POST', { ...update, check_in: null, version: partial.version })).code, 200)
      assert.equal((await get(hr, detail(leave.date))).record.check_in, null)
      fixture('reset-today')
      const worker = await login('employee01@example.test', 'technova', 1)
      const today = (await get(worker, overview)).today
      const empty = await get(hr, detail(today.date))
      const punchRace = await race([
        () =>
          hr(edit, 'POST', {
            ...input,
            date: today.date,
            check_in: '00:00',
            check_out: null,
            version: empty.version,
          }),
        () => worker(checkIn, 'POST', observed(today)),
      ])
      assert.deepEqual(punchRace.map((r) => r.code).sort(), [200, 409])
      const saved = (await get(hr, detail(today.date))).record
      assert.equal(saved.edited_by, punchRace[0].success ? 1 : null)
      fixture('lock-hr')
      assert.equal((await hr(edit, 'POST', input)).errors.auth, 'invalid_session')
      fixture('unlock-hr')
    })

    await t.test(
      'No16 eligibility, calendars, no reservation on preview, current configuration and quota',
      async () => {
        fixture('leave-setup')
        const options = 'employee-leave-options'
        const validate = 'employee-leave-validate'
        const create = 'employee-leave-create'
        const hr = await login('hr@technova.test')
        const admin = await login('admin')
        const day = (date) => ({ start_date: date, end_date: date, leave_type: 1, half_day: 0, reason: 'Nghỉ' })
        const monday = day('2096-01-02')
        const weekend = day('2096-01-07')
        for (const user of [hr, admin, client()]) {
          assert.equal((await user(options)).code, 403)
          for (const route of [validate, create]) assert.equal((await user(route, 'POST', monday)).code, 403)
        }
        for (const route of [validate, create]) {
          assert.equal((await employee(route)).code, 405)
          assert.equal((await employee(route, 'POST', monday, { 'X-CSRF-Token': 'bad' })).errors.auth, 'csrf')
          assert.equal((await employee(route, 'POST', [])).code, 400)
        }
        assert.equal((await employee(options + '&year[]=2096')).code, 422)
        assert.deepEqual((await get(employee, options)).leave, (await get(employee, overview)).leave)
        assert.deepEqual((await get(otherTenant, options)).work_days, [6, 7])
        assert.equal((await employee(validate, 'POST', weekend)).code, 422)
        assert.equal((await otherTenant(validate, 'POST', weekend)).data.days, 1)
        assert.equal((await otherTenant(validate, 'POST', monday)).code, 422)
        for (const invalid of [
          { reason: '　' },
          { reason: 'ữ'.repeat(501) },
          { reason: {} },
          { leave_type: [] },
          { leave_type: 5 },
          { leave_type: true },
          { half_day: 3 },
          { half_day: 1, end_date: '2096-01-03' },
          { start_date: '2096-2-01' },
          { end_date: '2096-02-30' },
          { end_date: '2097-01-01' },
          { end_date: '2096-01-01' },
          { end_date: [] },
          { start_date: null },
        ]) {
          const result = await employee(validate, 'POST', { ...monday, ...invalid })
          assert.equal(result.code, 422, JSON.stringify(invalid))
          assert.ok(Object.keys(result.errors).length)
        }
        const preview = await employee(validate, 'POST', {
          ...monday,
          end_date: '2096-01-09',
          leave_type: 2,
          reason: 'ế'.repeat(500),
        })
        assert.equal(preview.data.days, 6)
        assert.equal(preview.data.leave.year, 2096)
        assert.equal((await employee(validate, 'POST', monday)).code, 200)
        assert.deepEqual(JSON.parse(fixture('leave-state')), [])
        const secondSession = await login('employee01@example.test', 'technova', 1)
        const changed = await race(
          [employee, secondSession].map((user) => () => user(create, 'POST', monday)),
          'hold-calendar',
        )
        for (const response of changed) assert.match(response.message, /không có ngày làm việc/)
        fixture('leave-setup')
        fixture('temporary-employee')
        const deletedSessions = await Promise.all(
          [0, 1].map((i) => login('zemployee02@example.test', 'technova', i)),
        )
        const deleted = await race(
          deletedSessions.map((user) => () => user(create, 'POST', monday)),
          'delete-leave-employee',
        )
        for (const response of deleted) assert.equal(response.errors.auth, 'invalid_session')
        fixture('leave-empty')
        assert.match((await employee(create, 'POST', monday)).message, /chỉ còn 0 ngày/)
        fixture('leave-weekend')
        assert.match((await employee(create, 'POST', monday)).message, /không có ngày làm việc/)
        fixture('leave-setup')
        fixture('block-leave')
        try {
          assert.equal((await employee(create, 'POST', monday)).code, 500)
          assert.deepEqual(JSON.parse(fixture('leave-state')), [])
        } finally {
          fixture('unblock-leave')
        }
        const another = await login('employee01@example.test', 'technova', 1)
        const forged = {
          ...monday,
          employee_id: 21,
          company_id: 2,
          days: 0,
          status: 2,
          approved_by: 2,
          half_day: 1,
        }
        const simultaneous = await race([employee, another].map((user) => () => user(create, 'POST', forged)))
        assert.deepEqual(simultaneous.map((r) => r.code).sort(), [201, 422])
        assert.ok(simultaneous.find((r) => r.success).data.email_warning)
        const [saved] = JSON.parse(fixture('leave-state'))
        assert.deepEqual(
          [saved.company_id, saved.employee_id, saved.days, saved.status, saved.approved_by, saved.approved_at],
          [1, 1, '0.5', 1, null, null],
        )
        assert.equal((await get(employee, options + '&year=2096')).leave.annual_remaining, 0.5)
        for (const request of [monday, { ...monday, half_day: 1 }, { ...monday, end_date: '2096-01-05' }]) {
          assert.match((await employee(create, 'POST', request)).message, /Đã có đơn nghỉ khác/)
        }
        const quotaRace = await race(
          [employee, another].map(
            (user, i) => () => user(create, 'POST', { ...day('2096-01-0' + (3 + i)), half_day: 1 }),
          ),
        )
        assert.deepEqual(quotaRace.map((r) => r.code).sort(), [201, 422])
        assert.match(quotaRace.find((r) => !r.success).message, /chỉ còn 0 ngày/)
        const afternoon = await employee(create, 'POST', { ...monday, half_day: 2, leave_type: 3 })
        assert.equal(afternoon.code, 201)
        assert.equal(afternoon.data.leave.annual_remaining, 0)
        assert.equal((await get(employee, overview)).leave.pending_count, 3)
        fixture('leave-statuses')
        assert.equal((await get(employee, options + '&year=2096')).leave.annual_remaining, 0.5)
        assert.match((await employee(validate, 'POST', monday)).message, /Đã có đơn nghỉ khác/)
        assert.equal((await employee(validate, 'POST', { ...monday, half_day: 2 })).code, 200)
        assert.equal((await employee(validate, 'POST', { ...day('2096-01-03'), half_day: 1 })).code, 200)
        const [before, created, messages, errors] = JSON.parse(fixture('leave-mail'))
        assert.equal(before.days, 0.5)
        assert.equal(created.email_warning, null)
        assert.equal(messages.length, 1)
        const [to, html, text, inTransaction, rows] = messages[0]
        assert.deepEqual([to, inTransaction, rows], ['hr@technova.test', false, 1])
        assert.match(html, /Lý do &lt;b&gt;&amp;/)
        assert.match(html, /https:\/\/hrm.example.test\/app\/hr\/leave/)
        for (const part of ['NV0001', 'Việc riêng có lương', '2024-02-29', 'Buổi sáng', '0.5 ngày'])
          assert.ok(text.includes(part))
        assert.match(errors.start_date, /7 ngày/)
        assert.equal(row(await get(employee, february), '02').work_minutes, 439)
        assert.equal(row(await get(employee, february), '29').status, 'V')
      },
    )

    await t.test('No12 scoped options, filters, order, pagination and yearly reservations', async () => {
      fixture('review')
      const before = fixture('leave-state')
      const hr = await login('hr@technova.test')
      const other = await login('hr@codewave.test')
      const list = (query = '') => get(hr, 'hr-leave' + query)
      for (const user of [client(), employee, await login('admin')]) {
        for (const route of ['hr-leave', 'hr-leave-options']) assert.equal((await user(route)).code, 403)
      }
      const options = await get(hr, 'hr-leave-options')
      assert.equal(options.statuses.length, 4)
      assert.equal(options.types.length, 4)
      assert.ok(!options.departments.some((d) => d.value === 5))
      assert.equal((await hr('hr-leave&department_id=5')).code, 404)
      assert.equal((await list('&department_id=2')).pagination.total, 21)
      assert.equal((await list('&department_id=1')).pagination.total, 2)
      for (const type of [2, 3, 4]) assert.equal((await list('&leave_type=' + type)).pagination.total, 7)
      const first = await list('&company_id=2')
      assert.equal(first.pagination.total, 23)
      assert.equal(first.items.length, 10)
      assert.ok(first.items.every((r) => r.status === 1))
      const next = await list('&page=2')
      const twenty = await list('&per_page=20&status=1,1')
      assert.deepEqual(twenty.items, [...first.items, ...next.items])
      assert.ok(twenty.items.every((r, i, a) => !i || r.id > a[i - 1].id))
      assert.equal((await list('&page=4')).items.length, 0)
      assert.equal((await list('&status=')).pagination.total, 26)
      const rows = (await list('&status=&q=NV0001')).items
      assert.deepEqual(
        rows.map((r) => r.before_balance),
        [-1, 0.5, -1.5, -1.5, 1],
      )
      assert.equal(rows[0].insufficient, true)
      assert.equal(rows[4].insufficient, false)
      assert.equal(first.items[2].before_balance, null)
      assert.equal(rows[0].days, 0.5)
      assert.doesNotMatch(JSON.stringify(first), /password|email|token|Tenant B/)
      assert.deepEqual(
        (await get(other, 'hr-leave&company_id=1')).items.map((r) => r.reason),
        ['Tenant B'],
      )
      assert.equal((await list('&q=%25_')).pagination.total, 0)
      assert.equal(
        (await list('&status=2,3&department_id=1&q=mẫu&leave_type=1&from=2060-01-03&to=2060-01-03')).items[0].id,
        rows[1].id,
      )
      assert.equal((await list('&from=2061-01-01')).pagination.total, 1)
      assert.equal((await list('&to=2060-01-01')).pagination.total, 1)
      for (const q of [
        'status[]=1',
        'status=1,5',
        'status=0',
        'leave_type=5',
        'department_id=-1',
        'page=0',
        'per_page=5',
        'q[]=a',
        'q=' + 'á'.repeat(101),
        'from=2060-02-30',
        'to[]=x',
        'from=2060-02-01&to=2060-01-01',
      ]) {
        assert.equal((await hr('hr-leave&' + q)).code, 422, q)
      }
      assert.deepEqual(fixture('leave-state'), before)
      fixture('lock-hr')
      assert.equal((await hr('hr-leave')).errors.auth, 'invalid_session')
      fixture('unlock-hr')
      fixture('review-clear')
    })

    const decision = 'hr-leave-decision'
    const leaveState = () => JSON.parse(fixture('leave-state'))
    const mailAttempts = () =>
      workers.reduce(
        (total, { path }) =>
          total + [...readFileSync(path, 'utf8').matchAll(/Mail delivery failed: configuration/g)].length,
        0,
      )
    const createLeave = async (half_day = 0, date = '2096-01-02', leave_type = 1, user = employee) =>
      user('employee-leave-create', 'POST', {
        start_date: date,
        end_date: date,
        leave_type,
        half_day,
        reason: 'Nghỉ',
      })
    await t.test('No15 cancellation guards, rollback, quota, notifications and concurrent decisions', async () => {
      fixture('cancel-setup')
      const route = 'employee-leave-cancel'
      const cancel = (id, user=employee) => user(route,'POST',{leave_request_id:id})
      const hr = await login('hr@technova.test','',1)
      const second = await login('employee01@example.test','technova',1)
      const [cross,future,today,past,rejected,unpaid,pending] = leaveState()
      const before = mailAttempts()
      const records = fixture('review-attendance')
      assert.equal((await employee(route)).code,405)
      for (const user of [hr,client(),await login('admin')]) assert.equal((await cancel(cross.id,user)).code,403)
      for (const user of [coworker,otherTenant]) assert.equal((await cancel(cross.id,user)).code,404)
      for (const id of [null,0,-1,1.5,'1',true,{}]) assert.equal((await cancel(id)).code,422)
      const body={leave_request_id:cross.id}
      assert.equal((await employee(route,'POST',{...body,cid:1})).code,422)
      assert.equal((await employee(route,'POST',body,{'X-CSRF-Token':'bad'})).errors.auth,'csrf')
      for (const row of [today,past,rejected]) assert.equal((await cancel(row.id)).code,409)
      fixture('review-block')
      try { assert.equal((await cancel(future.id)).code,500) } finally { fixture('review-unblock') }
      assert.deepEqual(leaveState()[1],future)
      assert.equal((await cancel(cross.id)).data.balance.reserved,0.5)
      assert.equal((await cancel(cross.id)).code,409)
      const double=await race([()=>cancel(unpaid.id),()=>cancel(unpaid.id,second)])
      assert.deepEqual(double.map(r=>r.code).sort(),[200,409])
      assert.equal(double.find(r=>r.success).data.balance.annual_remaining,3.5)
      assert.equal(mailAttempts(),before)
      const response=await cancel(future.id)
      assert.match(response.data.email_warning,/email/)
      assert.equal(response.data.balance.annual_remaining,5)
      assert.equal(mailAttempts(),before+1)
      for (const key of ['approved_by','approved_at','reason']) assert.equal(leaveState()[1][key],future[key])
      assert.deepEqual(fixture('review-attendance'),records)
      for (const action of ['approve','reject']) {
        fixture('cancel-setup')
        const id=leaveState().at(-1).id
        const outcomes=await race([()=>cancel(id),()=>hr(decision,'POST',{id,action,...(action==='reject'?{reject_reason:'Bận'}:{})})])
        assert.deepEqual(outcomes.map(r=>r.code).sort(),[200,409])
        assert.equal(leaveState().at(-1).status,outcomes[0].success?4:action==='approve'?2:3)
      }
      fixture('cancel-setup')
      const [result,messages]=JSON.parse(fixture('cancel-mail'))
      assert.equal(result.email_warning,null)
      assert.deepEqual(messages,[['hr@technova.test',false,4]])
      fixture('cancel-setup')
      assert.deepEqual(JSON.parse(fixture('cancel-unknown')),['Lost commit acknowledgement',[]])
      assert.equal(leaveState()[1].status,4)
      const locked=await login('employee01@example.test','technova')
      fixture('lock-hr')
      try { assert.equal((await cancel(pending.id,locked)).errors.auth,'invalid_session') } finally { fixture('unlock-hr') }
      fixture('review-clear')
    })

    await t.test('No12 authorization, validation, rollback and canonical transitions', async () => {
      fixture('review')
      const hr = await login('hr@technova.test')
      const hrB = await login('hr@codewave.test')
      const [pending, approved, rejected, cancelled, exact] = leaveState()
      const input = { id: pending.id, action: 'approve' }
      const before = mailAttempts()
      const records = fixture('leave-state')
      for (const user of [employee, client(), await login('admin')])
        assert.equal((await user(decision, 'POST', input)).code, 403)
      assert.equal((await hr(decision)).code, 405)
      assert.equal((await hr(decision, 'POST', input, { 'X-CSRF-Token': 'bad' })).errors.auth, 'csrf')
      assert.equal((await hr(decision, 'POST', [])).code, 400)
      assert.equal((await hrB(decision, 'POST', input)).code, 404)
      assert.equal((await hr(decision, 'POST', { ...input, id: 2147483647 })).code, 404)
      for (const id of [0, -1, [], true, '01', 1.5])
        assert.equal((await hr(decision, 'POST', { ...input, id })).code, 422)
      for (const action of ['cancel', [], null])
        assert.equal((await hr(decision, 'POST', { ...input, action })).code, 422)
      for (const { id } of [approved, rejected, cancelled])
        assert.equal((await hr(decision, 'POST', { ...input, id })).code, 409)
      for (const reject_reason of [undefined, '', ' \t\n', '\u200b\u0001', {}, '🌿'.repeat(256)]) {
        const res = await hr(decision, 'POST', { ...input, action: 'reject', reject_reason })
        assert.equal(res.code, 422)
        assert.ok(res.errors.reject_reason)
      }
      assert.equal((await hr(decision, 'POST', input)).message, 'Nhân viên không đủ ngày phép năm.')
      fixture('review-block')
      try {
        assert.equal((await hr(decision, 'POST', { ...input, id: exact.id })).code, 500)
      } finally {
        fixture('review-unblock')
      }
      fixture('lock-hr')
      assert.equal((await hrB(decision, 'POST', input)).code, 404)
      assert.equal((await hr(decision, 'POST', input)).errors.auth, 'invalid_session')
      fixture('unlock-hr')
      assert.equal(mailAttempts(), before)
      assert.deepEqual(fixture('leave-state'), records)
      const active = await login('hr@technova.test')
      const quota = async (year) =>
        (await get(employee, 'employee-leave-options&year=' + year)).leave.annual_remaining
      assert.equal(await quota(2061), 0)
      const success = await active(decision, 'POST', {
        ...input,
        id: exact.id,
        approved_by: 2,
        company_id: 2,
        employee_id: 21,
        days: 99,
        status: 4,
        reject_reason: 'forged',
        recipient: 'forged@example.test',
      })
      assert.equal(success.code, 200)
      assert.equal(success.data.action, 'approve')
      assert.ok(success.data.email_warning)
      assert.equal(await quota(2061), 0)
      assert.equal(await quota(2060), -1.5)
      const reason = '🌿'.repeat(255)
      const denied = await active(decision, 'POST', {
        ...input,
        action: 'reject',
        reject_reason: ' ' + reason + ' ',
      })
      assert.equal(denied.data.reject_reason, reason)
      assert.equal(await quota(2060), -1)
      const saved = leaveState()
      for (const [row, old, status, why] of [
        [saved[4], exact, 2, null],
        [saved[0], pending, 3, reason],
      ]) {
        assert.match(row.approved_at, /^\d{4}-/)
        assert.deepEqual(row, {
          ...old,
          status,
          updated: row.approved_at,
          approved_at: row.approved_at,
          approved_by: 1,
          reject_reason: why,
        })
      }
      assert.equal(mailAttempts() - before, 2)
    })

    await t.test('No12 two workers, current quota, creation and employment changes', async () => {
      const a = await login('hr@technova.test')
      const b = await login('hr@technova.test', '', 1)
      const decide = (user, id, action = 'approve') =>
        user(decision, 'POST', { id, action, reject_reason: 'Bận' })
      for (const pair of [
        ['approve', 'approve'],
        ['approve', 'reject'],
        ['reject', 'reject'],
      ]) {
        fixture('leave-setup')
        const { id } = (await createLeave()).data
        const before = mailAttempts()
        const responses = await race([a, b].map((user, i) => () => decide(user, id, pair[i])))
        assert.deepEqual(responses.map((r) => r.code).sort(), [200, 409])
        assert.equal(leaveState()[0].status, responses.find((r) => r.success).data.status)
        assert.equal(mailAttempts() - before, 1)
      }
      const nv = await login('employee01@example.test', 'technova', 1)
      for (const date of ['2096-01-02', '2096-01-03']) {
        fixture('leave-setup')
        const { id } = (await createLeave()).data
        const [result, created] = await race([() => decide(a, id), () => createLeave(0, date, 1, nv)])
        assert.equal(result.code, 200)
        assert.equal(created.code, 422)
        assert.match(created.message, date.endsWith('02') ? /Đã có đơn/ : /chỉ còn 0 ngày/)
      }
      for (const operation of ['review-reduce', 'review-resign']) {
        fixture('leave-setup')
        const { id } = (await createLeave()).data
        const [result] = await race([() => decide(a, id), () => b('hr-leave')], operation)
        assert.equal(result.code, operation === 'review-reduce' ? 422 : 200)
        assert.equal(leaveState()[0].status, operation === 'review-reduce' ? 1 : 2)
        fixture('review-restore')
      }
    })

    await t.test('No12 employee lock timeout leaves the request pending without mail', async () => {
      fixture('leave-setup')
      const { id } = (await createLeave()).data
      const hr = await login('hr@technova.test')
      const before = mailAttempts()
      const owner = spawn(php, ['tests/employee-attendance-fixture.php', 'hold-punch'], {
        env,
        stdio: ['pipe', 'pipe', 'inherit'],
        timeout: 10000,
        killSignal: 'SIGKILL',
      })
      const closed = once(owner, 'close')
      try {
        const [message] = await once(owner.stdout, 'data', { signal: AbortSignal.timeout(3000) })
        assert.equal(message.toString().trim(), 'ready')
        // MariaDB checks lock expiry periodically. Observe the 409 before the 10s lock holder exits.
        assert.equal((await hr(decision, 'POST', { id, action: 'approve' }, {}, 9000)).code, 409)
        assert.equal(leaveState()[0].status, 1)
        assert.equal(mailAttempts(), before)
      } finally {
        owner.stdin.end()
        assert.equal((await closed)[0], 0)
      }
    })

    await t.test('No12 historical half days, No11/14, overlap and controlled delivery after commit', async () => {
      fixture('leave-setup')
      fixture('review-legacy')
      const hr = await login('hr@technova.test')
      const snapshot = fixture('review-attendance')
      const before = mailAttempts()
      assert.match(
        (await hr(decision, 'POST', { id: leaveState()[2].id, action: 'approve' })).message,
        /Đã có đơn/,
      )
      assert.equal(mailAttempts(), before)
      const [results, messages] = JSON.parse(fixture('review-mail'))
      const history = (await get(hr, 'hr-leave&status=2,3')).items
      assert.equal(history.length, 4)
      assert.ok(history.every((r) => r.approver && r.approved_by === 1 && r.approved_at))
      assert.equal(history[1].reject_reason, '<b>Không & đủ')
      assert.equal((await get(employee, 'employee-leave-options&year=2024')).leave.annual_remaining, 0.5)
      assert.equal(messages.length, 4)
      assert.deepEqual(
        results.map((r) => Boolean(r.email_warning)),
        [false, false, true, true],
      )
      for (const [i, [address, subject, html, text, inTransaction, status]] of messages.entries()) {
        assert.deepEqual(
          [address, subject, inTransaction, status],
          ['employee01@example.test', 'Kết quả duyệt nghỉ phép', false, i ? 3 : 2],
        )
        for (const part of ['TechNova', 'Nhân viên mẫu 01', i ? 'Từ chối' : 'Đã duyệt'])
          assert.ok(text.includes(part))
        if (i) assert.match(html, /&lt;b&gt;Không &amp; đủ/)
        else
          for (const part of ['Phép năm', '2024-02-02', 'Buổi sáng', '0.5 ngày']) assert.ok(text.includes(part))
      }
      assert.equal(row(await get(employee, february), '02').status, '½P')
      const grid = await get(hr, 'attendance-grid&month=2024-02&q=NV0001')
      assert.equal(grid.items.find((r) => r.id === 1).days[1].status, '½P')
      assert.deepEqual(fixture('review-attendance'), snapshot)
      fixture('review-clear')
    })

    await t.test('CSV employment boundaries and hostile text', async () => {
      const hr = await login('hr@technova.test')
      assert.deepEqual(
        JSON.parse(fixture('csv-special')),
        ['=x', '+x', '-x', '@x', ' \x01=x', '\ttext', '\ntext'].map((v) => "'" + v).concat('Tên'),
      )
      for (const [month, count] of [
        ['2024-01', 1],
        ['2024-02', 2],
        ['2024-03', 2],
        ['2024-04', 1],
      ]) {
        const rows = await csv(month, '&q=%2Bcsv', hr)
        assert.equal(rows.length, count)
        if (count === 2) assert.deepEqual(rows[1].slice(0, 3), ["'+csv", '\' \t=1,"Hà"\nAn', "'\r@Phòng"])
      }
    })
    await t.test('tenant and coworker isolation, employment bounds and session revocation', async () => {
      assert.equal(row(await get(employee, february + '&company_id=2&employee_id=21'), '02').work_minutes, 439)
      assert.equal(row(await get(coworker, february + '&company_id=1&employee_id=1'), '02').work_minutes, 777)
      assert.equal(row(await get(otherTenant, february + '&company_id=1&employee_id=1'), '02').work_minutes, 888)
      const march = await get(coworker, history + '&month=2024-03')
      assert.equal(march.days.find(({ date }) => date === '2024-03-14').status, 'V')
      assert.equal(march.days.find(({ date }) => date === '2024-03-15').status, 'gray')
      const revoked = await login('employee01@example.test','technova')
      const lockedHistory = await login('employee01@example.test','technova')
      const resignedHistory = await login('employee01@example.test','codewave')
      const resigned = await login('employee01@example.test','codewave')
      const today = (await get(otherTenant, overview)).today
      fixture('lock-hr')
      assert.equal((await lockedHistory('employee-leave')).errors.auth,'invalid_session')
      assert.equal((await revoked('employee-leave-create','POST',{})).errors.auth,'invalid_session')
      assert.equal((await anotherSession(checkIn, 'POST', observed(today))).errors.auth, 'invalid_session')
      assert.equal((await employee(history)).errors.auth, 'invalid_session')
      assert.equal((await employee(overview)).errors.auth, 'unauthenticated')
      assert.equal((await otherTenant(overview)).code, 200)
      fixture('unlock-hr')
      const previouslyActive = await login('employee01@example.test', 'codewave', 1)
      fixture('resign')
      assert.equal((await resignedHistory('employee-leave')).errors.auth,'invalid_session')
      assert.equal((await resigned('employee-leave-create','POST',{})).errors.auth,'invalid_session')
      assert.equal((await previouslyActive(checkOut, 'POST', observed(today))).errors.auth, 'invalid_session')
      assert.equal((await otherTenant(history)).errors.auth, 'invalid_session')
    })
  } finally {
    await Promise.all(workers.map(async ({ server, closed, log }) => {
      if (server.exitCode === null && server.signalCode === null) server.kill()
      const terminate = setTimeout(() => server.kill('SIGKILL'), 3000)
      try {
        await closed
      } finally {
        clearTimeout(terminate)
        closeSync(log)
      }
    }))
    try {
      fixture('drop')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
})
