import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { Subject, from, map } from 'rxjs'
import { compileScript, parse } from 'vue/compiler-sfc'

function compile(path, dependencies, transform = text => text) {
  const code = transformSync(transform(readFileSync(new URL(path, import.meta.url), 'utf8')), { loader: 'ts', format: 'cjs' }).code
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => {
    assert.ok(id in dependencies, `Missing dependency: ${id}`)
    return dependencies[id]
  }, module, module.exports)
  return module.exports
}
const tick = async () => { await Promise.resolve(); await vue.nextTick() }
const target = (action = 'enable') => ({ action, scopeLabel: 'Selected devices', terms: [{ column: 'id', termType: 'in', value: ['a', 'b'] }], ids: ['a', 'b'] })
function fixture(preview = async () => 2, canExecute) {
  const results = new Subject(), calls = [], closed = []
  const dependencies = { vue, 'vue-i18n': { useI18n: () => ({ t: key => key }) }, '../../../../api/deviceBatch': {
    previewDeviceBatch: preview,
    runDeviceBatch: value => { calls.push(value); return results },
  }, 'vue-router': { onBeforeRouteLeave: () => {} }, '@vueuse/core': { useEventListener: () => {} } }
  const module = compile('../views/device/list/hooks/useDeviceBatchOperation.ts', dependencies)
  const scope = vue.effectScope()
  const operation = scope.run(() => module.useDeviceBatchOperation(value => closed.push(value), canExecute))
  return { operation, scope, results, calls, closed }
}

test('confirmation keeps a snapshot and never starts while counting, at zero, or on count failure', async () => {
  let resolve, reject
  const test = fixture(() => new Promise((a, b) => { resolve = a; reject = b }))
  try {
    const input = vue.reactive(target())
    test.operation.open(input); test.operation.start()
    input.ids.push('later'); input.terms[0].value.push('later')
    assert.equal(test.calls.length, 0)
    assert.deepEqual([...test.operation.model.value.target.ids], ['a', 'b'])
    reject(new Error('count failed')); await tick()
    assert.equal(test.operation.model.value.phase, 'prepareError')
    assert.equal(test.operation.model.value.error, 'count failed')
    const retry = test.operation.retry(); resolve(0); await retry
    assert.equal(test.operation.model.value.phase, 'ready')
    test.operation.start(); assert.equal(test.calls.length, 0)
    test.operation.close(); assert.equal(test.operation.model.value, undefined)
  } finally { test.scope.stop() }
})

test('processed count reaching the estimate does not complete until the stream completes', async () => {
  const test = fixture()
  try {
    test.operation.open(target()); await tick(); test.operation.start(); test.operation.start()
    assert.equal(test.calls.length, 1)
    test.results.next({ processed: 1, succeeded: 1, failed: 0 })
    test.results.next({ processed: 1, succeeded: 0, failed: 1, message: 'invalid product configuration' })
    const state = test.operation.model.value
    assert.equal(state.phase, 'running')
    assert.equal(state.processed, 2); assert.equal(state.succeeded, 1); assert.equal(state.failed, 1)
    assert.equal(state.lastFailure, 'invalid product configuration')
    test.results.complete(); assert.equal(state.phase, 'completed')
    test.operation.close(); assert.deepEqual(test.closed, [false], 'partial failures preserve selection')
  } finally { test.scope.stop() }
})

test('repeated count clicks cannot reset a running operation or allow duplicate execution', async () => {
  let resolve, previews = 0
  const test = fixture(() => { previews++; return new Promise(value => { resolve = value }) })
  test.operation.open(target()); test.operation.retry(); test.operation.retry()
  assert.equal(previews, 1)
  resolve(2); await tick(); test.operation.start(); await test.operation.retry()
  assert.equal(previews, 1); assert.equal(test.operation.model.value.phase, 'running')
  test.operation.start(); assert.equal(test.calls.length, 1)
  test.scope.stop()
})

test('connection errors preserve known results and the unconfirmed count', async () => {
  const test = fixture()
  try {
    test.operation.open(target()); await tick(); test.operation.start()
    test.results.next({ processed: 1, succeeded: 1, failed: 0 })
    test.results.error(new Error('network disconnected'))
    assert.equal(test.operation.model.value.phase, 'interrupted')
    assert.equal(test.operation.model.value.succeeded, 1)
    assert.equal(test.operation.model.value.remaining, 1)
    test.operation.close(); assert.deepEqual(test.closed, [false])
  } finally { test.scope.stop() }
})

test('closing during execution asks first; stopping unsubscribes and retains results for verification', async () => {
  const test = fixture()
  try {
    test.operation.open(target()); await tick(); test.operation.start()
    test.operation.close()
    assert.equal(test.operation.model.value.confirmStop, true)
    assert.equal(test.results.observed, true)
    assert.equal(test.closed.length, 0)
    test.operation.stop()
    assert.equal(test.results.observed, false)
    assert.equal(test.operation.model.value.phase, 'stopped')
    assert.equal(test.operation.model.value.remaining, 2)
    test.operation.close(); assert.deepEqual(test.closed, [false])
  } finally { test.scope.stop() }
})

