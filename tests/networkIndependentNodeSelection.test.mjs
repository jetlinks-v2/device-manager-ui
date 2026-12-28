import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileScript, parse } from 'vue/compiler-sfc'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const { otherConfiguredNodeIds, nodeFilterOptions } = runtimeModules().load('views/link/Type/Detail/nodeSelection.ts')
const id = value => ({ column: 'id', value })
const label = value => ({ column: 'zone', value })
const options = ['node-a', 'node-b'].map(value => ({ value }))

test('standalone ID options exclude other configurations and become available when released', () => {
  const configurations = [{ tagsFilter: [id('node-a')] }, { tagsFilter: [] }]
  const available = (index = 1) => nodeFilterOptions(options, 'id', [id(undefined), {}], otherConfiguredNodeIds(configurations, index))
  assert.deepEqual(available(), [options[1]])
  assert.deepEqual(otherConfiguredNodeIds(configurations, 0), [])
  configurations.splice(0, 1)
  assert.deepEqual(available(0), options)
})

test('opening a previously saved duplicate retains the current group selection', () => {
  assert.deepEqual(nodeFilterOptions(options, 'id', [id('node-a')], ['node-a', 'node-b'], 'node-a'), [options[0]])
})

test('label combinations are neither treated as occupied IDs nor filtered', () => {
  const combination = [label('east'), id('node-a')]
  const configurations = [
    { tagsFilter: combination },
    { tagsFilter: [label('east')] },
    { tagsFilter: [{ ...id('node-a'), termType: 'not' }] },
    { tagsFilter: [{ terms: [id('node-a')] }] },
    { tagsFilter: [{ ...id('node-b'), termType: 'eq' }] },
  ]
  assert.deepEqual(otherConfiguredNodeIds(configurations, -1), ['node-b'])
  assert.equal(nodeFilterOptions(options, 'zone', [label('east')], ['node-a']), options)
  assert.equal(nodeFilterOptions(options, 'id', combination, ['node-a']), options)
})

test('null filters and configurations are treated as empty values without crashing', () => {
  assert.equal(otherConfiguredNodeIds(null, 0).length, 0)
  assert.equal(otherConfiguredNodeIds([{ tagsFilter: null }, null, { tagsFilter: [{ column: 'id', value: 'node-a' }] }], 1)[0], 'node-a')
  assert.deepEqual(nodeFilterOptions(null, 'id', null, null), [])
  assert.deepEqual(nodeFilterOptions(options, 'id', null, ['node-a']), options)
})

test('only a single direct equality ID is considered an occupied node', () => {
  const configurations = [
    { tagsFilter: [{ column: 'id', value: 'node-a', termType: 'not' }] },
    { tagsFilter: [{ terms: [{ column: 'id', value: 'node-a' }] }] },
    { tagsFilter: [{ column: 'id', value: 'node-b', termType: 'eq' }] },
  ]
  assert.deepEqual(otherConfiguredNodeIds(configurations, -1), ['node-b'])
  assert.deepEqual(nodeFilterOptions(options, 'id', [{ column: 'id', value: 'node-a' }], ['node-b']), [options[0]])
})
test('the independent configuration form passes sibling IDs to the node picker', () => {
  const detail = new URL('../views/link/Type/Detail/', import.meta.url)
  const { descriptor, errors } = parse(readFileSync(new URL('NodeSelect.vue', detail), 'utf8'))
  assert.deepEqual(errors, [])
  const picker = compileScript(descriptor, { id: 'network-node-filter', inlineTemplate: true }).content
  assert.match(picker, /nodeFilterOptions\(/)
  assert.match(readFileSync(new URL('index.vue', detail), 'utf8'), /:occupied-node-ids="otherConfiguredNodeIds\(dynamicValidateForm\.cluster, index\)"/)
})
