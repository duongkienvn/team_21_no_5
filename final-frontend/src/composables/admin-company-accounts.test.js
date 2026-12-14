import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { setImmediate as flush } from 'node:timers/promises'
import { ApiError } from '../services/api.js'
import { useAdminCompanyAccounts, companyAccountAvatar } from './admin-company-accounts.js'

const response = ({ page = 1, per_page = 10 } = {}, total = 27) => ({
  data: {
    items: total
      ? [0, 1, 2].map((status) => ({
          id: status + 1,
          status,
          reset_requested: status === 1 ? 1 : 0,
          name: 'Nguyễn Văn An',
          email: 'hr@example.test',
          avatar: status ? 'missing.png' : null,
          created: '2026-12-01 08:30',
        }))
      : [],
    pagination: { page, per_page, total, total_pages: Math.max(1, Math.ceil(total / per_page)) },
  },
})
function setup(
  t,
  request = async (_route, { params }) => response(params),
  key = ref('admin:1:nonce'),
) {
  const scope = effectScope(),
    list = scope.run(() => useAdminCompanyAccounts(request, () => key.value))
  t.after(() => scope.stop())
  return { list, key, scope }
}
const deferred = () => {
  let resolve, reject
  const promise = new Promise((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
test('default filters, initial loading and empty initial rows', async (t) => {
  const pending = deferred(),
    calls = []
  const { list } = setup(t, (route, options) => {
    calls.push({ route, ...options })
    return pending.promise
  })
  assert.deepEqual({ ...list.filters }, { status: '', q: '', reset_requested: false })
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.error.value, '')
  const load = list.load()
  assert.equal(list.loading.value, true)
  assert.equal(calls[0].route, 'admin-company-accounts')
  assert.ok(calls[0].signal instanceof AbortSignal)
  assert.deepEqual(calls[0].params, {
    status: '',
    q: '',
    reset_requested: '0',
    page: 1,
    per_page: 10,
  })
  pending.resolve(response())
  await load
  assert.equal(list.loading.value, false)
  assert.equal(list.pagination.value.total, 27)
})
test('presenter keeps status text, pending flag, local registration date and safe avatar fallback', async (t) => {
  const { list } = setup(t)
  await list.load()
  assert.deepEqual(
    list.rows.value.map((r) => r.statusLabel),
    ['Chưa kích hoạt', 'Hoạt động', 'Bị khóa'],
  )
  assert.deepEqual(
    list.rows.value.map((r) => r.statusVariant),
    ['warning', 'success', 'danger'],
  )
  assert.deepEqual(
    list.rows.value.map((r) => r.reset_requested),
    [0, 1, 0],
  )
  assert.equal(list.rows.value[0].avatarUrl, '')
  assert.match(list.rows.value[1].avatarUrl, /\/avatar\/missing.png$/)
  assert.equal(list.rows.value[0].created, '2026-12-01 08:30')
})
test('avatar URLs are restricted to generated image basenames on API origin', () => {
  assert.equal(
    companyAccountAvatar('safe-avatar.JPG', 'https://api.example.test/sub/'),
    'https://api.example.test/sub/avatar/safe-avatar.JPG',
  )
  for (const value of [
    null,
    '',
    '../private.png',
    'https://bad.test/x.png',
    '//bad.test/x.jpg',
    'bad\\file.png',
    'a.svg',
    'x.png?x=1',
    'x.png#x',
    'a\0.png',
    'a.png\n',
    'x'.repeat(251) + '.png',
  ])
    assert.equal(companyAccountAvatar(value), '')
})
test('email/name searches and combined filters preserve status 0 and Unicode; draft edits do not fetch', async (t) => {
  const calls = []
  const { list } = setup(t, async (_, { params }) => {
    calls.push(params)
    return response(params)
  })
  await list.load()
  await list.changePage({ page: 3, perPage: 10 })
  list.filters.status = '0'
  list.filters.q = ' \tNguyễn Văn An\n'
  list.filters.reset_requested = true
  assert.equal(calls.length, 2)
  await list.applyFilters()
  assert.deepEqual(calls[2], {
    page: 1,
    per_page: 10,
    status: '0',
    q: 'Nguyễn Văn An',
    reset_requested: '1',
  })
  list.filters.q = 'company01@'
  await list.applyFilters()
  assert.equal(calls.at(-1).q, 'company01@')
  list.filters.q = 'unapplied'
  await list.changePage({ page: 2, perPage: 10 })
  assert.equal(calls.at(-1).q, 'company01@')
})
test('filter reset restores all defaults and page size 10', async (t) => {
  const { list } = setup(t)
  await list.changePage({ page: 2, perPage: 20 })
  Object.assign(list.filters, { status: '2', q: 'name', reset_requested: true })
  await list.applyFilters()
  await list.resetFilters()
  assert.deepEqual({ ...list.filters }, { status: '', q: '', reset_requested: false })
  assert.deepEqual(list.selection.value, {
    status: '',
    q: '',
    reset_requested: '0',
    page: 1,
    per_page: 10,
  })
})
test('page-size change resets page; row numbering continues; invalid/no-op pages do not fetch', async (t) => {
  let calls = 0
  const { list } = setup(t, async (_, { params }) => {
    calls++
    return response(params)
  })
  await list.load()
  await list.changePage({ page: 3, perPage: 10 })
  assert.equal(list.rows.value[0].position, 21)
  await list.changePage({ page: 3, perPage: 20 })
  assert.equal(list.pagination.value.page, 1)
  await list.changePage({ page: 2, perPage: 20 })
  assert.equal(list.rows.value[0].position, 21)
  for (const selection of [
    { page: 2, perPage: 20 },
    { page: 0, perPage: 10 },
    { page: 2, perPage: 5 },
    { page: 1000001, perPage: 10 },
  ])
    await list.changePage(selection)
  assert.equal(calls, 4)
})
test('oversized and NUL keywords show field error without requesting or losing previous results', async (t) => {
  let calls = 0
  const { list } = setup(t, async (_, { params }) => {
    calls++
    return response(params)
  })
  await list.load()
  for (const q of ['x'.repeat(101), 'a\0b']) {
    list.filters.q = q
    await list.applyFilters()
    assert.ok(list.fieldError.value)
    assert.equal(list.filters.q, q)
  }
  assert.equal(calls, 1)
  assert.equal(list.pagination.value.total, 27)
})
test('empty and out-of-range pages remain distinct from API failure', async (t) => {
  const { list } = setup(t, async (_, { params }) => response(params, 0))
  await list.load()
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.error.value, '')
  assert.equal(list.pagination.value.total, 0)
  await list.changePage({ page: 2, perPage: 10 })
  assert.equal(list.pagination.value.page, 2)
  assert.equal(list.pagination.value.total_pages, 1)
})
for (const status of [0, 503, 403])
  test(`API/network/authorization ${status} clears rows and supports explicit retry`, async (t) => {
    let fail = false
    const { list } = setup(t, async (_, { params }) => {
      if (fail) throw new ApiError('SQLSTATE private', status)
      return response(params)
    })
    await list.load()
    fail = true
    await list.changePage({ page: 2, perPage: 10 })
    assert.deepEqual(list.rows.value, [])
    assert.equal(list.pagination.value, undefined)
    assert.ok(list.error.value)
    assert.doesNotMatch(list.error.value, /SQLSTATE|private/)
    fail = false
    await list.load()
    assert.equal(list.pagination.value.page, 2)
    assert.equal(list.error.value, '')
  })
test('malformed list/pagination responses produce retryable error', async (t) => {
  for (const data of [
    {},
    { ...response().data, items: [null] },
    { ...response().data, items: [{ ...response().data.items[0], created: null }] },
    { items: [], pagination: { page: 1, per_page: 10, total: -1, total_pages: 1 } },
    { items: [], pagination: { page: 1, per_page: 20, total: 0, total_pages: 1 } },
  ]) {
    const { list } = setup(t, async () => ({ data }))
    await list.load()
    assert.ok(list.error.value)
    assert.deepEqual(list.rows.value, [])
  }
})
for (const staleFails of [false, true])
  test(`older ${staleFails ? 'failure' : 'success'} never replaces newer applied search`, async (t) => {
    const old = deferred()
    let count = 0,
      signal
    const { list } = setup(t, (_, options) => {
      if (++count === 1) {
        signal = options.signal
        return old.promise
      }
      return Promise.resolve(response(options.params, 0))
    })
    const first = list.load()
    list.filters.q = 'new'
    await list.applyFilters()
    assert.equal(signal.aborted, true)
    if (staleFails) old.reject(new Error('old'))
    else old.resolve(response())
    await first
    assert.equal(list.pagination.value.total, 0)
    assert.equal(list.selection.value.q, 'new')
    assert.equal(list.error.value, '')
  })
test('identical in-flight request is deduplicated and old completion cannot stop current loading', async (t) => {
  const old = deferred(),
    current = deferred()
  let calls = 0
  const { list } = setup(t, () => (++calls === 1 ? old.promise : current.promise))
  const first = list.load()
  await list.load()
  assert.equal(calls, 1)
  list.filters.q = 'new'
  const second = list.applyFilters()
  old.resolve(response())
  await first
  assert.equal(list.loading.value, true)
  current.resolve(response())
  await second
  assert.equal(list.loading.value, false)
})
test('logout/role changes clear sensitive results and abort late responses; a new Admin loads defaults once', async (t) => {
  const old = deferred()
  let calls = 0,
    signal
  const { list, key } = setup(t, (_, options) => {
    calls++
    signal = options.signal
    return calls === 1 ? old.promise : Promise.resolve(response(options.params))
  })
  const load = list.load()
  key.value = null
  assert.equal(signal.aborted, true)
  assert.deepEqual(list.rows.value, [])
  old.resolve(response())
  await load
  await list.load()
  assert.equal(calls, 1)
  assert.equal(list.pagination.value, undefined)
  key.value = 'admin:2:newnonce'
  await flush()
  assert.equal(calls, 2)
  assert.equal(list.pagination.value.page, 1)
})
test('unmount aborts owned work and suppresses late results/errors', async (t) => {
  for (const fail of [false, true]) {
    const pending = deferred()
    let signal
    const { list, scope } = setup(t, (_, options) => {
      signal = options.signal
      return pending.promise
    })
    const load = list.load()
    scope.stop()
    assert.equal(signal.aborted, true)
    if (fail) pending.reject(new Error('late'))
    else pending.resolve(response())
    await load
    assert.deepEqual(list.rows.value, [])
    assert.equal(list.error.value, '')
    assert.equal(list.loading.value, false)
  }
})

test('mutation refresh preserves applied filters/size, clamps an empty final page and does not apply draft edits', async (t) => {
  let total = 21
  const calls = []
  const { list } = setup(t, async (_, { params }) => {
    calls.push(params)
    return response(params, total)
  })
  Object.assign(list.filters, { status: '1', q: 'applied', reset_requested: true })
  await list.applyFilters()
  await list.changePage({ page: 1, perPage: 20 })
  await list.changePage({ page: 2, perPage: 20 })
  list.filters.q = 'draft'
  total = 20
  await list.refreshAfterAction()
  assert.equal(list.pagination.value.page, 1)
  assert.deepEqual(
    calls.slice(-2),
    [2, 1].map((page) => ({ page, per_page: 20, status: '1', q: 'applied', reset_requested: '1' })),
  )
  assert.equal(list.filters.q, 'draft')
})

test('confirmed mutation refresh aborts an identical earlier read instead of accepting its old data', async (t) => {
  const pending = deferred()
  let count = 0,
    oldSignal
  const { list } = setup(t, (_, { params, signal }) => {
    if (++count === 1) {
      oldSignal = signal
      return pending.promise
    }
    return Promise.resolve(response(params, 20))
  })
  const old = list.load()
  await list.refreshAfterAction()
  assert.equal(oldSignal.aborted, true)
  assert.equal(count, 2)
  pending.resolve(response())
  await old
  assert.equal(list.pagination.value.total, 20)
})

test('mutation refresh recovers an empty page even when a concurrent deletion leaves a stale positive count', async (t) => {
  const calls = []
  const { list } = setup(t, async (_, { params }) => {
    calls.push(params.page)
    const result = response(params, 21)
    if (params.page === 2) result.data.items = []
    return result
  })
  await list.changePage({ page: 1, perPage: 20 })
  await list.changePage({ page: 2, perPage: 20 })
  await list.refreshAfterAction()
  assert.deepEqual(calls.slice(-2), [2, 1])
  assert.equal(list.pagination.value.page, 1)
  assert.ok(list.rows.value.length)
})
