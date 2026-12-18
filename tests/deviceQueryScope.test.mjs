import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

const source = ts.createSourceFile('device.ts', readFileSync(new URL('../api/device.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
const names = new Set(['buildQueryBody', 'buildDeviceListQueryBody', 'buildScopedDeviceQueryBody', 'queryDeviceRows_api', 'countDevice_api', 'aggregateDevices_api'])
// 主运行区的目录 API 名称不同，同样验证公共范围组合。
const mainNames = new Set([...names, 'queryDeviceDirectorySlice_api'])
const scopeSource = ts.createSourceFile('deviceQueryTerms.ts', readFileSync(new URL('../api/deviceQueryTerms.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
const scopeDeclaration = scopeSource.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(item => item.name.getText(scopeSource) === 'scopeDeviceQueryTerms')).getText(scopeSource)
const code = ts.transpileModule(scopeDeclaration + '\n' + source.statements.filter(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(item => mainNames.has(item.name.getText(source)))).map(node => node.getText(source)).join('\n'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText

function matches(row, terms) {
  const alternatives = [[]]
  for (const term of terms) {
    if (term.type === 'or' && alternatives.at(-1).length) alternatives.push([])
    alternatives.at(-1).push(term.terms ? matches(row, term.terms) : row[term.column] === term.value)
  }
  return alternatives.some(values => values.every(Boolean))
}

test('list, count and aggregation keep fixed scope outside user OR conditions', async () => {
  const calls = [], api = {}
  const request = { post: async (url, body, options) => { calls.push({ url, body, options }); return { result: url.includes('_count') ? 0 : [] } } }
  new Function('exports', 'request', 'prepareDeviceQueryTerm', 'withIotDeviceListDefaultTerms', 'toDevice', 'enrichDeviceAreaGroups', 'unwrapResult', code)(
    api, request, term => term, terms => [{ column: 'defaultScope', value: true }, ...terms], row => row, async rows => rows, response => response.result,
  )
  const scope = [{ column: 'productId', value: 'a' }, { column: 'productId', value: 'b', type: 'or' }]
  const query = { terms: [{ column: 'state', value: 'online' }, { column: 'state', value: 'offline', type: 'or' }], context: { marker: 'preserved' } }
  const original = JSON.stringify({ scope, query }), signal = new AbortController().signal
  if (api.queryDeviceRows_api) await api.queryDeviceRows_api(query, scope, signal)
  else await api.queryDeviceDirectorySlice_api(query, scope, undefined, signal)
  await api.countDevice_api(query, scope, signal)
  await api.aggregateDevices_api({ filter: query, columns: [{ column: 'id', aggregation: 'COUNT' }] }, scope, signal)
  assert.equal(calls.length, 3)
  for (const { body, options } of calls) {
    const filter = body.filter ?? body
    assert.equal(matches({ productId: 'other', state: 'offline' }, filter.terms), false)
    assert.equal(matches({ productId: 'a', state: 'online' }, filter.terms), true)
    assert.equal(matches({ productId: 'b', state: 'offline' }, filter.terms), true)
    assert.equal(filter.context.marker, 'preserved')
    assert.equal(options.signal, signal)
  }
  assert.equal(JSON.stringify({ scope, query }), original)
  await api.countDevice_api(query)
  assert.equal(calls.at(-1).body.terms[0].column, 'defaultScope')
  await api.countDevice_api(query, [])
  assert.equal(matches({ productId: 'other', state: 'offline' }, calls.at(-1).body.terms), true)
})
