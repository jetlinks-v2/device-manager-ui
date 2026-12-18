import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}
function pageResult(pageIndex = 0) {
  return { status: 200, result: { total: 53, data: Array.from({ length: pageIndex < 2 ? 24 : 5 }, (_, index) => ({ id: `p-${pageIndex * 24 + index}`, deviceCount: index })) } }
}
function fixture(t, overrides = {}) {
  const activated = [], deactivated = [], queries = [], enrichments = []
  const modules = runtimeModules({
    vue: { ...vue, onActivated: handler => activated.push(handler), onDeactivated: handler => deactivated.push(handler) },
    '../../../../api/product': {
      queryDetailList: (query, options) => {
        queries.push({ query, signal: options.signal })
        return overrides.query?.(query, options) ?? Promise.resolve(pageResult(query.pageIndex))
      },
      queryNoPagingPost: (query, options) => {
        enrichments.push({ query, signal: options.signal })
        return overrides.enrich?.(query, options) ?? Promise.resolve({ status: 200, result: query.terms[0].value.map(id => ({ id, manufacturer: 'current' })) })
      },
    },
  })
  const scope = vue.effectScope(), params = vue.ref({ terms: [{ column: 'name', termType: 'like', value: '%产品%' }] })
  const state = scope.run(() => modules.load('views/device/Product/hooks/useProductDirectory.ts').useProductDirectory(() => params.value))
  t.after(() => scope.stop())
  return { state, scope, queries, enrichments, activate: () => activated.forEach(handler => handler()), deactivate: () => deactivated.forEach(handler => handler()) }
}

test('idle cached products preserve rows and filters and continue the next page with a live signal', async t => {
  const f = fixture(t)
  f.activate()
  await tick()
  const initialSignal = f.queries[0].signal
  assert.equal(initialSignal.aborted, false)
  await f.state.loadMore(); await tick()
  const loaded = f.state.items.value.map(row => row.id)
  assert.equal(loaded.length, 48)
  f.deactivate()
  assert.equal(initialSignal.aborted, true)
  f.activate(); await tick()
  assert.equal(f.queries.length, 2)
  assert.deepEqual(f.state.items.value.map(row => row.id), loaded)
  await f.state.loadMore(); await tick()
  assert.deepEqual(f.queries.map(call => call.query.pageIndex), [0, 1, 2])
  assert.notEqual(f.queries[2].signal, initialSignal)
  assert.equal(f.queries[2].signal.aborted, false)
  assert.deepEqual(f.queries[2].query.terms, [{ column: 'name', termType: 'like', value: '%产品%' }])
  assert.equal(f.state.items.value.length, 53)
  assert.equal(f.state.more.value, false)
  assert.equal(f.state.error.value, false)
})

test('deactivation cancels the initial in-flight query and activation resumes it once without accepting stale rows', async t => {
  const pending = deferred()
  let reads = 0
  const f = fixture(t, { query: () => ++reads === 1 ? pending.promise : Promise.resolve(pageResult()) })
  f.activate()
  const first = f.queries[0]
  f.deactivate()
  assert.equal(first.signal.aborted, true)
  assert.equal(f.state.loading.value, false)
  f.activate(); await tick()
  assert.equal(f.queries.length, 2)
  assert.deepEqual(f.queries.map(call => call.query.pageIndex), [0, 0])
  assert.equal(f.queries[1].signal.aborted, false)
  assert.equal(f.state.items.value.length, 24)
  pending.resolve({ status: 200, result: { data: [{ id: 'stale' }], total: 1 } }); await tick()
  assert.equal(f.state.items.value.some(row => row.id === 'stale'), false)
  assert.equal(f.state.error.value, false)
})

test('a pending enrichment is cancelled and resumed without repeating its accepted product page', async t => {
  const pending = deferred()
  let enrichments = 0
  const f = fixture(t, { enrich: () => ++enrichments === 1 ? pending.promise : undefined })
  f.activate(); await tick()
  assert.equal(f.state.items.value.length, 24)
  assert.equal(f.state.items.value.every(row => row.informationLoading), true)
  f.deactivate()
  assert.equal(f.enrichments[0].signal.aborted, true)
  f.activate(); await tick()
  assert.equal(f.queries.length, 1)
  assert.equal(f.enrichments.length, 2)
  assert.equal(f.enrichments[1].signal.aborted, false)
  assert.equal(f.state.items.value.every(row => row.manufacturer === 'current' && !row.informationLoading), true)
  pending.resolve({ status: 200, result: [{ id: 'p-0', manufacturer: 'stale' }] }); await tick()
  assert.equal(f.state.items.value[0].manufacturer, 'current')
})

test('scope disposal aborts the active product query and rejects its later response', async t => {
  const pending = deferred(), f = fixture(t, { query: () => pending.promise })
  f.activate()
  f.scope.stop()
  assert.equal(f.queries[0].signal.aborted, true)
  pending.resolve(pageResult()); await tick()
  assert.deepEqual(f.state.items.value, [])
  assert.equal(f.enrichments.length, 0)
})
