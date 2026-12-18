import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const semantics = runtimeModules().load('components/DeviceOverview/deviceOverviewPropertySemantics.ts')
const propertyService = runtimeModules({
  '../../../views/device/list/services/iotDeviceDetailReal.service': { formatApiTime: value => `time:${value}` },
  '../../../utils/deviceThingModel': {},
  './summary': { recordOf: value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}, resultOf: value => value, textOf: value => String(value) },
}).load('visDashboard/DeviceDetail/services/properties.ts')

const row = (overrides = {}) => ({
  id: 'temperature', identifier: 'temperature', name: 'Temperature', value: '--', dataType: 'double',
  valueType: { type: 'double' }, accessMode: 'read', writable: false, updatedAt: '--', groupId: '__default__',
  groupName: '', description: 'Measured temperature', tone: 'normal', ...overrides,
})

test('overview property semantics preserve declared metadata and source classification', () => {
  const property = row({ unit: '℃', expands: { semanticRole: 'value', semanticTypes: ['observation'] },
    sourceSemanticTypes: ['observation'] })
  assert.deepEqual(semantics.deviceOverviewPropertyMetadata(property), {
    id: 'temperature', name: 'Temperature', description: 'Measured temperature', expands: property.expands,
    valueType: { type: 'double', unit: '℃' },
  })
  const member = semantics.deviceOverviewPropertyMember(property)
  assert.deepEqual(member.ref, { type: 'device', providerId: 'device-data', kind: 'property', id: 'temperature' })
  assert.deepEqual(member.sourceSemanticTypes, ['observation'])
  assert.equal(semantics.deviceOverviewPropertyContentGroup(property), 'observations')
  assert.equal(semantics.isDeviceOverviewTrendProperty(property), true)
})

test('trend semantics reject declared status, references, and non-result roles without field-name guesses', () => {
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ expands: { semanticRole: 'status' } })), false)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ expands: { reference: { targetType: 'device' } } })), false)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ expands: { semanticRole: 'command' } })), false)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ expands: { semanticTypes: ['custom-reading'] } })), false)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ valueType: { type: 'object' } })), false)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ sourceSemanticTypes: ['observation'] })), true)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row({ valueType: { type: 'double', expands: { semanticTypes: ['observation'] } } })), true)
  assert.equal(semantics.isDeviceOverviewTrendProperty(row()), true, 'undeclared numeric values retain the existing AVG history path')
})

test('ordinary property snapshots retain their source timestamp separately from display time', () => {
  const snapshot = row()
  propertyService.mergeProperty([snapshot], { id: 'temperature', value: 0, timestamp: 1234, timeString: 'source-time' })
  assert.equal(snapshot.rawValue, 0)
  assert.equal(snapshot.timestamp, 1234)
  assert.equal(snapshot.updatedAt, 'source-time')
  propertyService.mergeProperty([snapshot], { id: 'temperature', value: 1, timestamp: 'not-a-timestamp', timeString: 'display-only-time' })
  assert.equal(snapshot.timestamp, undefined)
  assert.equal(snapshot.updatedAt, 'display-only-time')
})
