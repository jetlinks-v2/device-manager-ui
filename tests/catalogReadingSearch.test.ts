import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

import {
  attachCatalogReadingTerms,
  catalogReadingCandidateQuery,
  readCatalogReadingConditions,
  resolveCatalogReadings,
  type CatalogReadingCondition,
  type CatalogReadingEntry,
} from '../views/device/Instance/catalogReadingSearch.ts'
import {
  catalogEntryUnit,
  DEVICE_CATALOG_CANDIDATE_SCOPE,
  isNumericValueType,
  isScalarCatalogEntry,
  isStateCatalogEntry,
} from '../views/device/list/hooks/latestCatalogEntry.ts'

const key = (char: string) => char.repeat(64)
const entry = (patch: Partial<CatalogReadingEntry> & { id: string }): CatalogReadingEntry => ({
  thingType: 'product',
  definitionScope: 'object',
  thingId: 'product-a',
  name: '湿度',
  semanticKey: key('a'),
  objectName: '产品甲',
  ...patch,
  metadata: patch.metadata || { valueType: { type: 'double', unit: '%' } },
})

const plan = (
  entries: readonly CatalogReadingEntry[],
  condition: CatalogReadingCondition,
  productId?: string,
  productName?: string,
) => resolveCatalogReadings([{ entries, condition }], productId, productName)

const termOf = (
  entries: readonly CatalogReadingEntry[],
  condition: CatalogReadingCondition,
  productId?: string,
) => {
  const resolved = plan(entries, condition, productId)
  assert.equal(resolved.ok, true)
  if (!resolved.ok) throw new Error('unresolved')
  assert.equal(resolved.terms.length, 1)
  return resolved
}

test('numeric gt uses one shared field when no product is specified', () => {
  const shared = key('a')
  const entries = [
    entry({ id: key('1'), thingId: 'p1', semanticKey: shared, objectName: '产品甲' }),
    entry({ id: key('2'), thingId: 'p2', semanticKey: shared, objectName: '产品乙' }),
    entry({ id: key('3'), thingId: 'p3', name: '相对湿度', semanticKey: key('b'), objectName: '产品丙' }),
  ]
  const resolved = termOf(entries, { name: '湿度', value: { op: 'gt', value: 40 } })
  assert.equal(resolved.terms[0].column, `semantic.group.${shared}`)
  assert.deepEqual(resolved.terms[0].value, [{ column: 'value', termType: 'gt', value: 40 }])
  assert.deepEqual(resolved.matched, [{ name: '湿度', source: 'product', unit: '%' }])
})

test('productId narrows a shared meaning to that product entry', () => {
  const shared = key('a')
  const entries = [
    entry({ id: key('1'), thingId: 'p1', semanticKey: shared, objectName: '产品甲' }),
    entry({ id: key('2'), thingId: 'p2', semanticKey: shared, objectName: '产品乙' }),
  ]
  const resolved = termOf(entries, { name: '湿度', value: { op: 'gt', value: 0 } }, 'p2')
  assert.equal(resolved.terms[0].column, `semantic.${key('2')}`)
  assert.equal(resolved.terms[0].value[0].value, 0)
  assert.deepEqual(resolved.matched[0], { name: '湿度', source: '产品乙', unit: '%', sourceId: 'p2' })
  const named = plan(entries, { name: '湿度', value: { op: 'gt', value: 0 } }, 'p2', '产品甲')
  assert.equal(named.ok, true)
  if (!named.ok) return
  assert.equal(named.terms[0].column, `semantic.${key('2')}`)
  assert.equal(named.matched[0].sourceId, 'p2')
})

