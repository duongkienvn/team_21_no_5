import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { effectScope, ref } from 'vue'
import { ApiError } from '../services/api.js'
import { useDepartmentCreate, validateDepartment } from './department-create.js'

const valid = () => ({ code: 'CRT01', name: 'Phòng mới', manager_id: '', description: '' })
const saved = (body) => ({
  success: true,
  code: 201,
  data: { id: 99, code: body.code, name: body.name },
})
const deferred = () => {
  let resolve, reject
  const promise = new Promise((accept, fail) => {
    resolve = accept
    reject = fail
  })
  return { promise, resolve, reject }
}
function setup(t, options = {}) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() =>
    useDepartmentCreate({
      request: {
        get: async () => ({ data: { items: [] } }),
        post: async (_route, body) => saved(body),
      },
      ...options,
    }),
  )
  Object.assign(state.form, valid())
  return { state, scope }
}

test('normalizes Unicode whitespace before counting code points and maps nullable manager', () => {
  const input = {
    code: '\uFEFF CRT1234567\u00A0',
    name: '\u3000' + '😀'.repeat(100) + '\uFEFF',
    description: '\u2009' + 'ắ'.repeat(500) + '\u202F',
    manager_id: '',
  }
  const result = validateDepartment(input)
  assert.deepEqual(result.errors, {})
  assert.deepEqual(result.department, {
    code: 'CRT1234567',
    name: '😀'.repeat(100),
    description: 'ắ'.repeat(500),
    manager_id: null,
  })
  assert.equal(validateDepartment({ ...valid(), manager_id: '21' }).department.manager_id, 21)
  assert.equal(validateDepartment({ ...valid(), description: null }).department.description, null)
})

test('validation distinguishes required, length, format and invalid field types', () => {
  for (const [field, value, message] of [
    ['code', '\u00A0\uFEFF', 'Hãy nhập mã phòng ban.'],
    ['code', 'A'.repeat(11), 'Không nhập quá 10 ký tự.'],
    ['code', 'lower', 'Mã chỉ gồm chữ in hoa và số.'],
    ['name', '\u3000', 'Hãy nhập tên phòng ban.'],
    ['name', '😀'.repeat(101), 'Không nhập quá 100 ký tự.'],
    ['description', '😀'.repeat(501), 'Không nhập quá 500 ký tự.'],
  ])
    assert.equal(validateDepartment({ ...valid(), [field]: value }).errors[field], message)
  for (const field of ['code', 'name', 'description']) {
    for (const value of [[], {}, true, false, 10]) {
      assert.ok(
        validateDepartment({ ...valid(), [field]: value }).errors[field],
        field + ': ' + JSON.stringify(value),
      )
    }
  }
  for (const value of [true, false, [], {}, '1e1', '0', -1, 0, 1.5, Number.MAX_VALUE]) {
    assert.equal(
      validateDepartment({ ...valid(), manager_id: value }).errors.manager_id,
      'Trưởng phòng không hợp lệ.',
    )
  }
})

test('manager loading, mapping, empty state, safe error and explicit retry', async (t) => {
  const pending = deferred()
  let calls = 0
  const { state } = setup(t, {
    request: {
      get: async (route, { signal }) => {
        assert.equal(route, 'department-manager-options')
        assert.ok(signal instanceof AbortSignal)
        calls++
        if (calls === 1) return pending.promise
        if (calls === 2) throw new ApiError('SQLSTATE password=secret', 500)
        return { data: { items: [] } }
      },
    },
  })
  const loading = state.refreshManagers()
  assert.equal(state.loadingManagers.value, true)
  pending.resolve({ data: { items: [{ id: 1, code: 'NV01', name: 'Một' }] } })
  await loading
  assert.deepEqual(state.managerOptions.value, [
    { value: '', label: 'Chưa chỉ định trưởng phòng' },
    { value: 1, label: 'NV01 – Một' },
  ])
  await state.refreshManagers()
  assert.equal(state.managers.value.length, 0)
  assert.match(state.managerError.value, /Không thể tải/)
  assert.doesNotMatch(state.managerError.value, /SQLSTATE|password|secret/)
  await state.refreshManagers()
  assert.equal(state.managerError.value, '')
  assert.equal(state.loadingManagers.value, false)
  assert.deepEqual(state.managers.value, [])
  assert.equal(calls, 3)
})

