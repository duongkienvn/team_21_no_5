import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { ApiError } from '../services/api.js'
import { profileNameError, useHrProfile, hrProfileService } from './hr-profile.js'

const data = (name = 'HR fixture', avatar = null) => ({
  authenticated: true,
  identity: { id: 1, role: 'hr', company_id: 1, name, avatar, email: 'hr@example.test' },
  avatar,
  csrf_token: 'a'.repeat(64),
})
const settled = () => new Promise(setImmediate)
function setup(t, service, onSession) {
  const scope = effectScope(),
    owner = ref('hr:1')
  const state = scope.run(() => useHrProfile({ service, sessionKey: () => owner.value, onSession }))
  t.after(() => scope.stop())
  return { state, owner, scope }
}
test('display name Unicode boundaries, whitespace, controls and malformed text', () => {
  for (const invalid of ['', ' \u2003 ', [], null, '\ud800', 'A\nB', 'A\0B'])
    assert.equal(profileNameError(invalid), 'Hãy nhập tên hiển thị.')
  assert.equal(profileNameError('😀'.repeat(50)), '')
  assert.equal(profileNameError('ắ'.repeat(51)), 'Không nhập quá 50 ký tự.')
})
test('loading, load errors and explicit retry', async (t) => {
  let finish
  const { state } = setup(t, {
    load: () =>
      new Promise((r) => {
        finish = r
      }),
  })
  assert.equal(state.pending.value, 'load')
  assert.equal(state.profile.value, null)
  finish(data())
  await settled()
  assert.equal(state.name.value, 'HR fixture')
  assert.equal(state.pending.value, '')
  const failed = setup(t, {
    load: async () => {
      throw new Error('offline')
    },
  }).state
  await settled()
  assert.equal(failed.alert.value, 'offline')
  assert.equal(failed.profile.value, null)
  await failed.load()
  assert.equal(failed.alert.value, 'offline')
})
test('validation preserves name/file, canonical save updates header only after response, double submit blocked', async (t) => {
  let finish,
    calls = 0,
    applied
  const { state } = setup(
    t,
    {
      load: async () => data(),
      save: () => {
        calls++
        return new Promise((r) => {
          finish = r
        })
      },
    },
    (value) => {
      applied = value
    },
  )
  await settled()
  state.name.value = ' '
  await state.save()
  assert.equal(calls, 0)
  assert.ok(state.errors.value.name)
  state.name.value = '  New name  '
  const saving = state.save()
  await state.save()
  assert.equal(calls, 1)
  assert.equal(state.pending.value, 'save')
  assert.equal(applied.identity.name, 'HR fixture')
  finish(data('New name', 'new.png'))
  await saving
  assert.equal(applied.identity.name, 'New name')
  assert.equal(applied.avatar, 'new.png')
  assert.equal(state.success.value, 'Đã cập nhật hồ sơ.')
})
test('object URLs revoked on replacing/resetting file, success and scope disposal', async (t) => {
  const originalCreate = URL.createObjectURL,
    originalRevoke = URL.revokeObjectURL
  const revoked = []
  let count = 0
  URL.createObjectURL = () => `blob:${++count}`
  URL.revokeObjectURL = (url) => revoked.push(url)
  t.after(() => {
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
  })
  const { state, scope } = setup(t, { load: async () => data(), save: async () => data('Saved') })
  await settled()
  const image = new File(['test'], 'image.gif', { type: 'image/gif' })
  state.selectFile(image)
  assert.equal(state.preview.value, 'blob:1')
  state.selectFile(image)
  assert.deepEqual(revoked, ['blob:1'])
  await state.save()
  assert.deepEqual(revoked, ['blob:1', 'blob:2'])
  state.selectFile(new File(['bad'], 'bad.svg', { type: 'image/svg+xml' }))
  assert.ok(state.errors.value.avatar)
  assert.equal(state.file.value, null)
  state.selectFile(
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
  )
  assert.equal(state.errors.value.avatar, 'Avatar không vượt quá 2MB.')
  state.selectFile(image)
  scope.stop()
  assert.equal(revoked.at(-1), 'blob:3')
})
test('server field errors preserve draft/preview; cleanup warnings keep success', async (t) => {
  let fail = true
  const { state } = setup(t, {
    load: async () => data(),
    save: async () => {
      if (fail) throw new ApiError('Invalid', 422, { name: 'Server error' })
      return { ...data('Saved'), warning: 'Cleanup pending' }
    },
  })
  await settled()
  state.name.value = 'Draft'
  state.file.value = new File(['png'], 'a.png', { type: 'image/png' })
  await state.save()
  assert.equal(state.name.value, 'Draft')
  assert.ok(state.file.value)
  assert.equal(state.errors.value.name, 'Server error')
  assert.equal(state.uncertain.value, false)
  fail = false
  await state.save()
  assert.equal(state.warning.value, 'Cleanup pending')
  assert.equal(state.success.value, 'Đã cập nhật hồ sơ.')
})
test('lost response and CSRF require read-back before retry, no automatic mutation replay', async (t) => {
  for (const error of [
    new ApiError('lost'),
    new ApiError('unknown', 503, { reason: 'outcome_unknown' }),
    new ApiError('csrf', 403, { auth: 'csrf' }),
  ]) {
    let saves = 0,
      loads = 0
    const { state } = setup(t, {
      load: async () => {
        loads++
        return data(loads > 1 ? 'Persisted' : 'Before')
      },
      save: async () => {
        saves++
        throw error
      },
    })
    await settled()
    await state.save()
    await state.save()
    assert.equal(saves, 1)
    assert.equal(state.uncertain.value, true)
    assert.equal(state.success.value, '')
    await state.load()
    assert.equal(loads, 2)
    assert.equal(state.name.value, 'Persisted')
    assert.equal(state.uncertain.value, false)
    assert.equal(saves, 1)
  }
})

