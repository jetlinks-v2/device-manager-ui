import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { effectScope, ref, shallowRef, watch, nextTick } from 'vue'

const code = transformSync(readFileSync(new URL('../views/device/Product/hooks/useProductStateCounts.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'cjs' }).code
const flush = async () => { await nextTick(); await Promise.resolve(); await Promise.resolve(); await nextTick() }
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
function fixture(getProductCount) {
  const lifecycle = {}, scope = effectScope(), params = ref({ terms: [] }), module = { exports: {} }
  const vue = { ref, shallowRef, watch, onActivated: fn => lifecycle.activate = fn, onDeactivated: fn => lifecycle.deactivate = fn, onScopeDispose: fn => lifecycle.dispose = fn }
  new Function('require', 'module', 'exports', code)(name => name === 'vue' ? vue : { getProductCount }, module, module.exports)
  const state = scope.run(() => module.exports.useProductStateCounts(() => params.value))
  return { ...state, params, lifecycle, stop() { lifecycle.dispose(); scope.stop() } }
}
const count = result => ({ status: 200, result })

test('counts both states within the search range without changing the original query', async () => {
  const calls = [], f = fixture(async query => { calls.push(query); return count(query.terms.at(-1).value ? 6 : 59) })
  await flush()
  assert.deepEqual(f.counts.value, { 0: 59, 1: 6 })
  f.params.value = { terms: [{ column: 'name', termType: 'like', value: '%terminal%' }] }
  await flush()
  assert.equal(calls.length, 4)
  for (const query of calls.slice(2)) assert.deepEqual(query.terms[0], f.params.value.terms[0])
  assert.equal(f.params.value.terms.length, 1)
  assert.deepEqual(calls.slice(2).map(query => query.terms.at(-1).value), [1, 0])
  f.stop()
})

test('a superseded count response cannot overwrite the current search', async () => {
  const old = deferred(), calls = []
  const f = fixture((query, config) => { calls.push(config); return calls.length <= 2 ? old.promise : Promise.resolve(count(0)) })
  f.params.value = { terms: [{ column: 'id', termType: 'eq', value: 'new' }] }
  await flush()
  assert.equal(calls[0].signal.aborted, true)
  assert.deepEqual(f.counts.value, { 0: 0, 1: 0 })
  old.resolve(count(99))
  await flush()
  assert.deepEqual(f.counts.value, { 0: 0, 1: 0 })
  assert.equal(f.loading.value, false)
  f.stop()
})

test('partial and malformed failures never become zero or erase the other state', async () => {
  for (const failure of [() => Promise.reject(Error('network')), () => count(null), () => ({ status: 500, result: 0 }), () => count(-1)]) {
    const f = fixture(async query => query.terms.at(-1).value ? count(6) : failure())
    await flush()
    assert.equal(f.counts.value[1], 6)
    assert.equal(f.counts.value[0], undefined)
    assert.equal(f.loading.value, false)
    f.stop()
  }
})

test('refresh keeps accepted counts visible while replacing them with fresh results', async () => {
  const pending = deferred()
  let requests = 0
  const f = fixture(() => ++requests <= 2 ? Promise.resolve(count(6)) : pending.promise)
  await flush()
  const refresh = f.reload()
  assert.equal(f.loading.value, true)
  assert.equal(f.counts.value[1], 6)
  pending.resolve(count(7))
  await refresh
  assert.deepEqual(f.counts.value, { 0: 7, 1: 7 })
  f.stop()
})

test('deactivation cancels pending counts and activation resumes only incomplete work', async () => {
  const pending = deferred(), signals = []
  const f = fixture((query, config) => { signals.push(config.signal); return signals.length <= 2 ? pending.promise : Promise.resolve(count(1)) })
  f.lifecycle.deactivate()
  assert.equal(signals[0].aborted, true)
  pending.resolve(count(99))
  await flush()
  assert.deepEqual(f.counts.value, {})
  f.lifecycle.activate()
  await flush()
  assert.deepEqual(f.counts.value, { 0: 1, 1: 1 })
  f.lifecycle.deactivate()
  f.lifecycle.activate()
  assert.equal(signals.length, 4)
  f.stop()
})