test('submit sends the whitelist payload once and reports confirmed success for navigation', async (t) => {
  const pending = deferred()
  let calls = 0,
    received,
    created
  const { state } = setup(t, {
    request: {
      post: async (route, body) => {
        assert.equal(route, 'departments')
        calls++
        received = body
        return pending.promise
      },
    },
    onCreated: (data) => {
      created = data
    },
  })
  Object.assign(state.form, {
    ...valid(),
    code: ' CRT01 ',
    name: ' Phòng mới ',
    manager_id: '1',
    description: ' Mô tả ',
    company_id: 999,
  })
  const saving = state.submit()
  assert.equal(state.saving.value, true)
  assert.equal(await state.submit(), false)
  assert.equal(calls, 1)
  assert.deepEqual(received, {
    code: 'CRT01',
    name: 'Phòng mới',
    manager_id: 1,
    description: 'Mô tả',
  })
  pending.resolve(saved(received))
  assert.equal(await saving, true)
  assert.deepEqual(created, saved(received).data)
  assert.equal(state.created.value.name, 'Phòng mới')
  assert.equal(await state.submit(), false, 'confirmed creation cannot be submitted twice')
})

test('validation replaces old errors, editing clears the field and server errors remain safe', async (t) => {
  let calls = 0
  const { state } = setup(t, {
    request: {
      post: async () => {
        calls++
        throw new ApiError('SQL internal error', 422, {
          code: 'Mã phòng ban đã tồn tại.',
          name: 'SQLSTATE private',
          company_id: 'private',
        })
      },
    },
  })
  state.form.code = ''
  assert.equal(await state.submit(), false)
  assert.equal(calls, 0)
  assert.equal(state.errors.value.code, 'Hãy nhập mã phòng ban.')
  state.form.code = 'CRT02'
  assert.equal(state.errors.value.code, undefined)
  await state.submit()
  assert.deepEqual(state.errors.value, {
    code: 'Mã phòng ban đã tồn tại.',
    name: 'Thông tin không hợp lệ.',
  })
  assert.doesNotMatch(state.saveError.value, /SQL|private/)
  state.form.name = ''
  await state.submit()
  assert.deepEqual(
    state.errors.value,
    { name: 'Hãy nhập tên phòng ban.' },
    'a fresh validation cannot retain a previous duplicate error',
  )
  assert.equal(state.form.code, 'CRT02')
})

test('edit loads detail and requires an explicit replacement or clearing of a former manager', async (t) => {
  const updates = []
  const { state } = setup(t, {
    id: 20,
    request: {
      get: async (route, options) => {
        if (route === 'department-manager-options') return { data: { items: [] } }
        assert.equal(route, 'department')
        assert.deepEqual(options.params, { id: 20 })
        return { data: { ...valid(), id: 20, manager_id: 3, manager_name: 'Nhân viên cũ' } }
      },
      put: async (route, body, options) => {
        updates.push({ route, body, params: options.params })
        return { success: true, code: 200, data: { id: 20, ...body } }
      },
    },
  })
  await Promise.all([state.refreshDetail(), state.refreshManagers()])
  assert.equal(state.invalidManager.value, true)
  assert.equal(state.form.manager_id, 3)
  assert.equal(await state.submit(), false)
  assert.equal(updates.length, 0)
  assert.equal(state.errors.value.manager_id, 'Trưởng phòng không hợp lệ.')
  state.form.manager_id = ''
  assert.equal(await state.submit(), true)
  assert.deepEqual(updates, [
    { route: 'department', body: { ...valid(), manager_id: null }, params: { id: 20 } },
  ])
})