test('confirmed rollback metadata does not block an explicit save retry', async (t) => {
  let calls = 0
  const { state } = setup(t, {
    load: async () => data(),
    save: async () => {
      if (++calls === 1)
        throw new ApiError('Rollback', 503, {
          reason: 'profile_unavailable',
          avatar_cleanup: 'removed',
        })
      return data('Retry saved')
    },
  })
  await settled()
  await state.save()
  assert.equal(state.uncertain.value, false)
  await state.save()
  assert.equal(calls, 2)
  assert.equal(state.success.value, 'Đã cập nhật hồ sơ.')
})
for (const [label, status, response] of [
  ['malformed JSON', 200, () => new Response('<html>Interrupted response</html>', { status: 200 })],
  ['truncated JSON', 200, () => new Response('{"success":true,"data":', { status: 200 })],
  [
    'invalid envelope',
    201,
    () => Response.json({ message: 'Missing envelope fields' }, { status: 201 }),
  ],
  [
    'invalid envelope at upper 2xx boundary',
    299,
    () => Response.json({ success: true }, { status: 299 }),
  ],
  [
    'unsuccessful application acknowledgement',
    202,
    () =>
      Response.json(
        {
          success: false,
          code: 202,
          message: 'Unconfirmed save',
          data: null,
          errors: { reason: 'profile_unavailable', avatar: 'Unconfirmed avatar' },
        },
        { status: 202 },
      ),
  ],
]) {
  test(`HTTP ${status} ${label} requires successful reconciliation before another save`, async (t) => {
    const originalFetch = globalThis.fetch
    t.after(() => {
      globalThis.fetch = originalFetch
    })
    let saves = 0,
      loads = 0,
      acknowledgementError
    const envelope = (value) => ({
      success: true,
      code: 200,
      message: 'OK',
      data: value,
      errors: {},
    })
    globalThis.fetch = async (url, options) => {
      if (options.method === 'POST') {
        assert.match(url, /route=hr-profile-update/)
        saves++
        return saves === 1
          ? response()
          : Response.json(envelope(data('Saved after reconciliation')))
      }
      assert.match(url, /route=hr-profile/)
      loads++
      if (loads === 2)
        return Response.json(
          {
            success: false,
            code: 503,
            message: 'Read-back unavailable',
            data: null,
            errors: {},
          },
          { status: 503 },
        )
      return Response.json(envelope(data(loads === 1 ? 'Before' : 'Committed profile')))
    }
    const { state } = setup(t, {
      ...hrProfileService,
      save: async (...args) => {
        try {
          return await hrProfileService.save(...args)
        } catch (error) {
          acknowledgementError = error
          throw error
        }
      },
    })
    await settled()
    state.name.value = 'Draft'
    await state.save()
    assert.ok(acknowledgementError instanceof ApiError)
    assert.equal(acknowledgementError.status, status)
    assert.equal(saves, 1)
    assert.equal(loads, 1, 'a failed acknowledgement does not automatically reconcile or retry')
    assert.equal(state.uncertain.value, true)
    assert.equal(state.success.value, '')
    assert.equal(state.profile.value.name, 'Before')
    assert.equal(state.name.value, 'Draft')
    await state.save()
    assert.equal(saves, 1, 'another mutation is blocked before reconciliation')
    await state.load()
    assert.equal(state.alert.value, 'Read-back unavailable')
    assert.equal(state.uncertain.value, true)
    assert.equal(state.name.value, 'Draft')
    await state.save()
    assert.equal(saves, 1, 'failed reconciliation keeps mutations blocked')
    await state.load()
    assert.equal(state.uncertain.value, false)
    assert.equal(state.profile.value.name, 'Committed profile')
    assert.equal(saves, 1, 'successful reconciliation only reads the profile')
    await state.save()
    assert.equal(saves, 2, 'an explicit save is permitted after successful reconciliation')
    assert.equal(loads, 3)
    assert.equal(state.success.value, 'Đã cập nhật hồ sơ.')
  })
}