test('count responses after closing cannot reopen the operation, and disposing releases the stream', async () => {
  let resolve
  const pending = fixture(() => new Promise(value => { resolve = value }))
  pending.operation.open(target()); pending.operation.close(); resolve(2); await tick()
  assert.equal(pending.operation.model.value, undefined); pending.scope.stop()
  const running = fixture()
  running.operation.open(target()); await tick(); running.operation.start()
  assert.equal(running.results.observed, true)
  running.scope.stop(); assert.equal(running.results.observed, false)
  assert.equal(running.closed.length, 0)
})

test('completion or disconnection while the stop reminder is open returns to the results', async () => {
  for (const finish of ['complete', 'error']) {
    const test = fixture()
    test.operation.open(target()); await tick(); test.operation.start(); test.operation.close()
    assert.equal(test.operation.model.value.confirmStop, true)
    if (finish === 'error') test.results.error(new Error('disconnected'))
    else test.results.complete()
    assert.equal(test.operation.model.value.confirmStop, false)
    test.operation.close(); assert.equal(test.operation.model.value, undefined)
    test.scope.stop()
  }
})

test('normal completion and expected-count changes have different selection outcomes', async () => {
  for (const processed of [1, 2]) {
    const test = fixture()
    test.operation.open(target()); await tick(); test.operation.start()
    test.results.next({ processed, succeeded: processed, failed: 0 }); test.results.complete()
    assert.equal(test.operation.model.value.remaining, 2 - processed)
    test.operation.close(); assert.deepEqual(test.closed, [processed === 2]); test.scope.stop()
  }
})

test('API uses body-based streams and retains failures; delete preview groups existing OR terms', async () => {
  const requests = [], counts = [], stream = new Subject()
  const queryTerms = compile('../api/deviceQueryTerms.ts', {})
  const api = compile('../api/deviceBatch.ts', {
    '@jetlinks-web-core/locales': { default: { global: { t: key => key } } },
    '@jetlinks-web/core': { ndJson: { post: (...args) => { requests.push(args); return stream } } },
    rxjs: { from, map }, './instance': {
      batchDeleteDevice: async () => ({ result: 1 }),
      getDeviceNumber: async query => { counts.push(query); return { result: 1 } },
    },
    './deviceQueryTerms': queryTerms,
  })
  const deletion = { ...target('delete'), terms: [{ column: 'id', termType: 'eq', value: 'a' }, { column: 'id', termType: 'eq', type: 'or', value: 'b' }] }
  assert.equal(await api.previewDeviceBatch(deletion), 1)
  assert.deepEqual(counts[0].terms, [{ terms: deletion.terms }, { column: 'state', termType: 'eq', value: 'notActive' }])
  const updates = [], errors = []
  const subscription = api.runDeviceBatch(target('disable')).subscribe({ next: value => updates.push(value), error: value => errors.push(value) })
  assert.equal(requests[0][0], '/device-instance/batch/_unDeploy')
  assert.deepEqual(JSON.parse(requests[0][1]), ['a', 'b'])
  stream.next({ success: false, total: 1, message: 'failed' })
  assert.deepEqual(updates, [{ processed: 1, succeeded: 0, failed: 1, message: 'failed' }])
  stream.next({ success: true, total: -1 }); assert.equal(errors.length, 1)
  subscription.unsubscribe()
  const deletionResult = await new Promise((resolve, reject) => api.runDeviceBatch(deletion).subscribe({ next: resolve, error: reject }))
  assert.equal(deletionResult.succeeded, 1)
  for (const skipKeywordExpand of [false, true]) {
    const query = { ...target(), ids: undefined, terms: [{ column: 'name', termType: 'like', value: 'example', skipKeywordExpand }] }
    await api.previewDeviceBatch(query)
    const sub = api.runDeviceBatch(query).subscribe({ error() {} })
    assert.deepEqual(requests.at(-1)[1], counts.at(-1), 'preview and execution must use the same canonical scope')
    assert.equal(JSON.stringify(requests.at(-1)[1]).includes('skipKeywordExpand'), false)
    sub.unsubscribe()
  }
})

test('view presents numbers and progress without inventing percentages for ordinary requests', () => {
  const component = compile('../views/device/list/components/DeviceBatchOperationModal.vue', {
    vue, 'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) },
  }, source => compileScript(parse(source).descriptor, { id: 'device-batch-view' }).content).default
  const props = vue.reactive({ model: { target: target(), phase: 'running', expected: 1000, processed: 420 } })
  const view = component.setup(props, { expose() {}, emit() {} })
  assert.equal(view.percent.value, 42)
  props.model.processed = 1001; assert.equal(view.percent.value, undefined)
  props.model.target.action = 'delete'; assert.equal(view.percent.value, undefined)
  props.model.target.action = 'enable'; props.model.phase = 'completed'; assert.equal(view.percent.value, 100)
})

test('revoked permission is checked again immediately before executing a previewed target', async t => {
  let granted = true
  const { operation, calls, scope } = fixture(async () => 2, action => granted && action === 'enable')
  t.after(() => scope.stop())
  operation.open(target())
  await tick()
  assert.equal(operation.allowed.value, true)
  granted = false
  operation.start()
  assert.equal(calls.length, 0)
  assert.equal(operation.model.value.phase, 'ready')
})
