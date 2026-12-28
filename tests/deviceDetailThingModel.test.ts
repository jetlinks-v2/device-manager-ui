import assert from 'node:assert/strict'
import test from 'node:test'

import {
  collectOverviewPropertyKeys,
  isKeyMetricProperty,
  normalizeDeviceThingModelMetadata,
  resolveEffectiveDeviceThingModel,
  selectOverviewProperties,
} from '../utils/deviceThingModel.ts'

test('the existing device entry retains inherited events, tags and empty model fallback', () => {
  const product = JSON.stringify({ events: [{ id: 'alarm' }], tags: [{ id: 'site' }] })
  assert.deepEqual(resolveEffectiveDeviceThingModel({
    independentMetadata: true, deviceMetadata: '{}', productMetadata: product,
  }), normalizeDeviceThingModelMetadata(product))
  assert.deepEqual(collectOverviewPropertyKeys('invalid'), [])
})

test('writes and reads the canonical key metric marker while accepting historical markers', () => {
  assert.equal(isKeyMetricProperty({ expands: { isKeyMetric: true } }), true)
  assert.equal(isKeyMetricProperty({ expands: { focus: 'true' } }), true)
  assert.equal(isKeyMetricProperty({ expands: { isKeyMetric: false } }), false)
})

test('previews an unmarked property and leaves an empty model empty', () => {
  assert.deepEqual(collectOverviewPropertyKeys({ properties: [{ id: 'temperature' }] }), ['temperature'])
  assert.deepEqual(collectOverviewPropertyKeys({ properties: [] }), [])
})

test('keeps every key property available to the overview pager', () => {
  const properties = Array.from({ length: 7 }, (_, index) => ({
    id: `property_${index + 1}`,
    expands: { isKeyMetric: true },
  }))

  assert.deepEqual(
    collectOverviewPropertyKeys({ properties }),
    properties.map((item) => item.id),
  )
})

test('uses inherited product metadata until a device has independent metadata', () => {
  const productMetadata = { properties: [{ id: 'temperature', expands: { isKeyMetric: true } }] }
  const deviceMetadata = { properties: [{ id: 'pressure', expands: { isKeyMetric: true } }] }

  assert.deepEqual(
    collectOverviewPropertyKeys(resolveEffectiveDeviceThingModel({ productMetadata, deviceMetadata, independentMetadata: false })),
    ['temperature'],
  )
  assert.deepEqual(
    collectOverviewPropertyKeys(resolveEffectiveDeviceThingModel({ productMetadata, deviceMetadata, independentMetadata: true })),
    ['pressure'],
  )
})

test('returns to product key metrics after an independent device model is reset', () => {
  const productMetadata = { properties: [{ id: 'temperature', expands: { isKeyMetric: true } }] }
  const staleDeviceMetadata = { properties: [{ id: 'pressure', expands: { isKeyMetric: true } }] }

  assert.deepEqual(
    collectOverviewPropertyKeys(resolveEffectiveDeviceThingModel({
      productMetadata,
      deviceMetadata: staleDeviceMetadata,
      independentMetadata: false,
    })),
    ['temperature'],
  )
})

test('selectOverviewProperties prefers starred properties and falls back to bounded preview without mutating flags', () => {
  const unstarred = { properties: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }] }
  assert.deepEqual(collectOverviewPropertyKeys(unstarred), ['a', 'b'])
  assert.equal(unstarred.properties.some(isKeyMetricProperty), false)

  const properties = [
    { id: 'a' },
    { id: 'b', expands: { isKeyMetric: true } },
    { id: 'c' },
    { id: 'X', expands: { groupId: 'g', isKeyMetric: true, presentation: { primary: false } } },
    { id: 'x', expands: { groupId: 'g' } },
    { id: 'a' },
  ]
  assert.deepEqual(selectOverviewProperties({ properties }).map(({ property, primary }) => [property.id, primary]),
    [['b', true], ['a', false], ['X', false], ['x', false]])
  assert.deepEqual(selectOverviewProperties({ properties: [] }), [])
})
