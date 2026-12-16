import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMetricAlarmPayload, createMetricAlarmForm, matchesMetricAlarmScope, metricAlarmForm, readMetricAlarmConfigSummary, type MetricAlarmRule } from '../views/device/alarm/metricAlarm'
import { changeMetricAlarmState, deleteMetricAlarm, queryMetricAlarmCapabilities, queryMetricAlarmRules, saveMetricAlarm } from '../views/device/alarm/metricAlarmApi'
import { setAlarmRequestHandler } from './alarmRequest.test-shim'

const output = { id: 'score', name: 'Health score', valueType: { type: 'double', unit: 'pt' } }
const form = { ...createMetricAlarmForm(), name: ' Health alarm ', productId: 'product-a', targetId: 'device-a',
  property: 'score', trigger: 'lt' as const, value: 60, autoRelieve: true }
const payload = buildMetricAlarmPayload(form, 'config-a')

test('metric rule saves only the metric reference, preserves typed values and encodes recovery', () => {
  assert.equal(payload.name, 'Health alarm')
  assert.equal('deviceId' in payload, false)
  assert.equal('productId' in payload, false)
  assert.equal('scope' in payload, false)
  assert.equal(payload.configId, 'config-a')
  assert.equal(payload.outputId, 'score')
  assert.deepEqual(payload.trigger, { provider: 'number-compare', configuration: { operator: 'lt', value: 60 } })
  assert.deepEqual(payload.recovery, { provider: 'number-compare', configuration: { operator: 'gte', value: 60 } })
  assert.deepEqual(buildMetricAlarmPayload({ ...form, autoRelieve: false, trigger: 'eq', value: false }, 'config-a').trigger,
    { provider: 'value-set', configuration: { values: [false], not: false } })
})

test('server rule hydrates the shared editor without regenerating a record', () => {
  const rule: MetricAlarmRule = { ...payload, id: 'r1', enabled: true, reference: 'ready', output,
    target: { scope: 'single', type: 'device', id: 'device-a', name: 'Device A', ownerType: 'device', ownerId: 'device-a' } }
  const loaded = metricAlarmForm(rule, key => key)
  assert.equal(loaded.value, 60)
  assert.equal(loaded.autoRelieve, true)
  assert.equal(loaded.relieveCondition, undefined)
  assert.equal(loaded.propertyName, 'Health score')
  assert.equal(metricAlarmForm({ ...rule, configId: undefined, output: undefined, reference: 'unavailable' }, key => key).property, '')
  assert.deepEqual(readMetricAlarmConfigSummary({ id: 'config-a', name: 'Quality', catalog: { outputs: [output], primaryOutput: 'score' } }),
    { primary: 'Health score', names: ['Health score'] })
})

test('product rule restores the all-devices target without saving a product target ID', () => {
  const rule: MetricAlarmRule = { ...payload, id: 'r1', enabled: true, output, reference: 'ready',
    target: { scope: 'children', type: 'device', id: '*', ownerType: 'product', ownerId: 'product-a', ownerName: 'Product A' } }
  const loaded = metricAlarmForm(rule, key => key)
  assert.equal(loaded.source, 'product')
  assert.equal(loaded.targetId, 'product-a')
  assert.equal(loaded.deviceId, undefined)
  assert.equal(loaded.targetName, 'Product A / DeviceAlarm.metric.allDevices')
  assert.deepEqual(buildMetricAlarmPayload(loaded, 'config-a'), payload)
})

test('metric choices distinguish each device output from product aggregates', () => {
  const product = { id: 'config-a', ownerType: 'product', ownerId: 'product-a', targetType: 'device', targetId: '*', scope: 'children' }
  const device = { id: 'config-b', ownerType: 'device', ownerId: 'device-b', targetType: 'device', targetId: 'device-b', scope: 'single' }
  assert.equal(matchesMetricAlarmScope(product, 'product', 'product-a'), true)
  assert.equal(matchesMetricAlarmScope(device, 'device', 'device-b'), true)
  assert.equal(matchesMetricAlarmScope(product, 'device', 'device-b'), false)
  assert.equal(matchesMetricAlarmScope(product, 'product', 'other-product'), false)
  assert.equal(matchesMetricAlarmScope({ ...product, scope: 'single', targetType: 'product', targetId: 'product-a' }, 'product', 'product-a'), false)
  assert.equal(matchesMetricAlarmScope({ ...product, targetId: 'device-b' }, 'product', 'product-a'), false)
})

test('create, edit, list, state and delete use the device metric alarm API', async () => {
  const calls: unknown[][] = []
  setAlarmRequestHandler(async (url, body) => {
    calls.push([url, body])
    return { status: 200, result: url.endsWith('_query') ? { total: 0, data: [] } : 'r/1' }
  })
  assert.equal(await saveMetricAlarm(payload), 'r/1')
  assert.equal(await saveMetricAlarm(payload, 'r/1'), 'r/1')
  assert.deepEqual(await queryMetricAlarmRules(2, 15, ' score '), { total: 0, data: [] })
  await changeMetricAlarmState('r/1', false)
  await deleteMetricAlarm('r/1')
  assert.deepEqual(calls, [
    ['/metric/alarms', payload],
    ['/metric/alarms/r%2F1', { method: 'PUT', ...payload }],
    ['/metric/alarms/_query', { pageIndex: 2, pageSize: 15, terms: [
      { column: 'targetType', termType: 'eq', value: 'device' },
      { column: 'name', termType: 'like', value: '%score%' },
    ] }],
    ['/metric/alarms/r%2F1/state?enabled=false', { method: 'PATCH' }],
    ['/metric/alarms/r%2F1', { method: 'DELETE' }],
  ])
  setAlarmRequestHandler(async () => ({ status: 403, result: null }))
  await assert.rejects(saveMetricAlarm(payload))
  await assert.rejects(queryMetricAlarmRules(0, 20, ''))
})


test('capability and config-specific paging use the shared rule API', async () => {
  const calls: unknown[][] = []
  setAlarmRequestHandler(async (url, body) => {
    calls.push([url, body])
    return { status: 200, result: url.endsWith('/capabilities')
      ? { available: true, writable: false } : { total: 1, data: [{ id: 'same-rule' }] } }
  })
  assert.deepEqual(await queryMetricAlarmCapabilities(), { available: true, writable: false })
  assert.equal((await queryMetricAlarmRules(0, 12, '', 'config/1')).data[0].id, 'same-rule')
  assert.deepEqual(calls, [
    ['/metric/alarms/capabilities', { method: 'GET' }],
    ['/metric/alarms/config/config%2F1/_query', { pageIndex: 0, pageSize: 12, terms: [
      { column: 'targetType', termType: 'eq', value: 'device' },
    ] }],
  ])
})
