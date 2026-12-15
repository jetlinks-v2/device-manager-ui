import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { compactLatestValues } from '../views/device/Instance/catalogReadingSearch.ts'

test('compactLatestValues preserves display fields, zero/false/null, and strips internal catalog hashes', () => {
  const result = compactLatestValues([
    {
      column: 'semantic.group.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      entryId: 'entry-hash-1',
      source: { kind: 'property', relation: 'self', rootType: 'product', rootId: 'prod-1', metadataId: 'humidity', fieldPath: '' },
      name: '湿度',
      valueType: { type: 'double', unit: '%' },
      origin: 'Product A',
      unit: '%',
      namespace: 'device',
      targetType: 'device',
      targetId: 'dev-1',
      value: 0,
      timestamp: 1700000000000,
      valueSince: 1699990000000,
      durationMillis: 0,
      state: 'valid',
    },
    {
      column: 'semantic.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      entryId: 'entry-hash-2',
      source: { kind: 'property', relation: 'self', rootType: 'product', rootId: 'prod-1', metadataId: 'enabled', fieldPath: '' },
      name: '开关',
      valueType: { type: 'boolean', unit: '' },
      origin: 'Product A',
      value: false,
      timestamp: 1700000001000,
      valueSince: null,
      durationMillis: null,
    },
    {
      name: '功率',
      valueType: { type: 'double', unit: 'kW' },
      value: null,
      origin: 'Product A',
      state: 'invalid',
    },
  ])

  assert.deepEqual(result, [
    {
      name: '湿度',
      value: 0,
      unit: '%',
      timestamp: 1700000000000,
      valueSince: 1699990000000,
      durationMillis: 0,
      origin: 'Product A',
      state: 'valid',
    },
    {
      name: '开关',
      value: false,
      timestamp: 1700000001000,
      origin: 'Product A',
    },
    {
      name: '功率',
      value: null,
      unit: 'kW',
      origin: 'Product A',
      state: 'invalid',
    },
  ])

  const serialized = JSON.stringify(result)
  assert.doesNotMatch(serialized, /semantic\.|entryId|entry-hash/)
})

test('compactLatestValues returns undefined for empty, nullish, or malformed payloads', () => {
  assert.equal(compactLatestValues(undefined), undefined)
  assert.equal(compactLatestValues(null), undefined)
  assert.equal(compactLatestValues([]), undefined)
  assert.equal(compactLatestValues('not-an-array'), undefined)
  assert.equal(compactLatestValues([null, undefined, 123, {}]), undefined)
  assert.deepEqual(compactLatestValues([null, { name: '读数', value: 42, unit: 'V' }]), [
    { name: '读数', value: 42, unit: 'V' },
  ])
})

test('homeAgentProvider compactDevice forwards latestValues via compactLatestValues without dropping them', () => {
  const provider = readFileSync('views/device/Instance/homeAgentProvider.ts', 'utf8')
  const compactBlock = provider.slice(
    provider.indexOf('const compactDevice ='),
    provider.indexOf('const buildHomeReplyPolicy ='),
  )
  assert.match(compactBlock, /const latestValues = compactLatestValues\(item\.latestValues\)/)
  assert.match(compactBlock, /\.\.\.\(latestValues \? \{ latestValues \} : \{\}\)/)
})
