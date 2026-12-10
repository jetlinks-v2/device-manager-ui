import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'
const { deviceOverviewAggregationOptions: options, deviceOverviewAggregation: resolve, deviceOverviewAggregateProperty: output } = runtimeModules().load('components/DeviceOverview/deviceOverviewAggregation.ts')
const row = { identifier: 'reading', dataType: 'double', valueType: { type: 'double', unit: 'celsius' } }
const access = operations => ({ pageSize: 200, history: 'history', aggregate: 'aggregate', groupByTime: { column: 'timestamp', timeZone: 'Asia/Shanghai' }, operations })

test('only source declarations expand the legacy AVG view; enums never advertise undeclared operations', () => {
  assert.deepEqual(options(row), ['AVG'])
  assert.equal(options(row).includes('LAST'), false)
  assert.equal(resolve(row, { reading: 'SUM' }), 'AVG')
  assert.deepEqual(options({ ...row, expands: { semanticRole: 'status' } }), [])
  assert.deepEqual(options({ ...row, dataType: 'geoPoint', valueType: { type: 'geoPoint' } }), [])
  assert.deepEqual(options({ ...row, expands: { dataAccess: { aggregate: 'aggregate' } } }), [])
  const declared = { ...row, expands: { dataAccess: access([
    { id: 'MAX', name: 'Maximum', valueType: { type: 'double', unit: 'celsius' } },
    { id: 'COUNT', name: 'Count', valueType: { type: 'long' } },
  ]) } }
  assert.deepEqual(options(declared), ['MAX', 'COUNT'])
  assert.equal(resolve(declared), 'MAX')
  assert.equal(resolve(declared, { reading: 'AVG' }), 'MAX')
  assert.equal(output(declared, { reading: 'COUNT' }).valueType.unit, undefined)
  assert.equal(output(declared, { reading: 'COUNT' }).unit, undefined)
  assert.equal(declared.valueType.unit, 'celsius', 'live reading metadata is unchanged')
  const actual = { ...row, expands: { dataAccess: access(['AVG', 'MIN', 'MAX', 'SUM', 'COUNT'].map(id => ({ id, name: id, valueType: { type: 'double' } }))) } }
  assert.deepEqual(options(actual), ['AVG', 'MIN', 'MAX', 'SUM', 'COUNT'])
  assert.equal(resolve(actual, { reading: 'LAST' }), 'AVG')
})