test('confirmed avatar storage failure permits an explicit retry without reconciliation', async (t) => {
  let saves = 0
  const { state } = setup(t, {
    load: async () => data(),
    save: async () => {
      if (++saves === 1)
        throw new ApiError('Storage unavailable', 503, { avatar: 'Cannot store avatar' })
      return data('Retry saved')
    },
  })
  await settled()
  await state.save()
  assert.equal(state.errors.value.avatar, 'Cannot store avatar')
  assert.equal(state.uncertain.value, false)
  await state.save()
  assert.equal(saves, 2)
  assert.equal(state.success.value, 'Đã cập nhật hồ sơ.')
})

test('responses cannot overwrite a changed session or disposed route', async (t) => {
  let finish,
    saved = 0
  const { state, owner, scope } = setup(
    t,
    {
      load: async () => data(),
      save: () =>
        new Promise((r) => {
          finish = r
        }),
    },
    () => saved++,
  )
  await settled()
  const saving = state.save()
  owner.value = null
  await nextTick()
  finish(data('Stale'))
  await saving
  assert.equal(state.profile.value, null)
  assert.equal(saved, 1)
  owner.value = 'hr:2'
  await settled()
  const savingAgain = state.save()
  scope.stop()
  finish(data('Disposed'))
  await savingAgain
  assert.equal(saved, 2)
})
test('multipart service allowlists name/file, forwards no identity fields or boundary', async (t) => {
  const original = globalThis.fetch
  t.after(() => {
    globalThis.fetch = original
  })
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, ...options }
    return Response.json({ success: true, code: 200, message: 'Saved', errors: {}, data: data() })
  }
  const image = new File(['png'], 'a.png', { type: 'image/png' })
  await hrProfileService.save('Name', image)
  assert.match(request.url, /route=hr-profile-update/)
  assert.deepEqual([...request.body.keys()], ['name', 'avatar'])
  assert.equal(request.headers.has('Content-Type'), false)
  assert.equal(request.credentials, 'include')
})
