import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { startRegistrationFixture } from './employee-registration-harness.mjs'

import { mailbox, token } from './final-acceptance-mail.mjs'

const origin = 'http://127.0.0.1:5173'
const manager = 'hr@team80.test'
const employee = 'employee01@example.test' // also exists in both seeded companies
const company = 'team80'

function form(fields, avatar = false) {
  const data = new FormData()
  for (const [key, value] of Object.entries(fields)) data.append(key, value)
  if (avatar) {
    const image = execFileSync(process.env.PHP_BIN || 'php', [
      '-r',
      'imagepng(imagecreatetruecolor(2, 2));',
    ])
    data.append('avatar', new Blob([image], { type: 'image/png' }), 'test.png')
  }
  return data
}

async function session(base) {
  let cookie, csrf
  async function call(route, input, status = 200, method = input ? 'POST' : 'GET') {
    const multipart = input instanceof FormData
    const res = await fetch(base + '/index.php?route=' + route, {
      method,
      headers: {
        ...(cookie && { Cookie: cookie }),
        ...(csrf && { 'X-CSRF-Token': csrf }),
        ...(input && !multipart && { 'Content-Type': 'application/json' }),
      },
      body: multipart ? input : JSON.stringify(input),
      signal: AbortSignal.timeout(12000),
    })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    assert.equal(res.status, status, route)
    if (res.headers.get('content-type')?.startsWith('text/csv'))
      return Buffer.from(await res.arrayBuffer())
    const json = await res.json()
    assert.equal(json.success, res.ok, route)
    assert.equal(json.code, status, route)
    csrf = json.data?.csrf_token ?? csrf
    return json.data
  }
  await call('session')
  return call
}

async function changePassword(base, call, role, credentials) {
  const next = role === 'hr' ? 'ChangedHr80' : 'ChangedNv80'
  await call(role + '-password-change', {
    current_password: credentials.password,
    new_password: next,
    confirm_password: next,
  })
  assert.equal((await call('session')).identity.role, role)
  const fresh = await session(base)
  await fresh('login', credentials, 401)
  assert.equal((await fresh('login', { ...credentials, password: next })).identity.role, role)
  return fresh
}