test('a type-scoped state field stays on its own entry', () => {
  const value = entry({
    id: key('e'),
    definitionScope: 'type',
    thingType: 'device',
    thingId: null,
    semanticKey: key('s'),
    name: '运行状态',
    objectName: '设备',
    metadata: {
      expands: { valueSemantics: 'state' },
      valueType: { type: 'enum', elements: [{ value: 'running', text: '运行' }] },
    },
  })
  const resolved = termOf([value], { name: '运行状态', value: { op: 'eq', value: '运行' } })
  assert.equal(resolved.terms[0].column, `semantic.${key('e')}`)
  assert.equal(resolved.terms[0].column.includes('.group.'), false)
  assert.equal(resolved.terms[0].value[0].value, 'running')
  assert.equal('sourceId' in resolved.matched[0], false)
})

test('enum text and a duration become one latest term', () => {
  const value = entry({
    id: key('e'),
    name: '开关',
    semanticKey: key('s'),
    metadata: {
      expands: { valueSemantics: 'state' },
      valueType: { type: 'enum', elements: [{ value: 'closed', text: '关闭' }, { value: 'open', text: '打开' }] },
    },
  })
  const resolved = termOf([value], {
    name: '开关',
    value: { op: 'eq', value: '关闭' },
    duration: { op: 'gt', value: '2h' },
  })
  assert.deepEqual(resolved.terms[0].value, [
    { column: 'value', termType: 'eq', value: 'closed' },
    { column: 'duration', termType: 'gt', value: 7_200_000 },
  ])
  const spaced = termOf([value], { name: '开关', duration: { op: 'gte', value: '2 小时' } })
  assert.equal(spaced.terms[0].value[0].value, 7_200_000)
})

test('sample time earlier than an ISO timestamp stays a timestamp clause', () => {
  const stamp = '2026-12-12T08:00:00+08:00'
  const resolved = termOf(
    [entry({ id: key('1'), metadata: { valueType: { type: 'date' } } })],
    { name: '湿度', time: { op: 'lt', value: stamp } },
  )
  assert.deepEqual(resolved.terms[0].value, [{ column: 'timestamp', termType: 'lt', value: stamp }])
  const rejected = plan(
    [entry({ id: key('1') })],
    { name: '湿度', time: { op: 'lt', value: '今天早上' } },
  )
  assert.equal(rejected.ok, false)
  if (!rejected.ok) assert.equal(rejected.problem.status, 'invalid')
})

test('zero and false survive value comparisons', () => {
  const counter = entry({
    id: key('1'),
    name: '计数',
    metadata: { valueType: { type: 'enum', elements: [{ value: 0, text: '无' }, { value: 1, text: '有' }] } },
  })
  const flag = entry({
    id: key('2'),
    name: '启用',
    metadata: { valueType: { type: 'boolean', trueText: '是', falseText: '否' } },
  })
  const zero = termOf([counter], { name: '计数', value: { op: 'eq', value: 0 } })
  const none = termOf([counter], { name: '计数', value: { op: 'eq', value: '无' } })
  const disabled = termOf([flag], { name: '启用', value: { op: 'eq', value: false } })
  const no = termOf([flag], { name: '启用', value: { op: 'not', value: '否' } })
  assert.equal(zero.terms[0].value[0].value, 0)
  assert.equal(none.terms[0].value[0].value, 0)
  assert.equal(disabled.terms[0].value[0].value, false)
  assert.equal(no.terms[0].value[0].value, false)
  const unknown = plan([flag], { name: '启用', value: { op: 'eq', value: '也许' } })
  assert.equal(unknown.ok, false)
  if (!unknown.ok && unknown.problem.status === 'options') {
    assert.deepEqual(unknown.problem.options, [{ value: true, text: '是' }, { value: false, text: '否' }])
  } else {
    assert.fail('expected declared options')
  }
})

