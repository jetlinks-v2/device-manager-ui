import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'

const source = readFileSync(new URL('../api/device.ts', import.meta.url), 'utf8')
const parsed = ts.createSourceFile('device.ts', source, ts.ScriptTarget.Latest, true)
const names = ['buildQueryBody', 'buildDeviceListQueryBody', 'buildScopedDeviceQueryBody', 'queryDevicePage_api']
const selected = parsed.statements.filter(statement => ts.isVariableStatement(statement)
  && statement.declarationList.declarations.some(declaration => names.includes(declaration.name.getText(parsed))))
const code = ts.transpileModule(selected.map(statement => statement.getFullText(parsed)).join('\n'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

test('directory pagination preserves semantic filters, scope, totals and selected readings', async () => {
  const calls = [], scope = [{ column: 'deviceType', value: 'gateway', termType: 'eq' }]
  const terms = [{ column: 'semantic.group.' + 'a'.repeat(64), value: [0, 21], termType: 'in' }]
  const values = [{ column: terms[0].column, value: 0 }]
  const request = { post: async (...args) => {
    calls.push(args)
    return { result: { data: [{ id: 'allowed', latestValues: values }], total: 501, pageIndex: 2, pageSize: 50 } }
  } }
  const exports = {}
  new Function('exports', 'request', 'prepareDeviceQueryTerm', 'withIotDeviceListDefaultTerms', 'toDevice', 'enrichDeviceAreaGroups', 'scopeDeviceQueryTerms', code)(
    exports, request, term => term, terms => terms, item => ({ ...item }), async rows => rows, (terms, base) => [{ terms: base }, { terms }],
  )
  const input = { terms, pageIndex: 2, pageSize: 50, sorts: [{ name: 'id', order: 'asc' }] }
  const result = await exports.queryDevicePage_api(input, scope)
  assert.equal(calls[0][0], '/device/instance/_directory')
  assert.deepEqual(calls[0][1].terms, [{ terms: scope }, { terms }])
  assert.deepEqual(calls[0][1].sorts, input.sorts)
  assert.equal(result.total, 501)
  assert.equal(result.pageIndex, 2)
  assert.equal(result.pageSize, 50)
  assert.equal(result.data[0].latestValues[0].value, 0)
  assert.equal(input.terms.length, 1)
})