test(
  'A → B → C: one company from registration to attendance, leave and admin reset',
  { timeout: 120000 },
  async (t) => {
    const f = await startRegistrationFixture(origin)
    t.after(() => f.close())
    const inspect = () => JSON.parse(f.run('final-acceptance-fixture', 'inspect'))
    const mail = mailbox(f.messages)
    const hrLogin = { username: manager, password: 'Register80', company_code: '' }
    const guest = await session(f.base)
    const fields = {
      company_code: company,
      company_name: 'Team Eighty',
      name: 'Quản lý',
      email: manager,
      password: hrLogin.password,
      password_confirmation: hrLogin.password,
    }
    await guest('hr-register-validate', form(fields))
    assert.equal(f.messages.length, 0)
    await guest('hr-register', form(fields), 201)
    const activation = token(mail(manager, '24 giờ'), origin, '/activate')
    const { uid } = inspect().company
    assert.equal(inspect().company.status, 0)
    await guest('login', hrLogin, 403)
    await guest('hr-activation')
    await guest('hr-activation', { token: activation })
    await guest('hr-activation', { token: activation }, 404)
    await guest('login', hrLogin)
    await guest('hr-profile-update', form({ name: 'Quản lý mới' }, true))
    assert.equal((await guest('session')).identity.name, 'Quản lý mới')
    const hr = await changePassword(f.base, guest, 'hr', hrLogin)
    const settings = {
      name: 'Team Eighty',
      work_start: '08:00',
      work_end: '17:00',
      break_start: '12:00',
      break_end: '13:00',
      work_days: [1, 2, 3, 4, 5, 6, 7],
      late_grace_minutes: 5,
      annual_leave_days: 9,
    }
    await hr('company-settings-validate', settings)
    await hr('company-settings', settings)
    const saved = inspect().company
    assert.deepEqual(
      [
        saved.status,
        saved.activated,
        saved.photo,
        saved.work_days,
        Number(saved.annual_leave_days),
      ],
      [1, 1, 1, '1,2,3,4,5,6,7', 9],
    )
    const department = { code: 'QA80', name: 'Test', description: 'T5', manager_id: null }
    const { id: did } = await hr('departments', department, 201)
    await hr('department&id=' + did, { ...department, name: 'Kiểm thử' }, 200, 'PUT')
    assert.deepEqual(inspect().departments, [{ id: did, name: 'Kiểm thử' }])

    const today = f.inspect().today
    // Correct a completed day so the fixed afternoon checkout is never in the future.
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10)
    const nvFields = {
      name: 'Nguyễn An',
      email: employee,
      gender: 2,
      job_title: 1,
      level: 3,
      contract_type: 2,
      department_id: did,
      join_date: yesterday,
      leave_days_per_year: 9,
    }
    await hr('employee-registration-validate', nvFields)
    const { id, code } = await hr('employees', form(nvFields), 201)
    const invite = token(mail(employee, company), origin, '/employee/password')
    const applicant = await session(f.base)
    const login = { username: employee, company_code: company, password: 'Employee80' }
    const setup = { token: invite, password: login.password, password_confirmation: login.password }
    await applicant('employee-password-info', { token: invite })
    await applicant('employee-password', setup)
    await applicant('employee-password', setup, 404)
    await applicant('login', login)
    const phone = '0901234567'
    await applicant('employee-profile-update', form({ phone }, true))
    const nv = await changePassword(f.base, applicant, 'employee', login)
    assert.deepEqual(inspect().people, [{ id, department_id: did, phone, photo: 1, consumed: 1 }])
    t.diagnostic(
      'Activation, HR and employee credentials, settings, department, invitation and profile persisted',
    )

    const other = await session(f.base)
    await other('login', { username: 'hr@codewave.test', company_code: '', password: 'Demo@123' })
    assert.notDeepEqual((await other('company-settings')).work_days, settings.work_days)
    await other('department&id=' + did, undefined, 404)
    const overview = await nv('employee-attendance-overview')
    assert.equal(overview.today.date, today)
    const punch = await nv('employee-attendance-check-in', { expected_date: today })
    await delay(1050) // checkout must be strictly later at MySQL DATETIME precision
    await nv('employee-attendance-check-out', {
      expected_date: today,
      expected_check_in: punch.today.check_in,
      expected_check_out: null,
    })
    const original = (await nv('employee-attendance')).days.at(-1)
    assert.ok(original.check_out)
    const todayGrid = await hr('attendance-grid&month=' + today.slice(0, 7))
    assert.equal(todayGrid.items[0].days[Number(today.slice(-2)) - 1].status, original.status)
    const punchRow = inspect().attendance[0]
    assert.equal(punchRow.employee_id, id)
    assert.equal(punchRow.work_minutes, original.work_minutes)
    assert.equal(punchRow.work_date, today)
    const detail = 'attendance-detail&employee_id=' + id + '&date=' + yesterday
    await other(detail, undefined, 404)
    const { version } = await hr(detail)
    const correction = {
      employee_id: id,
      date: yesterday,
      version,
      check_in: '08:15',
      check_out: '16:30',
      edited_reason: 'Đối soát',
    }
    await hr('attendance-edit', correction)
    await hr('attendance-edit', correction, 409)
    const history = await nv('employee-attendance&month=' + yesterday.slice(0, 7))
    assert.equal(history.days.find((day) => day.date === yesterday).work_minutes, 435)
    assert.deepEqual(
      inspect().attendance.find((a) => a.work_date === today),
      punchRow,
    )
    assert.deepEqual(
      inspect().attendance.find((a) => a.work_date === yesterday),
      {
        employee_id: id,
        work_date: yesterday,
        work_minutes: 435,
        late_minutes: 15,
        early_minutes: 30,
        edited_by: uid,
        edited_reason: correction.edited_reason,
      },
    )
    const filter = '&month=' + yesterday.slice(0, 7) + '&department_id=' + did
    const grid = await hr('attendance-grid' + filter)
    assert.equal(grid.items.length, 1)
    const row = grid.items[0]
    assert.equal(row.code, code)
    assert.equal(row.days[Number(yesterday.slice(-2)) - 1].status, 'MS')
    assert.equal(row.summary.work_days, history.summary.work_days)
    await other('attendance-export' + filter, undefined, 404)
    const csv = await hr('attendance-export' + filter)
    assert.ok(csv.toString().startsWith('\uFEFF'))
    const lines = csv.toString().trim().split(/\r?\n/)
    assert.equal(lines.length, 2)
    assert.ok(lines[1].includes(code) && lines[1].includes('Nguyễn An') && lines[1].includes('MS'))
    assert.ok(
      lines[1].endsWith(
        [
          row.summary.work_days,
          history.summary.late_count,
          history.summary.early_count,
          0,
          0,
          0,
        ].join(','),
      ),
    )
    t.diagnostic('Server punch → edited minutes and audit → employee history, grid and CSV agree')

    async function setEntitlement(days) {
      const route = 'employee-edit&id=' + id
      const { snapshot } = await hr(route)
      await hr(
        route,
        form({ ...nvFields, code, phone, status: 1, snapshot, leave_days_per_year: days }),
      )
    }

    for (const [index, action] of ['approve', 'reject', 'cancel'].entries()) {
      const date = new Date(Date.parse(today) + (index + 1) * 86400000).toISOString().slice(0, 10)
      const year = date.slice(0, 4)
      // No15 only lists through this year. No16 exposes next year's balance at year-end.
      const balance = async () =>
        year === today.slice(0, 4)
          ? (await nv('employee-leave&year=' + year)).balance.annual_remaining
          : (await nv('employee-leave-options&year=' + year)).leave.annual_remaining
      const request = {
        start_date: date,
        end_date: date,
        leave_type: 1,
        half_day: 1,
        reason: 'Nghỉ T5',
      }
      assert.equal((await nv('employee-leave-validate', request)).days, 0.5)
      const created = await nv('employee-leave-create', request, 201)
      mail(manager, origin + '/hr/leave')
      assert.equal(await balance(), 8.5)
      const pending = await hr('hr-leave&status=1&department_id=' + did)
      assert.deepEqual(
        pending.items.map((item) => item.id),
        [created.id],
      )
      const decision = { id: created.id, action: 'approve' }
      await other('hr-leave-decision', decision, 404)
      assert.equal(inspect().leave.at(-1).status, 1)
      if (action === 'reject') {
        await setEntitlement(0)
        assert.equal(await balance(), -0.5)
        assert.equal((await hr('hr-leave&status=1')).items[0].insufficient, true)
        await hr('hr-leave-decision', decision, 422)
        assert.equal(inspect().leave.at(-1).status, 1)
        await hr('hr-leave-decision', { ...decision, action, reject_reason: 'Trực hệ thống' })
        mail(employee, 'Trực hệ thống')
        assert.equal(await balance(), 0)
        await setEntitlement(9)
      } else {
        if (action === 'approve') {
          await hr('hr-leave-decision', decision)
          mail(employee, 'Kết quả')
          assert.equal(await balance(), 8.5)
          assert.equal(inspect().leave.at(-1).approved_by, uid)
        }
        const cancel = { leave_request_id: created.id }
        await nv('employee-leave-cancel', cancel)
        if (action === 'approve') mail(manager, 'đã hủy đơn')
        await nv('employee-leave-cancel', cancel, 409)
      }
      assert.equal(await balance(), 9)
      if (year === today.slice(0, 4)) {
        const item = (await nv('employee-leave')).items.find((r) => r.id === created.id)
        assert.equal(item.status, action === 'reject' ? 3 : 4)
        assert.equal(item.can_cancel, false)
      }
    }
    const before = inspect()
    assert.equal(before.attendance.length, 2)
    assert.deepEqual(
      before.leave.map((r) => [r.employee_id, r.status]),
      [
        [id, 4],
        [id, 3],
        [id, 4],
      ],
    )
    t.diagnostic(
      'Three half-days: approved then cancelled, rejected, pending then cancelled; quota restored once',
    )

    const admin = await session(f.base)
    await admin('login', { username: 'admin', company_code: '', password: 'Demo@123' })
    await admin('employees', undefined, 403)
    await admin('admin-company-account-lock', { id: uid })
    await hr('hr-profile', undefined, 403)
    await nv('employee-profile', undefined, 403)
    await admin('admin-company-account-unlock', { id: uid })
    await admin('admin-company-account', { id: uid }, 409, 'DELETE')
    const forgot = await session(f.base)
    await forgot('hr-forgot-password')
    await forgot('hr-forgot-password', { email: manager })
    assert.equal(inspect().company.reset_requested, 1)
    await admin('admin-company-account-reset-password', { id: uid })
    const temporary = mail(manager, 'Mật khẩu mới').match(/Mật khẩu mới: (\S+)/)?.[1]
    assert.ok(temporary)
    await forgot('login', { ...hrLogin, password: 'ChangedHr80' }, 401)
    await forgot('login', { ...hrLogin, password: temporary })
    assert.deepEqual(inspect(), before)
    assert.equal(f.messages.length, 9)
    await admin('admin-company-account', { id: 3 }, 200, 'DELETE') // empty login-fixture tenant
    assert.deepEqual(inspect(), before)
  },
)
