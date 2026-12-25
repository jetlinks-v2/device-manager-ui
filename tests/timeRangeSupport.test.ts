import assert from 'node:assert/strict'
import test from 'node:test'

import {
  describeDeviceToolTimeRange,
  resolveDeviceToolTimeRange,
} from '../views/device/agentTools/timeRangeSupport.ts'

const fixedNow = new Date(2031, 5, 20, 12, 0, 0, 0).getTime()
const options = { now: () => fixedNow, invalidInputMessage: 'invalid range' }

test('custom uses the shared time contract with resolved endpoints and one clock', () => {
  const startTime = '2031-02-03T08:30:10.220+08:00'
  const endTime = '2031-02-03T09:30:10.220+08:00'
  const expected = { start: Date.parse(startTime), end: Date.parse(endTime) }
  assert.deepEqual(resolveDeviceToolTimeRange({ timeRange: 'custom', startTime, endTime }, options), expected)
  assert.deepEqual(resolveDeviceToolTimeRange({
    timeRange: 'custom', startTime: expected.start, endTime: expected.end,
  }, options), expected)
  assert.deepEqual(resolveDeviceToolTimeRange({
    timeRange: 'custom', startTime: 'now-1h', endTime: 'now',
  }, options), { start: fixedNow - 3600000, end: fixedNow })
})

test('custom never defaults, swaps boundaries or ignores the platform range limit', () => {
  for (const [endpoints, code] of [
    [{}, 'TIME_RANGE_INCOMPLETE'],
    [{ startTime: fixedNow }, 'TIME_RANGE_INCOMPLETE'],
    [{ endTime: fixedNow }, 'TIME_RANGE_INCOMPLETE'],
    [{ startTime: 'invalid', endTime: fixedNow }, 'TIME_RANGE_INVALID_VALUE'],
    [{ startTime: fixedNow, endTime: fixedNow }, 'TIME_RANGE_INVALID'],
    [{ startTime: fixedNow, endTime: fixedNow - 1 }, 'TIME_RANGE_INVALID'],
    [{ startTime: fixedNow, endTime: fixedNow + 90 * 86400000 + 1 }, 'TIME_RANGE_TOO_LARGE'],
  ] as const) {
    assert.throws(() => resolveDeviceToolTimeRange({ timeRange: 'custom', ...endpoints }, options), { code })
  }
})

test('resolves an explicit interval string and includes the complete end date', () => {
  const range = resolveDeviceToolTimeRange({
    timeRange: '2031-02-03 to 2031-02-05',
  }, options)

  assert.deepEqual(range, {
    start: new Date(2031, 1, 3, 0, 0, 0, 0).getTime(),
    end: new Date(2031, 1, 5, 23, 59, 59, 999).getTime(),
  })
})

test('resolves nested backend range objects and normalizes reversed boundaries', () => {
  const range = resolveDeviceToolTimeRange({
    timeRange: {
      result: {
        from: new Date(2031, 2, 8).getTime(),
        to: new Date(2031, 2, 6).getTime(),
      },
    },
  }, options)

  assert.equal(range.start, new Date(2031, 2, 6).getTime())
  assert.equal(range.end, new Date(2031, 2, 8).getTime())
})

test('repairs a date-time separator without confusing it with date math', () => {
  const repaired = resolveDeviceToolTimeRange({
    startTime: '2031-02-03||04:05:06+08:00',
    endTime: '2031-02-03||05:05:06+08:00',
  }, options)
  const dateMath = resolveDeviceToolTimeRange({
    startTime: '2031-02-03||+1d',
  }, options)

  assert.equal(repaired.start, Date.parse('2031-02-02T20:05:06Z'))
  assert.equal(repaired.end, Date.parse('2031-02-02T21:05:06Z'))
  assert.equal(dateMath.start, new Date(2031, 1, 4).getTime())
})

test('fails closed for an explicit malformed range instead of returning empty boundaries', () => {
  assert.throws(
    () => resolveDeviceToolTimeRange({ timeRange: 'not-a-time-range' }, options),
    /invalid range/,
  )
})

test('describes only resolved boundaries', () => {
  const range = { start: new Date(2031, 3, 2).getTime() }
  const description = describeDeviceToolTimeRange(range)

  assert.equal(description?.startTime, range.start)
  assert.equal(description?.endTime, undefined)
  assert.equal(typeof description?.startTimeText, 'string')
})
