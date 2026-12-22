import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const modules = runtimeModules({ '@jetlinks-web-core/locales': { global: { t: key => key } } })
const { extractRows, formatApiTime } = modules.load('utils/managementRecords.ts')
test('product and device list envelopes retain zero and false payloads', () => {
  const rows = [{ id: 'zero', value: 0 }, { id: 'false', value: false }, { id: 'empty', value: '' }]
  for (const envelope of [rows, { data: rows }, { records: rows }, { result: rows }]) assert.equal(extractRows(envelope), rows)
  for (const envelope of [null, undefined, {}, { data: null }, { result: {} }]) assert.deepEqual(extractRows(envelope), [])
})
test('time formatting preserves epoch zero and invalid values with explicit empty fallback', () => {
  const epoch = new Date(0), pad = value => String(value).padStart(2, '0')
  assert.equal(formatApiTime(0), `${epoch.getFullYear()}-${pad(epoch.getMonth() + 1)}-${pad(epoch.getDate())} ${pad(epoch.getHours())}:${pad(epoch.getMinutes())}:${pad(epoch.getSeconds())}`)
  assert.equal(formatApiTime(false), 'false')
  assert.equal(formatApiTime('bad-time'), 'bad-time')
  for (const value of [undefined, null, '']) assert.equal(formatApiTime(value, 'empty'), 'empty')
})