test('reused edit route discards a late detail response for the previous ID', async (t) => {
  const id = ref(1)
  const oldDetail = deferred()
  let oldSignal
  const { state } = setup(t, {
    id,
    request: {
      get: (route, { params, signal }) => {
        if (route === 'department-manager-options') return Promise.resolve({ data: { items: [] } })
        if (params.id === 1) {
          oldSignal = signal
          return oldDetail.promise
        }
        return Promise.resolve({ data: { ...valid(), id: 2, code: 'PK2' } })
      },
    },
  })
  const firstLoad = state.refreshDetail()
  id.value = 2
  assert.equal(oldSignal.aborted, true)
  await flush()
  assert.equal(state.form.code, 'PK2')
  oldDetail.resolve({ data: { ...valid(), id: 1, code: 'PK1' } })
  await firstLoad
  assert.equal(state.form.code, 'PK2')
  assert.equal(state.loadingDetail.value, false)
})

test('network failure preserves the form, exposes uncertainty and never retries POST', async (t) => {
  let calls = 0
  const { state } = setup(t, {
    request: {
      post: async () => {
        calls++
        throw new ApiError('network', 0)
      },
    },
  })
  const before = { ...state.form }
  await state.submit()
  assert.deepEqual({ ...state.form }, before)
  assert.equal(state.uncertain.value, true)
  assert.equal(state.created.value, null)
  assert.match(state.saveError.value, /kiểm tra danh sách/)
  await state.submit()
  assert.equal(calls, 1)
})

test('checking a lost create response looks up the exact submitted code and preserves newer edits', async (t) => {
  const requests = []
  let writes = 0
  const { state } = setup(t, {
    request: {
      post: async () => {
        writes++
        throw new ApiError('network', 0)
      },
      get: async (route, { params }) => {
        requests.push([route, params])
        if (route === 'department')
          return { data: { ...valid(), id: 99, description: null, manager_id: null } }
        return {
          data: {
            items: params.page === 1 ? [{ code: 'CRT010', id: 100 }] : [{ code: 'CRT01', id: 99 }],
            pagination: { total_pages: 2 },
          },
        }
      },
    },
  })
  await state.submit()
  state.form.name = 'Bản nháp tiếp theo'
  await state.checkSave()
  assert.deepEqual(requests, [
    ['departments', { q: 'CRT01', page: 1, per_page: 20 }],
    ['departments', { q: 'CRT01', page: 2, per_page: 20 }],
    ['department', { id: 99 }],
  ])
  assert.match(state.saveCheck.value, /Dữ liệu hiện tại khớp/)
  assert.equal(state.form.name, 'Bản nháp tiếp theo')
  assert.equal(state.created.value, null)
  assert.equal(await state.submit(), false)
  assert.equal(writes, 1)
})

test('checking a lost edit response reads by ID and a mismatch keeps the write blocked', async (t) => {
  const { state } = setup(t, {
    id: 99,
    request: {
      get: async (route, { params }) => {
        assert.equal(route, 'department')
        assert.deepEqual(params, { id: 99 })
        return { data: { ...valid(), id: 99, manager_id: null } }
      },
      put: async () => {
        throw new ApiError('network', 0)
      },
    },
  })
  await state.refreshDetail()
  state.form.description = 'Mô tả đã gửi'
  await state.submit()
  await state.checkSave()
  assert.match(state.saveCheck.value, /khác với thông tin đã gửi/)
  assert.equal(state.form.description, 'Mô tả đã gửi')
  assert.equal(state.uncertain.value, true)
  assert.equal(await state.submit(), false)
})

test('malformed success, interrupted POST and server failures cannot claim success or leak internals', async (t) => {
  for (const outcome of [
    { success: true, code: 201, data: { name: 'Phòng mới' } },
    { success: true, code: 200, data: { id: 1, code: 'CRT01', name: 'Phòng mới' } },
    new ApiError('SQLSTATE config password', 500),
    new DOMException('aborted', 'AbortError'),
  ]) {
    let navigated = false
    const { state } = setup(t, {
      request: {
        post: async () => {
          if (outcome instanceof Error) throw outcome
          return outcome
        },
      },
      onCreated: () => {
        navigated = true
      },
    })
    await state.submit()
    assert.equal(navigated, false)
    assert.equal(state.created.value, null)
    assert.equal(state.uncertain.value, true)
    assert.doesNotMatch(state.saveError.value, /SQLSTATE|password|config/)
  }
})

