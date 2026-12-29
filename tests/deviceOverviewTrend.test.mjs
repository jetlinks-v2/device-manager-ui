import assert from 'node:assert/strict'
import test from 'node:test'
import { computed, effectScope, nextTick, ref } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const pending = []
const api = { queryPropertyAggregation: (_deviceId, query) => new Promise(resolve => pending.push({ query, resolve })) }
const modules = runtimeModules({
  '../../views/device/list/services/iotDeviceDetailReal.service': { extractRows: value => value ?? [], iotDeviceDetailRealApi: api },
  '../../visDashboard/DeviceDetail/services/summary': { resultOf: response => { if (response?.success === false) throw new Error('query failed'); return response?.result ?? response }, recordOf: value => value && typeof value === 'object' && !Array.isArray(value) ? value : {} },
})
const { deviceOverviewTrendPoints, useDeviceOverviewTrend } = modules.load('components/DeviceOverview/useDeviceOverviewTrend.ts')
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

test('overview trends batch visible numeric properties, preserve zero/null gaps, and ignore late page responses', async t => {
  const deviceId = ref('device-1'), property = ref([{ identifier: 'temperature', dataType: 'double' }, { identifier: 'humidity', dataType: 'double' }, { identifier: 'status', dataType: 'boolean' }])
  const range = ref('1h'), scope = ref('detail'), preview = ref(false)
  const owner = effectScope(); t.after(() => owner.stop())
  const trend = owner.run(() => useDeviceOverviewTrend(computed(() => deviceId.value), computed(() => property.value), range, computed(() => scope.value), computed(() => preview.value)))
  await delay(130)
  assert.equal(pending.length, 1)
  assert.deepEqual(pending[0].query.columns, [{ property: 'temperature', alias: 'temperature', agg: 'AVG' }, { property: 'humidity', alias: 'humidity', agg: 'AVG' }])
  assert.equal(pending[0].query.query.interval, '1m')
  assert.ok(pending[0].query.query.to - pending[0].query.query.from <= 60 * 60 * 1000)

  property.value = [{ identifier: 'humidity', dataType: 'double' }]
  await nextTick(); await delay(130)
  assert.equal(pending.length, 2)
  const currentRange = pending[1].query.query
  pending[0].resolve([{ time: currentRange.from, temperature: 99 }])
  pending[1].resolve([{ time: currentRange.from, humidity: 0 }, { time: currentRange.from + 60_000, humidity: null }])
  await nextTick(); await delay(0)
  assert.equal(trend.points.value.humidity.some(point => point.value === 0), true)
  assert.equal(trend.points.value.humidity.some(point => point.value === null), true)
  assert.equal(trend.points.value.humidity.some(point => point.value === 99), false)
  property.value = [{ ...property.value[0], rawValue: 42, updatedAt: 'new sample' }]
  await nextTick(); await delay(130)
  assert.equal(pending.length, 2, 'live values do not requery history')
  property.value = [{ ...property.value[0], expands: { semanticRole: 'status' } }]
  await nextTick(); await delay(130)
  assert.equal(pending.length, 2, 'declared status is not queried as a trend')
  property.value = [{ ...property.value[0], expands: { semanticTypes: ['custom-reading'] } }]
  await nextTick(); await delay(130)
  assert.equal(pending.length, 2, 'declared non-observation semantics are not queried as a trend')
  property.value = [{ ...property.value[0], expands: { semanticTypes: ['observation'] } }]
  await nextTick(); await delay(130)
  assert.equal(pending.length, 3, 'semantic changes refresh the eligible history set')
  pending[2].resolve([])

  assert.deepEqual(deviceOverviewTrendPoints([{ time: 1, value: false }, { time: 2, value: 0 }, { time: 3, value: '' }, { time: 4, value: null }], 'value'), [
    { time: 1, value: null }, { time: 2, value: 0 }, { time: 3, value: null }, { time: 4, value: null },
  ])
  assert.deepEqual(deviceOverviewTrendPoints([{ time: 0, value: 1 }, { time: 100_000, value: 0 }, { time: 'bad-time', value: 2 }, { time: 160_000, value: 3 }], 'value', {
    from: 100_000, to: 160_000, interval: '1m', format: 'yyyy-MM-dd HH:mm:ss',
  }), [{ time: 100_000, value: 0 }, { time: 160_000, value: 3 }])
})

