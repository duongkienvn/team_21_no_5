import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { ApiError } from '../services/api.js'
import { companyAccountActions, useCompanyAccountActions } from './admin-company-account-actions.js'

const row = (status = 1) => ({ id: 4, status, email: 'hr4@actions.test', reset_requested: 0 })
const pendingRow = (status = 1) => ({ ...row(status), reset_requested: 1 })
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
function setup(t, overrides = {}) {
  const key = ref('admin:1:nonce'),
    calls = [],
    refreshes = []
  const client = {
    post: async (route, body, options) => {
      calls.push({ route, body, ...options })
      return { data: { id: body.id, status: route.endsWith('unlock') ? 1 : 2 } }
    },
    delete: async (route, options) => {
      calls.push({ route, ...options })
      return { data: { id: options.body.id, deleted: true, avatar_cleanup: 'removed' } }
    },
    ...overrides.client,
  }
  const scope = effectScope(),
    actions = scope.run(() =>
      useCompanyAccountActions({
        sessionKey: () => key.value,
        client,
        refresh: overrides.refresh || (async () => refreshes.push(true)),
      }),
    )
  t.after(() => scope.stop())
  return { actions, scope, key, calls, refreshes }
}
test('action visibility without pending reset follows status', () => {
  assert.deepEqual(companyAccountActions(row(0)), ['delete'])
  assert.deepEqual(companyAccountActions(row(1)), ['lock', 'delete'])
  assert.deepEqual(companyAccountActions(row(2)), ['unlock', 'delete'])
})
test('confirmation wording is exact; cancel makes no request and invalid transitions do not open', (t) => {
  const { actions, calls } = setup(t)
  for (const [action, status, message] of [
    ['lock', 1, 'Bạn có chắc chắn muốn khóa tài khoản hr4@actions.test?'],
    ['unlock', 2, 'Mở khóa tài khoản hr4@actions.test?'],
    ['delete', 0, 'Bạn có chắc chắn muốn xóa tài khoản hr4@actions.test?'],
  ]) {
    actions.open(action, row(status))
    assert.equal(actions.confirmation.value.message, message)
    assert.ok(actions.confirmation.value.description)
    actions.cancel()
    assert.equal(actions.target.value, null)
  }
  actions.open('unlock', row(0))
  assert.equal(actions.target.value, null)
  actions.open('reset', row())
  assert.equal(actions.target.value, null)
  assert.equal(calls.length, 0)
})
for (const [action, status] of [
  ['lock', 1],
  ['unlock', 2],
  ['delete', 0],
])
  test(`${action} confirms real route/id only, then refreshes once`, async (t) => {
    const { actions, calls, refreshes } = setup(t)
    actions.open(action, row(status))
    assert.equal(actions.notice.value, '')
    assert.equal(await actions.confirm(), true)
    assert.equal(calls.length, 1)
    assert.ok(calls[0].signal instanceof AbortSignal)
    assert.equal(
      calls[0].route,
      action === 'delete' ? 'admin-company-account' : `admin-company-account-${action}`,
    )
    assert.deepEqual(calls[0].body, { id: 4 })
    assert.equal(refreshes.length, 1)
    assert.equal(actions.target.value, null)
    assert.ok(actions.notice.value)
    assert.equal(actions.error.value, '')
    assert.equal(actions.busy.value, false)
    assert.equal(await actions.confirm(), false)
    assert.equal(calls.length, 1)
  })
