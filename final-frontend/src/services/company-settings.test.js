import assert from 'node:assert/strict'
import test from 'node:test'
import { createCompanySettingsService } from './company-settings.js'

const settings = {
  name: 'Công ty mẫu',
  work_start: '08:00',
  work_end: '17:00',
  break_start: null,
  break_end: null,
  work_days: [1, 4],
  late_grace_minutes: 0,
  annual_leave_days: 12.5,
}

test('uses the authenticated client routes and sends only editable settings', async () => {
  const signal = new AbortController().signal
  const calls = []
  const stored = { code: 'DEMO', ...settings }
  const api = createCompanySettingsService({
    async get(...args) {
      calls.push(['GET', ...args])
      return { data: stored }
    },
    async post(route, body, options) {
      calls.push(['POST', route, body, options])
      return { data: route === 'company-settings' ? stored : settings }
    },
  })
  const input = { ...stored, id: 17, company_id: 23 }
  assert.deepEqual(await api.load(signal), stored)
  assert.deepEqual(await api.validate(input, signal), settings)
  assert.deepEqual(await api.save(input, signal), stored)
  assert.deepEqual(calls, [
    ['GET', 'company-settings', { signal }],
    ['POST', 'company-settings-validate', settings, { signal }],
    ['POST', 'company-settings', settings, { signal }],
  ])
})

test('a malformed save acknowledgement is treated as an uncertain response', async () => {
  const api = createCompanySettingsService({
    async post() {
      return { data: { code: 'DEMO' } }
    },
  })
  await assert.rejects(api.save(settings), { status: 502 })
})
