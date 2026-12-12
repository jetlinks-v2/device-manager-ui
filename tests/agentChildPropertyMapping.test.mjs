import assert from 'node:assert/strict'
import test from 'node:test'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const model = (api) =>
  runtimeModules({ '../../../api/instance': api }).load('views/device/AgentChildMapping/mapping.ts')
const point = (id, name, collectorId = 'meter') => ({ id, name, pointKey: `code-${id}`, collectorId })
const property = (metadataId, metadataName, customMapping = false) => ({
  metadataType: 'property',
  metadataId,
  metadataName,
  customMapping
})
const success = (result) => ({ success: true, result })
const commandPage = (page) => success([success(page)])

test('batch candidates compare display names only, scope to one collector and include duplicates from the next page', async () => {
  const data = [
    point('p1', 'Power'),
    ...Array.from({ length: 99 }, (_, i) => point(`v${i}`, 'Voltage')),
    point('p2', 'Power'),
    point('frequency', 'Different name'),
    point('outsider', 'Power', 'other')
  ]
  const pages = []
  const { matchingPoints } = model({
    gatewayCatalog: async (gateway, kind, body) => {
      assert.equal(gateway, 'gw/1')
      assert.equal(kind, 'point')
      assert.deepEqual(body.terms, [
        { column: 'collectorId', value: 'meter' },
        { terms: [{ column: 'name', termType: 'in', value: ['Power', 'Voltage', 'Frequency'] }] }
      ])
      pages.push(body.pageIndex)
      return commandPage({
        data: data.slice(body.pageIndex * body.pageSize, (body.pageIndex + 1) * body.pageSize),
        total: data.length
      })
    }
  })
  const candidates = await matchingPoints(
    'gw/1',
    'meter',
    [
      property('power', 'Power'),
      property('v', 'Voltage'),
      property('frequency', 'Frequency'),
      property('already', 'Current', true)
    ],
    () => true
  )
  assert.deepEqual(pages, [0, 1])
  assert.deepEqual(
    candidates.get('Power').map((p) => p.id),
    ['p1', 'p2']
  )
  assert.equal(candidates.has('Frequency'), false)
  assert.equal(candidates.has('Current'), false)
})

test('manual directory puts all exact names first without skipping or repeating points at page boundaries', async () => {
  const data = Array.from({ length: 13 }, (_, i) => point(String(i), [2, 6, 8, 12].includes(i) ? 'Power' : 'Other'))
  const { rankedPointPages } = model({
    gatewayCatalog: async (_, __, body) => {
      const name = body.terms[1].terms.at(-1)
      const matching = data.filter((p) => (p.name === name.value) === (name.termType === 'eq'))
      return commandPage({
        total: matching.length,
        data: matching.slice(body.pageIndex * body.pageSize, (body.pageIndex + 1) * body.pageSize)
      })
    }
  })
  for (const size of [3, 4, 6]) {
    const read = rankedPointPages('gw', 'meter', 'Power', size, [])
    const shown = []
    for (let i = 0; i * size < data.length; i++) {
      const page = await read(i)
      assert.equal(page.total, data.length)
      shown.push(...page.data.map((it) => it.id))
    }
    assert.deepEqual(shown, ['2', '6', '8', '12', '0', '1', '3', '4', '5', '7', '9', '10', '11'])
  }
})

test('a failed or missing edge result is not an empty point directory', async () => {
  for (const entries of [[], [{ success: false, message: 'offline' }]]) {
    const { catalog } = model({ gatewayCatalog: async () => success(entries) })
    await assert.rejects(catalog('point', 'gw', 'meter', 0, 10))
  }
})

test('device PATCH uses the point entity ID; equal point IDs on different gateways are different sources', async () => {
  const saved = []
  const { binding, sameSource, saveBindings } = model({
    metadataMapById: async (...args) => {
      saved.push(args)
      return success()
    }
  })
  const change = binding('power', 'gw2', 'point-id')
  const row = { ...change, customMapping: true }
  assert.equal(sameSource(row, change), true)
  assert.equal(sameSource({ ...row, others: { ...row.others, sourceDeviceId: 'gw1' } }, change), false)
  await saveBindings('child1', [change])
  assert.deepEqual(saved, [
    [
      'device',
      'child1',
      [
        {
          metadataType: 'property',
          metadataId: 'power',
          originalId: 'point-id',
          others: { mappingType: 'collectorReportMapping', sourceDeviceId: 'gw2' }
        }
      ]
    ]
  ])
})

test('local catalogs and bindings never route through an equally named gateway', async () => {
  const { catalog, binding, sameSource } = model({
    localCollectorCatalog: async (kind, query) => {
      assert.equal(kind, 'point')
      assert.deepEqual(query.terms, [{ column: 'collectorId', value: 'shared-id' }])
      return success({ total: 1, data: [point('same-point', 'Power', 'shared-id')] })
    }
  })
  const page = await catalog('point', null, 'shared-id', 0, 10)
  const local = binding('power', null, page.data[0].id, 'shared-id')
  const remote = binding('power', 'shared-id', 'same-point', 'shared-id')
  assert.deepEqual(local.others, { mappingType: 'collectorReportMapping', sourceCollectorId: 'shared-id' })
  assert.equal(sameSource({ ...local, customMapping: true }, local), true)
  assert.equal(sameSource({ ...local, customMapping: true }, remote), false)
  assert.equal(sameSource({ ...remote, customMapping: true }, local), false)
})
