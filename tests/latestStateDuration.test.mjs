import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const result = await build({ stdin: { resolveDir: root, contents: `export * from './views/device/list/hooks/latestStateDuration'; export * from '${core}/components/ConditionFilter/utils'` },
  bundle: true, write: false, format: 'esm', platform: 'node', plugins: [{ name: 'duration-boundaries', setup(plugin) {
    plugin.onResolve({ filter: /^(@jetlinks-web\/utils|@jetlinks-web-core\/locales)$/ }, args => ({ path: args.path, namespace: 'fixture' }))
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const randomString=()=>Math.random().toString(); export default {global:{t:key=>key}}` }))
  } }] })
const api = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
globalThis.window = { btoa, atob }
const base = `semantic.${'a'.repeat(64)}`
const clause = (state, termType = 'gt', value = 86400000) => ({ column: api.stateDurationColumn(base, state), termType, value })
const withoutKeys = terms => terms.map(({ key, ...term }) => ({ ...term,
  ...(Array.isArray(term.terms) ? { terms: withoutKeys(term.terms) } : {}),
  ...(term.termType === 'latest' && Array.isArray(term.value) ? { value: withoutKeys(term.value) } : {}),
}))

test('aliases retain the exact scalar state and stable base definition', () => {
  for (const state of ['offline', 'online', false, true, 0, 1, '0', 'false', 'part.duration.offline / % 中文']) {
    const alias = api.stateDurationColumn(base, state)
    assert.equal(alias, `${base}.duration.${encodeURIComponent(JSON.stringify(state))}`)
    assert.deepEqual(api.parseStateDurationColumn(alias), { column: base, state })
  }
  assert.notEqual(api.stateDurationColumn(base, 0), api.stateDurationColumn(base, '0'))
  assert.notEqual(api.stateDurationColumn(base, false), api.stateDurationColumn(base, 'false'))
  for (const suffix of ['%XX', '%7B%7D', '%5B0%5D', 'null', 'undefined', ''])
    assert.equal(api.parseStateDurationColumn(`${base}.duration.${suffix}`), undefined)
  assert.equal(api.parseStateDurationColumn(base), undefined)
})

test('one selection expands to the original latest contract without mutating UI state', () => {
  const original = [clause('offline')], before = structuredClone(original)
  const expanded = api.expandStateDurationTerms(original)
  assert.equal(expanded.length, 1)
  assert.equal(expanded[0].column, base)
  assert.equal(expanded[0].termType, 'latest')
  assert.deepEqual(expanded[0].value.map(({ column, termType, value }) => ({ column, termType, value })), [
    { column: 'value', termType: 'eq', value: 'offline' },
    { column: 'duration', termType: 'gt', value: 86400000 },
  ])
  assert.deepEqual(original, before)
})

test('range and zero/false selections round trip without losing outer logic or groups', () => {
  const input = [{ type: 'or', terms: [
    { ...clause(false, 'gte', 0), key: 'disabled' },
    { ...clause(0, 'btw', [0, 1000]), type: 'or', key: 'idle' },
    { column: 'name', termType: 'eq', value: 'plant', type: 'and' },
  ] }]
  const before = structuredClone(input)
  assert.deepEqual(withoutKeys(api.collapseStateDurationTerms(api.expandStateDurationTerms(input))), withoutKeys(input))
  assert.deepEqual(input, before)
})

test('shared q stores canonical references and restores new and former compound conditions', () => {
  const selected = [clause('offline', 'gte', 86400000)]
  const canonical = api.expandStateDurationTerms(selected)
  const q = api.encodeConditionFilterQuery(canonical, [])
  assert.ok(q.startsWith('v3.'))
  const restored = api.decodeConditionFilterQuery(q, [])
  assert.equal(restored[0].column, base)
  assert.equal(api.parseStateDurationColumn(restored[0].column), undefined)
  assert.deepEqual(withoutKeys(api.collapseStateDurationTerms(restored)), selected)
  const old = [{ column: base, termType: 'latest', type: 'or', value: [
    { column: 'duration', termType: 'lte', value: 60000 },
    { column: 'value', termType: 'eq', value: false, type: 'and' },
  ] }]
  const [collapsed] = api.collapseStateDurationTerms(old)
  assert.equal(collapsed.column, api.stateDurationColumn(base, false))
  assert.equal(collapsed.termType, 'lte'); assert.equal(collapsed.type, 'or'); assert.equal(collapsed.value, 60000)
  const [expanded] = api.expandStateDurationTerms([collapsed])
  assert.equal(expanded.column, base)
  assert.deepEqual(new Map(expanded.value.map(term => [term.column, term.value])), new Map([['value', false], ['duration', 60000]]))
})

test('complex, disjunctive, extra or non-scalar constraints are never silently folded away', () => {
  const simple = api.expandStateDurationTerms([clause('offline')])[0]
  const cases = [
    { ...simple, value: [...simple.value, { column: 'timestamp', termType: 'gt', value: 0, type: 'and' }] },
    { ...simple, value: simple.value.map((term, i) => i ? { ...term, type: 'or' } : term) },
    { ...simple, value: simple.value.map(term => term.column === 'value' ? { ...term, termType: 'not' } : term) },
    { ...simple, value: simple.value.map(term => term.column === 'duration' ? { ...term, termType: 'in', value: [1, 2] } : term) },
    { ...simple, value: simple.value.map(term => term.column === 'value' ? { ...term, value: { state: 'offline' } } : term) },
    { ...simple, value: [{ terms: [simple.value[0]] }, simple.value[1]] },
    { ...simple, value: simple.value.map(term => term.column === 'value' ? { ...term, value: null } : term) },
  ]
  const before = structuredClone(cases)
  assert.deepEqual(api.collapseStateDurationTerms(cases), before)
  assert.deepEqual(cases, before)
})

test('unrelated fields and malformed aliases remain intact for normal query validation', () => {
  const input = [
    { column: 'state', termType: 'eq', value: 'offline' },
    { column: `${base}.duration.%XX`, termType: 'gt', value: 1000 },
    { column: base, termType: 'eq', value: false },
  ]
  assert.deepEqual(api.expandStateDurationTerms(input), input)
  assert.deepEqual(api.collapseStateDurationTerms(input), input)
})
