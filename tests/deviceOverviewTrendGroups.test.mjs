import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const { declaredDeviceOverviewUnit, deviceOverviewTrendGroups } = runtimeModules().load('components/DeviceOverview/deviceOverviewTrendGroups.ts')
const row = (id, unit, value = 1) => ({ id, identifier: id, rawValue: value, valueType: { type: 'double', unit } })

test('only explicit matching declared units share a grouped trend', () => {
  const points = { a: [], b: [], c: [] }
  assert.equal(deviceOverviewTrendGroups([row('a', 'celsius'), row('b', 'celsius')], points, (a, b) => a === b).length, 1)
  assert.equal(deviceOverviewTrendGroups([row('a', 'celsius'), row('b', 'percent')], points, () => false).length, 2)
  assert.equal(deviceOverviewTrendGroups([row('a', ''), row('b', '')], points, () => true).length, 2)
  assert.equal(deviceOverviewTrendGroups([row('a', 'celsius'), row('b', 'celsius'), row('c', 'celsius', 1000)], points, () => true).length, 3)
})

test('formal object units and aliases are accepted without promoting display fallbacks to identity', () => {
  assert.equal(declaredDeviceOverviewUnit(row('a', { id: 'celsius', symbol: '℃' })), 'celsius')
  assert.equal(declaredDeviceOverviewUnit(row('b', { symbol: '℃' })), '℃')
  assert.equal(declaredDeviceOverviewUnit({ ...row('c'), valueType: { type: 'double', unit: '', unitText: '℃' } }), '℃')
  assert.equal(declaredDeviceOverviewUnit({ ...row('d'), unit: '℃', valueType: { type: 'double', name: '℃' } }), '')
  const values = [row('a', { id: 'celsius' }), row('b', { symbol: '℃' }), row('c', 'percent')]
  const charts = deviceOverviewTrendGroups(values, {}, (left, right) => ['celsius', '℃'].includes(left) && ['celsius', '℃'].includes(right))
  assert.deepEqual(charts.map(chart => chart.series.map(item => item.property.id)), [['a', 'b'], ['c']])
  assert.deepEqual(charts.flatMap(chart => chart.series.map(item => item.colorIndex)), [0, 1, 2])
})

test('long focused groups and historical scale differences retain every series', () => {
  const values = Array.from({ length: 9 }, (_, index) => row(String(index), 'celsius'))
  const long = deviceOverviewTrendGroups(values, {}, () => true)
  assert.deepEqual(long.map(chart => chart.series.length), [4, 4, 1])
  assert.equal(long.flatMap(chart => chart.series).length, 9)
  assert.deepEqual(deviceOverviewTrendGroups(values.slice(0, 5), {}, () => true).map(chart => chart.series.length), [4, 1])
  const charts = deviceOverviewTrendGroups([row('a', 'celsius'), row('b', 'celsius')], { b: [{ time: 1, value: 1000 }] }, () => true)
  assert.equal(charts.length, 2)
  assert.equal(charts[1].series[0].points[0].value, 1000)
  assert.equal(deviceOverviewTrendGroups(values.slice(0, 2), {}, () => undefined).length, 2)
})