test('pending operation prevents duplicate submits, cancel and replacing its target', async (t) => {
  const pending = deferred()
  let writes = 0
  const { actions } = setup(t, {
    client: {
      post: () => {
        writes++
        return pending.promise
      },
    },
  })
  actions.open('lock', row())
  const saving = actions.confirm()
  assert.equal(actions.busy.value, true)
  assert.equal(actions.cancel(), false)
  actions.open('delete', { ...row(), id: 5 })
  assert.equal(actions.target.value.id, 4)
  assert.equal(await actions.confirm(), false)
  assert.equal(writes, 1)
  pending.resolve({ data: { id: 4, status: 2 } })
  assert.equal(await saving, true)
})
for (const [status, reason, expected] of [
  [409, 'has_employees', 'Công ty đã có dữ liệu nhân viên, không thể xóa. Hãy khóa tài khoản.'],
  [409, 'invalid_status', 'Dữ liệu tài khoản đã thay đổi'],
  [404, 'account_not_found', 'Tài khoản không tồn tại'],
  [403, 'csrf', 'Phiên bảo mật đã thay đổi'],
  [403, 'forbidden', 'Bạn không có quyền'],
  [0, null, 'Chưa xác định'],
  [503, 'verify_required', 'Chưa xác định'],
])
  test(`failure ${status}/${reason}: safe feedback and explicit verification, never automatic write retry`, async (t) => {
    let writes = 0
    const { actions, refreshes } = setup(t, {
      client: {
        delete: async () => {
          writes++
          throw new ApiError(
            'SQLSTATE /private/path',
            status,
            reason === 'csrf' || reason === 'forbidden' ? { auth: reason } : { reason },
          )
        },
      },
    })
    actions.open('delete', row())
    assert.equal(await actions.confirm(), false)
    assert.ok(actions.error.value.startsWith(expected))
    assert.doesNotMatch(actions.error.value, /SQLSTATE|private/)
    assert.equal(actions.notice.value, '')
    assert.ok(actions.target.value)
    assert.equal(refreshes.length, 0)
    assert.equal(await actions.confirm(), false)
    assert.equal(writes, 1)
    assert.equal(actions.busy.value, false)
  })
test('cleanup failure after commit is confirmed deletion plus remediation warning, without resending', async (t) => {
  const { actions, refreshes } = setup(t, {
    client: { delete: async () => ({ data: { id: 4, deleted: true, avatar_cleanup: 'pending' } }) },
  })
  actions.open('delete', row())
  assert.equal(await actions.confirm(), true)
  assert.equal(actions.warning.value, true)
  assert.match(actions.notice.value, /Đã xóa.*chưa được dọn/)
  assert.equal(actions.error.value, '')
  assert.equal(refreshes.length, 1)
  assert.equal(await actions.confirm(), false)
})
test('list reload failure cannot turn a confirmed mutation into an uncertain write', async (t) => {
  const { actions, calls } = setup(t, {
    refresh: async () => {
      throw new Error('offline')
    },
  })
  actions.open('lock', row())
  assert.equal(await actions.confirm(), true)
  assert.match(actions.notice.value, /Đã khóa.*tải lại danh sách/)
  assert.equal(actions.error.value, '')
  assert.equal(actions.warning.value, true)
  assert.equal(calls.length, 1)
})
test('malformed mutation acknowledgements are treated as uncertain rather than success', async (t) => {
  for (const data of [
    { id: 5, status: 2 },
    { id: 4, status: 1 },
    { id: 4, deleted: false, avatar_cleanup: 'removed' },
    { id: 4, deleted: true, avatar_cleanup: 'unknown' },
  ]) {
    const { actions, refreshes } = setup(t, {
      client: { post: async () => ({ data }), delete: async () => ({ data }) },
    })
    actions.open('status' in data ? 'lock' : 'delete', row())
    assert.equal(await actions.confirm(), false)
    assert.match(actions.error.value, /Chưa xác định/)
    assert.equal(actions.notice.value, '')
    assert.equal(refreshes.length, 0)
  }
})
for (const fail of [false, true])
  test(`session/role change ignores late ${fail ? 'error' : 'success'} and aborts owned work`, async (t) => {
    const pending = deferred()
    let signal
    const { actions, key } = setup(t, {
      client: {
        post: (_route, _body, options) => {
          signal = options.signal
          return pending.promise
        },
      },
    })
    actions.open('lock', row())
    const work = actions.confirm()
    key.value = null
    assert.equal(signal.aborted, true)
    assert.equal(actions.target.value, null)
    assert.equal(actions.busy.value, false)
    if (fail) pending.reject(new ApiError('stale', 503))
    else pending.resolve({ data: { id: 4, status: 2 } })
    assert.equal(await work, false)
    assert.equal(actions.notice.value, '')
    assert.equal(actions.error.value, '')
    actions.open('delete', row())
    assert.equal(actions.target.value, null)
  })
test('unmount aborts and suppresses mutation completion; a different Admin starts with clean state', async (t) => {
  const pending = deferred()
  const { actions, scope, key } = setup(t, { client: { post: () => pending.promise } })
  actions.open('lock', row())
  const work = actions.confirm()
  scope.stop()
  pending.resolve({ data: { id: 4, status: 2 } })
  assert.equal(await work, false)
  assert.equal(actions.notice.value, '')
  key.value = 'admin:2:new'
  actions.open('lock', row())
  assert.equal(actions.target.value, null)
})