test('CSRF and session errors are distinct from unknown write outcomes and preserve form', async (t) => {
  for (const [reason, pattern] of [
    ['csrf', /bảo mật/],
    ['invalid_session', /hết hạn/],
    ['forbidden', /không có quyền/],
  ]) {
    const { state } = setup(t, {
      request: {
        post: async () => {
          throw new ApiError('internal', 403, { auth: reason })
        },
      },
    })
    await state.submit()
    assert.match(state.saveError.value, pattern)
    assert.equal(state.uncertain.value, false)
    assert.equal(state.form.name, valid().name)
    assert.equal(state.created.value, null)
  }
})

test('switching session aborts and clears manager options; stale success or failure cannot overwrite', async (t) => {
  for (const fails of [false, true]) {
    const key = ref('tenant-a'),
      old = deferred(),
      current = deferred()
    let count = 0,
      oldSignal
    const { state } = setup(t, {
      sessionKey: () => key.value,
      request: {
        get: async (_route, { signal }) => {
          if (++count === 1) {
            oldSignal = signal
            return old.promise
          }
          return current.promise
        },
      },
    })
    const first = state.refreshManagers()
    key.value = 'tenant-b'
    assert.equal(oldSignal.aborted, true)
    assert.deepEqual(state.managers.value, [])
    assert.equal(state.form.code, '')
    if (fails) old.reject(new Error('old tenant'))
    else old.resolve({ data: { items: [{ id: 1 }] } })
    await first
    assert.equal(state.loadingManagers.value, true)
    assert.equal(state.managerError.value, '')
    current.resolve({ data: { items: [{ id: 21, code: 'NV01', name: 'New tenant' }] } })
    await flush()
    assert.equal(state.managers.value[0].id, 21)
  }
})

test('loaded manager options are cleared synchronously on logout', async (t) => {
  const key = ref('tenant-a')
  const { state } = setup(t, {
    sessionKey: () => key.value,
    request: { get: async () => ({ data: { items: [{ id: 1 }] } }) },
  })
  await state.refreshManagers()
  key.value = null
  assert.deepEqual(state.managers.value, [])
  assert.equal(state.form.name, '')
  await state.refreshManagers()
  assert.equal(state.loadingManagers.value, false)
})

test('a late POST from a previous session cannot navigate, show success or replace new errors', async (t) => {
  for (const fails of [false, true]) {
    const key = ref('tenant-a'),
      pending = deferred()
    let navigated = false
    const { state } = setup(t, {
      sessionKey: () => key.value,
      request: {
        get: async () => ({ data: { items: [] } }),
        post: () => pending.promise,
      },
      onCreated: () => {
        navigated = true
      },
    })
    const body = validateDepartment(state.form).department
    const first = state.submit()
    key.value = 'tenant-b'
    state.form.name = 'New tenant form'
    if (fails) pending.reject(new ApiError('old duplicate', 422, { name: 'old error' }))
    else pending.resolve(saved(body))
    await first
    assert.equal(navigated, false)
    assert.equal(state.created.value, null)
    assert.equal(state.form.name, 'New tenant form')
    assert.equal(state.saveError.value, '')
    assert.equal(state.saving.value, false)
  }
})

test('unmount aborts reads and ignores a POST acknowledgement without claiming rollback', async (t) => {
  const read = deferred(),
    write = deferred()
  let signal,
    navigated = false
  const { state, scope } = setup(t, {
    request: {
      get: (_route, options) => {
        signal = options.signal
        return read.promise
      },
      post: () => write.promise,
    },
    onCreated: () => {
      navigated = true
    },
  })
  const reading = state.refreshManagers(),
    posting = state.submit()
  scope.stop()
  assert.equal(signal.aborted, true)
  read.resolve({ data: { items: [{ id: 1 }] } })
  write.resolve(saved(valid()))
  await Promise.all([reading, posting])
  assert.deepEqual(state.managers.value, [])
  assert.equal(navigated, false)
  assert.equal(state.created.value, null)
})
