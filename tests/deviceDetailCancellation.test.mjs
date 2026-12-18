import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { runtimeModules } from './helpers/runtimeModules.mjs'
const { scopeDeviceQueryTerms } = runtimeModules().load('api/deviceQueryTerms.ts')

// Execute production request functions with only their transport and unrelated mappers replaced.
function load(file, names, bindings) {
  const source = ts.createSourceFile(file, readFileSync(new URL(file, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  const statements = source.statements.filter(node => ts.isVariableStatement(node)
    ? node.declarationList.declarations.some(item => names.includes(item.name.getText(source)))
    : ts.isFunctionDeclaration(node) && names.includes(node.name?.text))
  assert.equal(statements.length, names.length)
  const code = ts.transpileModule(statements.map(node => node.getText(source)).join('\n'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  new Function('exports', ...Object.keys(bindings), code)(exports, ...Object.values(bindings))
  return exports
}

test('runtime enrichment passes the same signal to its runtime and alarm request boundaries', async () => {
  const signal = new AbortController().signal, calls = []
  const request = { post: async (path, body, options) => {
    calls.push({ path, body, options })
    return { result: path === '/space/bind/_query' ? [] : path === '/device/instance/_group-bindings' ? {}
      : path.endsWith('_runtime-query') ? { data: [{ id: 'one' }] }
      : path.endsWith('_aggregation') ? [] : { data: [] } }
  } }
  const unwrapResult = response => response.result
  const alarm = load('../api/alarmRecord.ts', ['queryRuntimeDeviceAlarmInfo'], {
    request, unwrapResult, buildAlarmQueryTerms: ids => ids,
  })
  const group = load('../api/deviceGroup.ts', ['queryRuntimeDevices_api'], {
    request, unwrapResult, toDeviceGroup: value => value, toRuntimeDevice: value => value,
    buildQueryBody: value => value, buildRuntimeQueryBody: value => value, scopeDeviceQueryTerms, ...alarm,
  })
  await group.queryRuntimeDevices_api({}, [], signal)
  assert.deepEqual(calls.map(call => call.path).sort(), ['/device/group/device/_runtime-query',
    '/alarm/record/device/_aggregation', '/alarm/record/device/_query'].sort())
  assert.ok(calls.every(call => call.options.signal === signal))
})

test('both media request APIs forward cancellation without changing their request bodies', async () => {
  const signal = new AbortController().signal, calls = []
  const request = { post: async (path, body, options) => { calls.push({ path, body, options }); return { result: [] } } }
  const file = '../../jetlinks-media-ui/api/device.ts'
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(() => ({ request }), module, module.exports)
  await module.exports.default.list({ paging: false }, signal)
  const media = load('../../jetlinks-media-ui/api/deviceChannelCount.ts', ['asRecord', 'countMap', 'queryMediaDeviceChannelCounts'], { request })
  await media.queryMediaDeviceChannelCounts(['one'], signal)
  assert.ok(calls.every(call => call.options.signal === signal))
  assert.equal(calls[0].path, '/media/device/_query/')
  assert.deepEqual(calls[1].body.filter.terms, [{ column: 'deviceId', termType: 'in', value: ['one'] }])
})