test('reset visibility depends only on pending flag across all three statuses', () => {
  for (const status of [0, 1, 2]) {
    assert.ok(companyAccountActions(pendingRow(status)).includes('reset-password'))
    assert.ok(!companyAccountActions(row(status)).includes('reset-password'))
  }
})
test('reset exact confirmation, cancellation and id-only success with current recipient', async (t) => {
  const { actions, calls, refreshes } = setup(t, {
    client: {
      post: async (route, body) => {
        calls.push({ route, body })
        return { data: { id: 4, email: 'current@actions.test', reset_requested: 0 } }
      },
    },
  })
  actions.open('reset-password', pendingRow(2))
  assert.equal(
    actions.confirmation.value.message,
    'Cấp lại mật khẩu cho hr4@actions.test? Mật khẩu mới sẽ được gửi qua email.',
  )
  actions.cancel()
  assert.equal(calls.length, 0)
  actions.open('reset-password', pendingRow())
  assert.equal(await actions.confirm(), true)
  assert.deepEqual(calls, [{ route: 'admin-company-account-reset-password', body: { id: 4 } }])
  assert.equal(actions.notice.value, 'Đã gửi mật khẩu mới tới current@actions.test.')
  assert.equal(refreshes.length, 1)
  assert.equal(actions.target.value, null)
  assert.ok(!Object.keys(actions).some((key) => /password/i.test(key)))
})
for (const outcome of ['unknown', 'not_submitted'])
  test(`reset mail failure ${outcome} retains target without auto replay; intentional reopen allowed`, async (t) => {
    let count = 0
    const { actions, refreshes } = setup(t, {
      client: {
        post: async () => {
          count++
          throw new ApiError('unsafe provider detail', 502, {
            reason: 'mail_failed',
            mail_outcome: outcome,
          })
        },
      },
    })
    actions.open('reset-password', pendingRow())
    assert.equal(await actions.confirm(), false)
    assert.ok(actions.error.value.startsWith('Không gửi được email, vui lòng thử lại.'))
    assert.ok(!actions.error.value.includes('unsafe'))
    assert.equal(actions.target.value.id, 4)
    await actions.confirm()
    assert.equal(count, 1)
    assert.equal(refreshes.length, 0)
    actions.cancel()
    actions.open('reset-password', pendingRow())
    await actions.confirm()
    assert.equal(count, 2)
  })
test('already processed reset closes stale confirmation, refreshes read and displays warning', async (t) => {
  const { actions, refreshes } = setup(t, {
    client: {
      post: async () => {
        throw new ApiError('conflict', 409, { reason: 'reset_not_pending' })
      },
    },
  })
  actions.open('reset-password', pendingRow())
  assert.equal(await actions.confirm(), false)
  assert.equal(actions.target.value, null)
  assert.equal(actions.warning.value, true)
  assert.match(actions.notice.value, /đã được xử lý/)
  assert.equal(refreshes.length, 1)
})
for (const failure of [
  new ApiError('network'),
  new ApiError('unknown commit', 503, { reason: 'reset_outcome_unknown' }),
  new ApiError('csrf', 403, { auth: 'csrf' }),
])
  test(`reset failure ${failure.status}/${failure.message} never auto replays`, async (t) => {
    let count = 0
    const { actions, refreshes } = setup(t, {
      client: {
        post: async () => {
          count++
          throw failure
        },
      },
    })
    actions.open('reset-password', pendingRow())
    await actions.confirm()
    await actions.confirm()
    assert.equal(count, 1)
    assert.equal(refreshes.length, 0)
    assert.equal(actions.notice.value, '')
    assert.ok(actions.error.value)
  })
test('reset duplicate guard, logout and late completion preserve empty session state', async (t) => {
  const pending = deferred()
  let count = 0
  const { actions, key } = setup(t, {
    client: {
      post: () => {
        count++
        return pending.promise
      },
    },
  })
  actions.open('reset-password', pendingRow())
  const work = actions.confirm()
  assert.equal(actions.busy.value, true)
  assert.equal(actions.cancel(), false)
  assert.equal(await actions.confirm(), false)
  key.value = null
  pending.resolve({ data: { id: 4, email: 'hr4@actions.test', reset_requested: 0 } })
  assert.equal(await work, false)
  assert.equal(count, 1)
  assert.equal(actions.target.value, null)
  assert.equal(actions.notice.value, '')
})