test('two different names return candidates and do not build terms', () => {
  const resolved = plan([
    entry({ id: key('1'), thingId: 'p1', name: '室内湿度', semanticKey: key('a'), objectName: '产品甲', metadata: { valueType: { type: 'double', unit: '%' } } }),
    entry({ id: key('2'), thingId: 'p2', name: '室外湿度', semanticKey: key('b'), objectName: '产品乙', metadata: { valueType: { type: 'float', unit: '℃' } } }),
  ], { name: '湿度', value: { op: 'gt', value: 1 } })
  assert.equal(resolved.ok, false)
  if (!resolved.ok && resolved.problem.status === 'candidates') {
    assert.equal('terms' in resolved, false)
    assert.deepEqual(resolved.problem.candidates, [
      { name: '室内湿度', source: '产品甲', unit: '%', valueType: 'double', sourceId: 'p1' },
      { name: '室外湿度', source: '产品乙', unit: '℃', valueType: 'float', sourceId: 'p2' },
    ])
  } else {
    assert.fail('expected candidates')
  }
})

test('an unknown name and a non-state duration do not build terms', () => {
  const missing = plan([], { name: '不存在', value: { op: 'eq', value: 1 } })
  assert.equal(missing.ok, false)
  if (!missing.ok) assert.deepEqual(missing.problem, { status: 'unmatched', name: '不存在' })
  const objects = plan([
    entry({ id: key('1'), name: '结构', metadata: { valueType: { type: 'object' } } }),
  ], { name: '结构', value: { op: 'eq', value: 1 } })
  assert.equal(objects.ok, false)
  if (!objects.ok) assert.equal(objects.problem.status, 'unmatched')
  const reading = entry({ id: key('1'), name: '计数', metadata: { valueType: { type: 'long', unit: '次' } } })
  const duration = plan([reading], { name: '计数', duration: { op: 'gt', value: '2h' } })
  const since = plan([reading], { name: '计数', since: { op: 'lt', value: '2026-12-12T00:00:00+08:00' } })
  assert.equal(duration.ok, false)
  assert.equal(since.ok, false)
  if (!duration.ok) {
    assert.deepEqual(duration.problem, {
      status: 'unsupported',
      name: '计数',
      aspect: 'duration',
      supported: ['value', 'time'],
    })
  }
  if (!since.ok) {
    assert.deepEqual(since.problem, {
      status: 'unsupported',
      name: '计数',
      aspect: 'since',
      supported: ['value', 'time'],
    })
  }
  const bare = plan([reading], { name: '计数', duration: { op: 'gt', value: '2' } })
  assert.equal(bare.ok, false)
})

test('the first unresolved condition blocks every term', () => {
  const resolved = resolveCatalogReadings([
    { entries: [entry({ id: key('1') })], condition: { name: '湿度', value: { op: 'gt', value: 1 } } },
    { entries: [], condition: { name: '不存在', value: { op: 'eq', value: true } } },
  ])
  assert.equal(resolved.ok, false)
  if (!resolved.ok) {
    assert.equal('terms' in resolved, false)
    assert.deepEqual(resolved.problem, { status: 'unmatched', name: '不存在' })
  }
})

test('absent conditions do not add terms', () => {
  const body = { paging: true, pageIndex: 0, pageSize: 10, filter: { state: 'online' } }
  assert.deepEqual(readCatalogReadingConditions(undefined), [])
  assert.deepEqual(readCatalogReadingConditions([]), [])
  assert.equal(attachCatalogReadingTerms(body, undefined), body)
  assert.equal(attachCatalogReadingTerms(body, []), body)
  assert.equal('terms' in attachCatalogReadingTerms(body, []), false)
  const resolved = termOf([entry({ id: key('1') })], { name: '湿度', value: { op: 'gt', value: 1 } })
  const queried = attachCatalogReadingTerms(body, resolved.terms)
  assert.equal('filter' in queried, false)
  assert.deepEqual(queried.terms[0], { column: 'state', value: 'online' })
  assert.deepEqual(queried.terms.slice(1), resolved.terms)
  assert.equal(queried.paging, true)
  const limited = readCatalogReadingConditions(Array.from({ length: 9 }, () => ({ name: '湿度', value: { op: 'eq', value: 1 } })))
  assert.equal(Array.isArray(limited), false)
})

