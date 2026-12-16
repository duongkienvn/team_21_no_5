import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flushPromises } from 'node:timers/promises'
import { effectScope, ref } from 'vue'
import { useDepartments } from './departments.js'

function setup(t, request, sessionKey) {
  const scope = effectScope()
  t.after(() => scope.stop())
  return { scope, list: scope.run(() => useDepartments(request, sessionKey)) }
}

function response(page = 1, perPage = 10, total = 25) {
  return {
    data: {
      items: total ? [{ id: 26 - page, manager_name: null, employee_count: 0 }] : [],
      pagination: {
        page,
        per_page: perPage,
        total,
        total_pages: Math.max(1, Math.ceil(total / perPage)),
      },
    },
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}

test('department pagination formats offset, nullable manager and zero count; size change resets page', async (t) => {
  const requests = []
  const { list } = setup(t, async (route, { params, signal }) => {
    assert.equal(route, 'departments')
    assert.ok(signal instanceof AbortSignal)
    requests.push(params)
    return response(params.page, params.per_page)
  })
  await list.load()
  assert.equal(list.rows.value[0].position, 1)
  await list.changePage({ page: 3, perPage: 10 })
  assert.deepEqual(list.rows.value, [
    { id: 23, position: 21, manager_name: '—', employee_count: 0 },
  ])
  await list.changePage({ page: 3, perPage: 20 })
  assert.equal(list.pagination.value.page, 1)
  await list.changePage({ page: 2, perPage: 20 })
  assert.equal(list.rows.value[0].position, 21)
  assert.deepEqual(requests, [
    { page: 1, per_page: 10 },
    { page: 3, per_page: 10 },
    { page: 1, per_page: 20 },
    { page: 2, per_page: 20 },
  ])
})

test('loading hides previous rows and metadata, failure stays clear, retry loads the failed page', async (t) => {
  const failed = deferred()
  let count = 0
  const { list } = setup(t, async (_route, { params }) => {
    if (++count === 2) return failed.promise
    return response(params.page)
  })
  await list.load()
  const pending = list.changePage({ page: 2, perPage: 10 })
  assert.equal(list.loading.value, true)
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value, undefined)
  failed.reject(new Error('offline'))
  await pending
  assert.equal(list.loading.value, false)
  assert.equal(list.error.value, true)
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value, undefined)
  await list.load()
  assert.equal(list.error.value, false)
  assert.equal(list.pagination.value.page, 2)
})

test('empty and malformed responses have distinct states and retry remains available', async (t) => {
  let invalid = true
  const { list } = setup(t, async () => (invalid ? { data: {} } : response(1, 10, 0)))
  await list.load()
  assert.equal(list.error.value, true)
  assert.equal(list.pagination.value, undefined)
  invalid = false
  await list.load()
  assert.equal(list.error.value, false)
  assert.equal(list.loading.value, false)
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value.total, 0)
})

test('a stale success or failure cannot replace the latest page even if request ignores abort', async (t) => {
  for (const staleFails of [false, true]) {
    const old = deferred()
    let count = 0,
      oldSignal
    const { list } = setup(t, async (_route, { params, signal }) => {
      if (++count === 1) {
        oldSignal = signal
        return old.promise
      }
      return response(params.page)
    })
    const pending = list.load()
    await list.changePage({ page: 2, perPage: 10 })
    assert.equal(oldSignal.aborted, true)
    if (staleFails) old.reject(new Error('stale failure'))
    else old.resolve(response(1))
    await pending
    assert.equal(list.pagination.value.page, 2)
    assert.equal(list.rows.value[0].position, 11)
    assert.equal(list.loading.value, false)
    assert.equal(list.error.value, false)
  }
})

test('an old request finishing cannot stop the current loading state', async (t) => {
  const old = deferred(),
    current = deferred()
  let count = 0
  const { list } = setup(t, () => (++count === 1 ? old.promise : current.promise))
  const first = list.load()
  const second = list.changePage({ page: 2, perPage: 10 })
  old.resolve(response(1))
  await first
  assert.equal(list.loading.value, true)
  assert.equal(list.pagination.value, undefined)
  current.resolve(response(2))
  await second
  assert.equal(list.pagination.value.page, 2)
})

test('search resets the page and ignores a stale keyword; reload corrects an empty last page', async (t) => {
  const slowSearch = deferred()
  const paramsSeen = []
  const { list } = setup(t, async (_route, { params }) => {
    paramsSeen.push(params)
    if (params.q === 'HCNS') return slowSearch.promise
    if (params.page === 2) return { data: { ...response(2, 20, 20).data, items: [] } }
    return response(params.page, params.per_page, 20)
  })
  await list.changePage({ page: 2, perPage: 20 })
  list.keyword.value = ' HCNS '
  const pending = list.search()
  list.keyword.value = 'Kế toán'
  await list.search()
  slowSearch.resolve(response(1, 20, 1))
  await pending
  assert.equal(list.pagination.value.total, 20)
  assert.equal(list.filters.value.q, 'Kế toán')
  await list.changePage({ page: 2, perPage: 20 })
  assert.equal(list.pagination.value.page, 1)
  list.keyword.value = ''
  await list.search()
  assert.deepEqual(paramsSeen, [
    { page: 1, per_page: 20 },
    { page: 1, per_page: 20, q: 'HCNS' },
    { page: 1, per_page: 20, q: 'Kế toán' },
    { page: 2, per_page: 20, q: 'Kế toán' },
    { page: 1, per_page: 20, q: 'Kế toán' },
    { page: 1, per_page: 20 },
  ])
})

test('logout clears tenant data synchronously and blocks a late response', async (t) => {
  const key = ref('hr:1:1:token')
  const late = deferred()
  let count = 0,
    signal
  const { list } = setup(
    t,
    async (_route, options) => {
      signal = options.signal
      return ++count === 1 ? response() : late.promise
    },
    () => key.value,
  )
  await list.load()
  assert.equal(list.rows.value.length, 1)
  const pending = list.changePage({ page: 2, perPage: 10 })
  key.value = null
  assert.equal(signal.aborted, true)
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value, undefined)
  late.resolve(response(2))
  await pending
  await list.load()
  assert.equal(count, 2, 'no unauthenticated load')
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.error.value, false)
})

test('switching accounts clears loaded data immediately and starts at page one', async (t) => {
  const key = ref('tenant-a')
  const nextTenant = deferred()
  const paramsSeen = []
  const { list } = setup(
    t,
    async (_route, { params }) => {
      paramsSeen.push(params)
      return key.value === 'tenant-a' ? response(params.page) : nextTenant.promise
    },
    () => key.value,
  )
  await list.changePage({ page: 3, perPage: 10 })
  key.value = 'tenant-b'
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value, undefined)
  assert.equal(list.loading.value, true)
  nextTenant.resolve(response(1, 10, 11))
  await flushPromises()
  assert.equal(list.pagination.value.total, 11)
  assert.deepEqual(paramsSeen, [
    { page: 3, per_page: 10 },
    { page: 1, per_page: 10 },
  ])
})

test('disposing the view aborts and clears state; a late response cannot repopulate it', async (t) => {
  const late = deferred()
  let signal
  const { list, scope } = setup(t, async (_route, options) => {
    signal = options.signal
    return late.promise
  })
  const pending = list.load()
  scope.stop()
  assert.equal(signal.aborted, true)
  late.resolve(response())
  await pending
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value, undefined)
  assert.equal(list.loading.value, false)
})
