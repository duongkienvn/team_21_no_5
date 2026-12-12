import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { useEmployees } from './employees.js'

function setup(t, request) {
  const scope = effectScope()
  t.after(() => scope.stop())
  return scope.run(() => useEmployees(request))
}

function pageResponse(page, items, total = 22) {
  return {
    success: true,
    code: 200,
    message: '',
    data: { items, pagination: { page, per_page: 20, total, total_pages: Math.ceil(total / 20) } },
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
    { id: 2, number: 21, skills: 'PHP, Vue' },
    { id: 1, number: 22, skills: '—' },
  ])
  await list.changePage(3)
  assert.deepEqual(requestedPages, [1, 2])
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