test('range, preview and scope transitions isolate pending history and surface query failure', async t => {
  pending.length = 0
  const deviceId = ref('device-1'), property = ref([{ identifier: 'value', dataType: 'int', rawValue: 26 }])
  const range = ref('24h'), scope = ref('project-a'), preview = ref(false), owner = effectScope()
  t.after(() => owner.stop())
  const trend = owner.run(() => useDeviceOverviewTrend(computed(() => deviceId.value), computed(() => property.value), range, computed(() => scope.value), computed(() => preview.value)))
  await delay(130)
  assert.equal(pending[0].query.query.interval, '1h')
  preview.value = true
  await nextTick()
  pending[0].resolve([{ time: pending[0].query.query.from, value: 88 }])
  await delay(0)
  assert.equal(trend.points.value.value.length, 6, 'preview supplies only its local fixture')
  assert.equal(trend.points.value.value.at(-1).value, 26)
  assert.equal(trend.points.value.value.some(point => point.value === 88), false)
  assert.equal(trend.loading.value, false)
  range.value = '7d'; scope.value = 'project-b'; deviceId.value = 'device-2'
  await nextTick(); await delay(130)
  assert.equal(pending.length, 1, 'preview starts no request after input changes')
  preview.value = false
  await nextTick(); await delay(130)
  assert.equal(pending[1].query.query.interval, '1d')
  pending[1].resolve({ success: false })
  await delay(0)
  assert.equal(trend.error.value, true)
  assert.equal(trend.loading.value, false)
  trend.retry(); await delay(130)
  pending[2].resolve([]); await delay(0)
  assert.equal(trend.error.value, false)
  assert.deepEqual(trend.points.value, { value: [] })
})

test('appended groups reuse prior history and aggregation changes only reload affected series with late result isolation', async t => {
  pending.length = 0
  const row = identifier => ({ identifier, dataType: 'double', expands: { dataAccess: { pageSize: 100, aggregate: 'aggregate',
    groupByTime: { column: 'timestamp', timeZone: 'Asia/Shanghai' }, operations: ['AVG', 'MAX', 'MIN'].map(id => ({ id, name: id, valueType: { type: 'double' } })) } } })
  const rows = ref([row('first')]), selection = ref({}), range = ref('24h')
  const owner = effectScope(); t.after(() => owner.stop())
  const trend = owner.run(() => useDeviceOverviewTrend(computed(() => 'device'), computed(() => rows.value), range, computed(() => 'scope'), computed(() => false), selection))
  await delay(130)
  const time = pending[0].query.query.from
  pending[0].resolve([{ time, first: 1 }]); await delay(0)
  const previous = trend.points.value.first
  rows.value = [...rows.value, row('second')]; await nextTick(); await delay(130)
  assert.deepEqual(pending[1].query.columns.map(row => row.property), ['second'])
  assert.equal(trend.points.value.first, previous)
  assert.deepEqual(trend.pendingProperties.value, ['second'])
  pending[1].resolve([{ time, second: 2 }]); await delay(0)
  selection.value = { second: 'MAX' }; await nextTick(); await delay(130)
  assert.deepEqual(pending[2].query.columns, [{ property: 'second', alias: 'second', agg: 'MAX' }])
  assert.equal(trend.points.value.first, previous)
  selection.value = { second: 'MIN' }; await nextTick(); await delay(130)
  pending[2].resolve([{ time, second: 99 }]); pending[3].resolve([{ time, second: 0 }]); await delay(0)
  assert.equal(trend.points.value.second[0].value, 0)
  rows.value = [rows.value[0]]; await nextTick(); await delay(130)
  rows.value = [...rows.value, row('second')]; await nextTick(); await delay(130)
  assert.equal(pending.length, 4, 'collapse and reopen reuse loaded matching history')
})

test('sparse real timestamps retain proportional gaps and missing timestamps never become now', () => {
  assert.deepEqual(deviceOverviewTrendPoints([{ value: 1 }, { time: null, value: 2 }, { time: '', value: 3 }, { time: false, value: 4 }], 'value'), [])
  assert.deepEqual(deviceOverviewTrendPoints([{ time: 10_123, value: 0 }, { time: 190_123, value: 3 }], 'value', {
    from: 10_123, to: 190_123, interval: '1m', format: 'yyyy-MM-dd HH:mm:ss',
  }), [{ time: 10_123, value: 0 }, { time: 70_123, value: null }, { time: 130_123, value: null }, { time: 190_123, value: 3 }])
})