test('productName exact match resolves one same-name reading and sets sourceId', () => {
  const entries = [
    entry({ id: key('1'), thingId: 'p1', name: '湿度', semanticKey: key('a'), objectName: 'Sensor-A' }),
    entry({ id: key('2'), thingId: 'p2', name: '湿度', semanticKey: key('b'), objectName: 'sensor-a extra' }),
    entry({ id: key('3'), thingId: 'p3', name: '湿度', semanticKey: key('c'), objectName: 'Sensor-B' }),
  ]
  const resolved = plan(entries, { name: '湿度', value: { op: 'gt', value: 1 } }, undefined, 'sensor-a')
  assert.equal(resolved.ok, true)
  if (!resolved.ok) return
  assert.equal(resolved.terms[0].column, `semantic.group.${key('a')}`)
  assert.deepEqual(resolved.matched[0], { name: '湿度', source: 'Sensor-A', unit: '%', sourceId: 'p1' })
})

test('productName matching nothing keeps the original candidates and their sourceIds', () => {
  const entries = [
    entry({ id: key('1'), thingId: 'p1', name: '湿度', semanticKey: key('a'), objectName: 'Sensor-A' }),
    entry({ id: key('2'), thingId: 'p2', name: '湿度', semanticKey: key('b'), objectName: 'Sensor-B' }),
  ]
  const resolved = plan(entries, { name: '湿度', value: { op: 'gt', value: 1 } }, undefined, '湿度')
  assert.equal(resolved.ok, false)
  if (!resolved.ok && resolved.problem.status === 'candidates') {
    assert.deepEqual(resolved.problem.candidates, [
      { name: '湿度', source: 'Sensor-A', unit: '%', valueType: 'double', sourceId: 'p1' },
      { name: '湿度', source: 'Sensor-B', unit: '%', valueType: 'double', sourceId: 'p2' },
    ])
  } else {
    assert.fail('expected candidates')
  }
})

test('productName contained by one source resolves that reading', () => {
  const entries = [
    entry({ id: key('1'), thingId: 'p1', name: '湿度', semanticKey: key('a'), objectName: 'North Sensor' }),
    entry({ id: key('2'), thingId: 'p2', name: '湿度', semanticKey: key('b'), objectName: 'South Gate' }),
  ]
  const resolved = plan(entries, { name: '湿度', value: { op: 'gt', value: 1 } }, undefined, 'north')
  assert.equal(resolved.ok, true)
  if (!resolved.ok) return
  assert.deepEqual(resolved.matched[0], { name: '湿度', source: 'North Sensor', unit: '%', sourceId: 'p1' })
})

test('productName that matches several sources returns only those candidates', () => {
  const entries = [
    entry({ id: key('1'), thingId: 'p1', name: '湿度', semanticKey: key('a'), objectName: 'North Sensor' }),
    entry({ id: key('2'), thingId: 'p2', name: '湿度', semanticKey: key('b'), objectName: 'North Gate' }),
    entry({ id: key('3'), thingId: 'p3', name: '湿度', semanticKey: key('c'), objectName: 'South Gate' }),
  ]
  const resolved = plan(entries, { name: '湿度', value: { op: 'gt', value: 1 } }, undefined, 'north')
  assert.equal(resolved.ok, false)
  if (!resolved.ok && resolved.problem.status === 'candidates') {
    assert.deepEqual(resolved.problem.candidates.map((item) => item.sourceId), ['p1', 'p2'])
    assert.deepEqual(resolved.problem.candidates.map((item) => item.source), ['North Sensor', 'North Gate'])
  } else {
    assert.fail('expected candidates')
  }
})

