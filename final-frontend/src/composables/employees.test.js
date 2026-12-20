import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope, ref } from 'vue'
import { useEmployees } from './employees.js'

function setup(t, request, sessionKey) {
  const scope = effectScope()
  t.after(() => scope.stop())
  return scope.run(() => useEmployees(request, sessionKey))
}

function pageResponse(page, items, total = 22, per_page = 10) {
  return {
    success: true,
    code: 200,
    message: '',
    data: {
      items,
      pagination: { page, per_page, total, total_pages: Math.max(1, Math.ceil(total / per_page)) },
    },
    errors: {},
  }
}

test('requests pages in source order and formats row numbers and skills', async (t) => {
  const requestedPages = []
  const list = setup(t, async (route, { params, signal }) => {
    assert.equal(route, 'employees')
    assert.ok(signal instanceof AbortSignal)
    requestedPages.push(params.page)
    if (params.page === 1) return pageResponse(1, [{ id: 22, skills: ['SQL'] }])
    return pageResponse(2, [
      { id: 2, skills: ['PHP', 'Vue'] },
      { id: 1, skills: [] },
    ])
  })
  await list.load()
  assert.equal(list.rows.value[0].number, 1)
  await list.changePage(2)
  assert.equal(list.pagination.value.total, 22)
  assert.deepEqual(list.rows.value, [
    { id: 2, number: 11, skills: 'PHP, Vue' },
    { id: 1, number: 12, skills: '—' },
  ])
  await list.changePage(4)
  assert.deepEqual(requestedPages, [1, 2])
})

test('search applies a snapshot, clear restores active, and page size resets the page', async (t) => {
  const requests = []
  const list = setup(t, async (_route, { params }) => {
    requests.push({ ...params })
    return pageResponse(params.page, [{ id: 10, skills: [] }], 22, params.per_page)
  })
  await list.load()
  await list.changePage(2)
  Object.assign(list.draft, {
    q: '  Trần %_ ',
    department: 3,
    job_title: 2,
    skill: ['PHP', 'JS'],
    status: [],
  })
  await list.search()
  list.draft.status.push(2)
  list.draft.q = 'unapplied'
  await list.changePage(2)
  await list.changePage(1, 20)
  assert.equal(list.pagination.value.per_page, 20)
  await list.changePage(2)
  assert.equal(list.rows.value[0].number, 21)
  await list.clear()
  assert.deepEqual(list.draft.status, [1])
  const base = { q: '', department: '', job_title: '', skill: '', status: '1', per_page: 10 }
  const filtered = {
    ...base,
    q: 'Trần %_',
    department: 3,
    job_title: 2,
    skill: 'PHP,JS',
    status: '',
  }
  assert.deepEqual(requests, [
    { ...base, page: 1 },
    { ...base, page: 2 },
    { ...filtered, page: 1 },
    { ...filtered, page: 2 },
    { ...filtered, page: 1, per_page: 20 },
    { ...filtered, page: 2, per_page: 20 },
    { ...base, page: 1, per_page: 20 },
  ])
})

test('a newer search aborts the old request and owns rows, loading and errors', async (t) => {
  const requests = []
  const list = setup(
    t,
    (_route, options) =>
      new Promise((resolve, reject) => requests.push({ ...options, resolve, reject })),
  )
  const older = list.load()
  list.draft.q = 'new'
  const newer = list.search()
  assert.equal(requests[0].signal.aborted, true)
  requests[0].reject(new Error('older request failed'))
  await older
  assert.equal(list.loading.value, true)
  assert.equal(list.error.value, false)
  requests[1].resolve(pageResponse(1, [{ id: 2, skills: [] }]))
  await newer
  assert.equal(list.rows.value[0].id, 2)
})

test('a session change clears tenant data immediately and replaces both requests', async (t) => {
  const session = ref('hr-a')
  const requests = []
  const list = setup(
    t,
    (route, { signal }) =>
      new Promise((resolve) => requests.push({ route, signal, owner: session.value, resolve })),
    () => session.value,
  )
  const aList = list.load()
  const aOptions = list.loadOptions()
  requests[0].resolve(pageResponse(1, [{ id: 1, skills: [] }]))
  requests[1].resolve({ data: { departments: [{ value: 1, label: 'Tenant A' }] } })
  await Promise.all([aList, aOptions])
  assert.equal(list.rows.value[0].id, 1)
  assert.equal(list.options.value.departments[0].value, 1)

  list.draft.department = 1
  const staleList = list.search()
  const staleOptions = list.loadOptions()
  session.value = 'hr-b'
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.options.value, null)
  assert.equal(list.draft.department, '')
  assert.ok(requests[2].signal.aborted && requests[3].signal.aborted)
  await Promise.resolve()
  assert.deepEqual(
    requests
      .slice(4)
      .map(({ route, owner }) => [route, owner])
      .sort(),
    [
      ['employee-filter-options', 'hr-b'],
      ['employees', 'hr-b'],
    ],
  )
  const bList = requests.find(({ route, owner }) => route === 'employees' && owner === 'hr-b')
  const bOptions = requests.find(
    ({ route, owner }) => route === 'employee-filter-options' && owner === 'hr-b',
  )
  bList.resolve(pageResponse(1, [{ id: 2, skills: [] }]))
  bOptions.resolve({ data: { departments: [{ value: 2, label: 'Tenant B' }] } })
  requests[2].resolve(pageResponse(1, [{ id: 1, skills: [] }]))
  requests[3].resolve({ data: { departments: [{ value: 1, label: 'Tenant A' }] } })
  await Promise.all([staleList, staleOptions])
  assert.equal(list.rows.value[0].id, 2)
  assert.equal(list.options.value.departments[0].value, 2)
})

test('options errors can be retried independently of the list', async (t) => {
  let attempts = 0
  const list = setup(t, async (route) => {
    if (route === 'employees') return pageResponse(1, [{ id: 1, skills: [] }])
    if (++attempts === 1) throw new Error('offline')
    return { data: { statuses: [{ value: 1, label: 'Đang làm' }] } }
  })
  await Promise.all([list.load(), list.loadOptions()])
  assert.equal(list.optionsError.value, true)
  assert.equal(list.rows.value[0].id, 1)
  await list.loadOptions()
  assert.equal(list.optionsError.value, false)
  assert.equal(list.options.value.statuses[0].label, 'Đang làm')
})

test('an empty result has zero employees and no error', async (t) => {
  const list = setup(t, async () => pageResponse(1, [], 0))
  await list.load()
  assert.deepEqual(list.rows.value, [])
  assert.equal(list.pagination.value.total, 0)
  assert.equal(list.error.value, false)
})

test('retry requests the failed page and replaces the error with its results', async (t) => {
  const pages = []
  const list = setup(t, async (_route, { params: { page } }) => {
    pages.push(page)
    if (pages.length === 2) throw new Error('offline')
    return pageResponse(page, [{ id: 23 - page, skills: [] }])
  })
  const pending = list.load()
  assert.equal(list.loading.value, true)
  await pending
  await list.changePage(2)
  assert.equal(list.error.value, true)
  await list.load()
  assert.deepEqual(pages, [1, 2, 2])
  assert.equal(list.error.value, false)
  assert.equal(list.loading.value, false)
  assert.equal(list.pagination.value.page, 2)
})
