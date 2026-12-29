import assert from 'node:assert/strict'
import test from 'node:test'
import dayjs from 'dayjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'
const { deviceOverviewTimestamp: display } = runtimeModules().load('components/DeviceOverview/deviceOverviewTimestamp.ts')
test('compact timestamps retain older dates, complete accessible time and epoch zero', () => {
  const now = dayjs('2026-12-10 10:00:00').valueOf()
  assert.equal(display('2026-12-10 09:30:05', now).short, '09:30:05')
  assert.equal(display('2026-10-27 10:46:56', now).short, '10-27 10:46')
  assert.equal(display('2026-10-27 10:46:56', now).full, '2026-10-27 10:46:56')
  assert.ok(display(0, now).datetime.startsWith('1970-01-01'))
  for (const value of [undefined, '', '--', 'not-a-date']) assert.equal(display(value, now), undefined)
})