test('reading terms keep list filters beside catalog terms', () => {
  const body = {
    paging: true,
    filter: {
      state: 'online',
      'productName$like$ignoreCase': '%Sensor%',
      '$or$name$like$ignoreCase': '%Sensor%',
    },
  }
  const resolved = termOf([entry({ id: key('1') })], { name: '湿度', value: { op: 'gt', value: 1 } })
  const queried = attachCatalogReadingTerms(body, resolved.terms)
  assert.equal('filter' in queried, false)
  assert.deepEqual(queried.terms.slice(0, 3), [
    { column: 'state', value: 'online' },
    { column: 'productName$like$ignoreCase', value: '%Sensor%' },
    { column: 'name$like$ignoreCase', value: '%Sensor%', type: 'or' },
  ])
  assert.deepEqual(queried.terms.slice(3), resolved.terms)
  assert.equal(attachCatalogReadingTerms(body, []), body)
})

const stateMetadata = {
  expands: { valueSemantics: 'state' },
  valueType: { type: 'string' },
}

test('duration on an exact non-state name resolves the only state reading on the page', () => {
  const counted = entry({
    id: key('1'),
    name: '计数',
    semanticKey: key('c'),
    thingId: 'p1',
    objectName: '产品甲',
    metadata: { valueType: { type: 'long', unit: '次' } },
  })
  const state = entry({
    id: key('2'),
    name: '开关',
    semanticKey: key('s'),
    thingId: 'p2',
    objectName: '产品乙',
    metadata: {
      expands: { valueSemantics: 'state' },
      valueType: { type: 'enum', elements: [{ value: 'off', text: '关闭' }] },
    },
  })
  const resolved = termOf([counted, state], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(resolved.terms[0].column, `semantic.group.${key('s')}`)
  assert.deepEqual(resolved.terms[0].value, [{ column: 'duration', termType: 'gt', value: 7_200_000 }])
  assert.equal(resolved.matched[0].name, '开关')
  assert.equal(resolved.matched[0].source, '产品乙')
  assert.equal(resolved.matched[0].sourceId, 'p2')
  const since = termOf([counted, state], {
    name: '计数',
    since: { op: 'lt', value: '2026-12-12T00:00:00+08:00' },
  })
  assert.equal(since.terms[0].column, `semantic.group.${key('s')}`)
  assert.equal(since.terms[0].value[0].column, 'valueSince')
  assert.equal(since.matched[0].name, '开关')
  const sameName = entry({
    id: key('9'),
    name: '计数',
    semanticKey: key('t'),
    thingId: 'p9',
    objectName: '产品丙',
    metadata: stateMetadata,
  })
  const preferred = termOf([counted, sameName], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(preferred.terms[0].column, `semantic.group.${key('t')}`)
  assert.equal(preferred.matched[0].name, '计数')
  assert.equal(preferred.matched[0].sourceId, 'p9')
})

test('duration on an exact non-state name returns only the state candidates', () => {
  const counted = entry({
    id: key('1'),
    name: '计数',
    semanticKey: key('c'),
    metadata: { valueType: { type: 'long', unit: '次' } },
  })
  const first = entry({
    id: key('2'),
    name: '开关',
    semanticKey: key('s'),
    thingId: 'p2',
    objectName: '产品乙',
    metadata: stateMetadata,
  })
  const second = entry({
    id: key('3'),
    name: '运行',
    semanticKey: key('r'),
    thingId: 'p3',
    objectName: '产品丙',
    metadata: stateMetadata,
  })
  const resolved = plan([counted, first, second], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(resolved.ok, false)
  if (!resolved.ok && resolved.problem.status === 'candidates') {
    assert.equal('terms' in resolved, false)
    assert.deepEqual(resolved.problem.candidates.map((item) => item.name), ['开关', '运行'])
    assert.deepEqual(resolved.problem.candidates.map((item) => item.sourceId), ['p2', 'p3'])
    assert.equal(resolved.problem.candidates.some((item) => item.name === '计数'), false)
  } else {
    assert.fail('expected state candidates')
  }
})

test('a page with only a non-state reading still rejects duration', () => {
  const reading = entry({
    id: key('1'),
    name: '计数',
    metadata: { valueType: { type: 'long', unit: '次' } },
  })
  const duration = plan([reading], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(duration.ok, false)
  if (!duration.ok) {
    assert.deepEqual(duration.problem, {
      status: 'unsupported',
      name: '计数',
      aspect: 'duration',
      supported: ['value', 'time'],
    })
  } else {
    assert.fail('expected unsupported')
  }
  const other = entry({
    id: key('2'),
    name: '湿度',
    semanticKey: key('h'),
    metadata: { valueType: { type: 'double', unit: '%' } },
  })
  const several = plan([reading, other], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(several.ok, false)
  if (!several.ok) assert.equal(several.problem.status, 'unsupported')
  const missing = plan([], { name: '计数', duration: { op: 'gt', value: '2h' } })
  assert.equal(missing.ok, false)
  if (!missing.ok) assert.deepEqual(missing.problem, { status: 'unmatched', name: '计数' })
})

test('a value or sample-time condition keeps the exact non-state reading', () => {
  const counted = entry({
    id: key('1'),
    name: '计数',
    semanticKey: key('c'),
    metadata: { valueType: { type: 'long', unit: '次' } },
  })
  const state = entry({
    id: key('2'),
    name: '开关',
    semanticKey: key('s'),
    metadata: stateMetadata,
  })
  const value = termOf([counted, state], { name: '计数', value: { op: 'gt', value: 3 } })
  assert.equal(value.terms[0].column, `semantic.group.${key('c')}`)
  assert.equal(value.matched[0].name, '计数')
  assert.deepEqual(value.terms[0].value, [{ column: 'value', termType: 'gt', value: 3 }])
  const time = termOf([counted, state], {
    name: '计数',
    time: { op: 'lt', value: '2026-12-12T08:00:00+08:00' },
  })
  assert.equal(time.terms[0].column, `semantic.group.${key('c')}`)
  assert.equal(time.terms[0].value[0].column, 'timestamp')
  assert.equal(time.matched[0].name, '计数')
})

test('an exact state reading wins duration over another state reading', () => {
  const exact = entry({
    id: key('1'),
    name: '开关',
    i18nName: 'Switch',
    semanticKey: key('s'),
    thingId: 'p1',
    objectName: '产品甲',
    metadata: stateMetadata,
  })
  const other = entry({
    id: key('2'),
    name: '运行',
    semanticKey: key('r'),
    thingId: 'p2',
    objectName: '产品乙',
    metadata: stateMetadata,
  })
  const resolved = termOf([other, exact], { name: '开关', duration: { op: 'gt', value: '2h' } })
  assert.equal(resolved.terms[0].column, `semantic.group.${key('s')}`)
  assert.equal(resolved.matched[0].name, '开关')
  assert.equal(resolved.matched[0].sourceId, 'p1')
  const byLabel = termOf([other, exact], { name: 'switch', duration: { op: 'gte', value: '30m' } })
  assert.equal(byLabel.terms[0].column, `semantic.group.${key('s')}`)
  assert.equal(byLabel.matched[0].name, 'Switch')
  assert.equal(byLabel.terms[0].value[0].value, 1_800_000)
})

test('product narrowing still applies after the state reading filter', () => {
  const counted = entry({
    id: key('1'),
    name: '计数',
    semanticKey: key('c'),
    thingId: 'p1',
    objectName: 'North Sensor',
    metadata: { valueType: { type: 'long' } },
  })
  const north = entry({
    id: key('2'),
    name: '开关',
    semanticKey: key('n'),
    thingId: 'p-north',
    objectName: 'North Sensor',
    metadata: stateMetadata,
  })
  const south = entry({
    id: key('3'),
    name: '运行',
    semanticKey: key('s'),
    thingId: 'p-south',
    objectName: 'South Gate',
    metadata: stateMetadata,
  })
  const named = plan(
    [counted, north, south],
    { name: '计数', duration: { op: 'gt', value: '2h' } },
    undefined,
    'north',
  )
  assert.equal(named.ok, true)
  if (!named.ok) return
  assert.equal(named.terms[0].column, `semantic.group.${key('n')}`)
  assert.equal(named.matched[0].name, '开关')
  assert.equal(named.matched[0].sourceId, 'p-north')
  const product = termOf(
    [counted, north, south],
    { name: '计数', duration: { op: 'gt', value: '2h' } },
    'p-south',
  )
  assert.equal(product.terms[0].column, `semantic.${key('3')}`)
  assert.equal(product.matched[0].name, '运行')
  assert.equal(product.matched[0].sourceId, 'p-south')
  const kept = plan(
    [counted, north, south],
    { name: '计数', duration: { op: 'gt', value: '2h' } },
    undefined,
    '计数',
  )
  assert.equal(kept.ok, false)
  if (!kept.ok && kept.problem.status === 'candidates') {
    assert.deepEqual(kept.problem.candidates.map((item) => item.name), ['开关', '运行'])
  } else {
    assert.fail('expected the state candidates')
  }
})

test('catalog lookup uses the list field scope and does not publish field hashes', () => {
  const query = catalogReadingCandidateQuery('开关')
  assert.equal(query.pageIndex, 0)
  assert.equal(query.pageSize, 20)
  assert.deepEqual(query.terms.slice(0, -1), DEVICE_CATALOG_CANDIDATE_SCOPE)
  assert.equal(query.terms.at(-1)?.column, 'keyword')
  assert.equal(query.terms.at(-1)?.value, '开关')
  assert.equal(isNumericValueType('byte'), true)
  assert.equal(isNumericValueType('double'), true)
  assert.equal(isNumericValueType('string'), false)
  assert.equal(isScalarCatalogEntry({ metadata: { valueType: { type: 'double' } } }), true)
  assert.equal(isScalarCatalogEntry({ metadata: { valueType: { type: 'object' } } }), false)
  assert.equal(isScalarCatalogEntry({ metadata: { valueType: { type: 'array' } } }), false)
  assert.equal(isStateCatalogEntry({ metadata: { expands: { valueSemantics: 'state' } } }), true)
  assert.equal(isStateCatalogEntry({ metadata: { expands: { valueSemantics: 'sample' } } }), false)
  assert.equal(catalogEntryUnit({ metadata: { valueType: { unit: ' % ' } } }), '%')
  assert.equal(catalogEntryUnit({ metadata: { valueType: { unit: '   ' } } }), undefined)
  const encoded = JSON.stringify(query)
  assert.match(encoded, /metric-template/)
  assert.match(encoded, /definitionScope/)
  assert.match(encoded, /sourceKey/)
  for (const language of ['zh', 'en', 'ja']) {
    const messages = JSON.parse(readFileSync(`locales/lang/${language}.json`, 'utf8')) as Record<string, string>
    for (const suffix of ['description', 'help', 'conditions']) {
      const text = messages[`Instance.homeAgent.tool.search.${suffix}`]
      assert.equal(typeof text, 'string')
      assert.match(text, /conditions/)
      assert.match(text, /sourceId/)
      assert.doesNotMatch(text, /semantic\.|ThingLatestData|object_execute|object_describe|latestRanking/)
      assert.doesNotMatch(text, /温度|离线/)
    }
    for (const suffix of ['description', 'help']) {
      assert.match(messages[`Instance.homeAgent.tool.search.${suffix}`], /Top-N/)
    }
    const candidates = messages['Instance.homeAgent.tool.search.reading.candidatesInstruction']
    const unsupported = messages['Instance.homeAgent.tool.search.reading.unsupportedInstruction']
    const constrained = messages['Instance.homeAgent.tool.search.readingConstrainedSummary']
    assert.match(candidates, /sourceId/)
    assert.match(candidates, /productId/)
    assert.match(unsupported, /readingSelection\.supported/)
    assert.match(messages['Instance.homeAgent.tool.search.productName'], /sourceId/)
    assert.match(constrained, /\{0\}/)
    assert.match(constrained, /\{1\}/)
    assert.doesNotMatch(`${candidates}\n${unsupported}\n${constrained}`, /温度|离线/)
  }
  const messages = {
    zh: JSON.parse(readFileSync('locales/lang/zh.json', 'utf8')) as Record<string, string>,
    en: JSON.parse(readFileSync('locales/lang/en.json', 'utf8')) as Record<string, string>,
    ja: JSON.parse(readFileSync('locales/lang/ja.json', 'utf8')) as Record<string, string>,
  }
  assert.match(messages.zh['Instance.homeAgent.tool.search.readingConstrainedSummary'], /拥有该读数/)
  assert.match(messages.zh['Instance.homeAgent.tool.search.readingConstrainedSummary'], /不在计数里/)
  assert.match(messages.en['Instance.homeAgent.tool.search.readingConstrainedSummary'], /have the reading/)
  assert.match(messages.en['Instance.homeAgent.tool.search.readingConstrainedSummary'], /not included/)
  assert.match(messages.ja['Instance.homeAgent.tool.search.readingConstrainedSummary'], /読み値を持つ/)
  const provider = readFileSync('views/device/Instance/homeAgentProvider.ts', 'utf8')
  const selectionSource = provider.slice(
    provider.indexOf('const readingSelectionResult'),
    provider.indexOf('const resolveReadingTerms'),
  )
  assert.equal(selectionSource.includes('readingConstrained'), false)
  assert.match(provider, /readingConstrained && total === 0/)
  assert.match(provider, /Instance\.homeAgent\.tool\.search\.readingConstrainedSummary/)
  assert.match(provider, /readingConstrained \? \{ matchedReadings, readingConstrained \}/)
  const zh = messages.zh
  assert.match(zh['Instance.homeAgent.tool.search.description'], /已登记/)
  assert.match(zh['Instance.homeAgent.tool.search.description'], /不支持跨设备排序\/Top-N 排行/)
  assert.match(zh['Instance.homeAgent.tool.search.description'], /不是新设备接入咨询的前置步骤/)
  assert.match(messages.en['Instance.homeAgent.tool.search.description'], /does not support cross-device sorting\/Top-N ranking/)
  assert.match(messages.ja['Instance.homeAgent.tool.search.description'], /デバイス間の並び替え・Top-N ランキング/)
  assert.doesNotMatch(zh['Instance.homeAgent.tool.search.description'], /温度|离线/)

  const runtimeRequire = createRequire(resolve(process.cwd(), '../../package.json'))
  const { createI18n } = runtimeRequire('vue-i18n') as {
    createI18n: (options: {
      legacy: boolean
      locale: string
      messages: Record<string, Record<string, string>>
      onError?: (err: Error) => void
    }) => { global: { t: (key: string, args?: unknown[]) => string } }
  }
  for (const language of ['zh', 'en', 'ja'] as const) {
    const errors: string[] = []
    const i18n = createI18n({
      legacy: false,
      locale: language,
      messages: { [language]: messages[language] },
      onError: (err) => errors.push(err.message),
    })
    for (const entryKey of Object.keys(messages[language])) {
      if (!entryKey.startsWith('Instance.homeAgent.tool.search.')) continue
      const rendered = i18n.global.t(entryKey, ['3', '2'])
      assert.notEqual(rendered, entryKey, `${language}.${entryKey} failed to render`)
    }
    assert.deepEqual(errors, [], `vue-i18n compilation errors in ${language}.json`)
    assert.match(i18n.global.t('Instance.homeAgent.tool.search.conditions'), /\{"op":"gt","value":1\}/)
  }
})
