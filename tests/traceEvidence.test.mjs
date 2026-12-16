import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { transformSync } from 'esbuild'
import * as vue from 'vue'

const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, '..')
const flush = async () => { await vue.nextTick(); await new Promise(done => setImmediate(done)); await vue.nextTick() }
const first = 'abcdef0123456789abcdef0123456789', second = 'fedcba9876543210fedcba9876543210'
function harness(visible = true) {
  const scope = vue.effectScope(), identity = vue.ref({ accountId: 'admin', projectId: 'one' })
  const auth = vue.reactive({ permissions: {} }), calls = [], cache = new Map()
  const traceId = vue.ref(first), active = vue.ref(visible), node = vue.ref()
  const request = (id, signal, target) => new Promise((resolve, reject) => calls.push({ id, signal, target, resolve, reject }))
  function load(path) {
    if (cache.has(path)) return cache.get(path)
    const module = { exports: {} }, { code } = transformSync(readFileSync(path, 'utf8'), { loader: 'ts', format: 'cjs' })
    new Function('require', 'module', 'exports', code)(id => {
      if (id === '@jetlinks-web-core/store/auth') return { useAuthStore: () => auth }
      if (id.endsWith('/useDiagnosticScope')) return { useDiagnosticScope: () => identity }
      if (id.endsWith('/diagnostics/status')) return { diagnosticErrorState: error => ({ status: error.status === 403 ? 'forbidden' : error.status === 404 ? 'unsupported' : 'error' }) }
      if (id.endsWith('/api/link/diagnostics')) return { queryTrace: (id, signal) => request(id, signal), queryEdgeTrace: (target, id, signal) => request(id, signal, target) }
      if (id.startsWith('@jetlinks-web-core/components/RuntimeDiagnostics/')) return load(resolve(root, '../../jetlinks-web-core/src/components/RuntimeDiagnostics', `${id.split('/').at(-1)}.ts`))
      return id.startsWith('.') ? load(resolve(dirname(path), `${id}.ts`)) : require(id)
    }, module, module.exports)
    cache.set(path, module.exports); return module.exports
  }
  const { useTraceEvidence } = load(resolve(root, 'components/TraceEvidence/useTraceEvidence.ts'))
  const view = scope.run(() => useTraceEvidence(traceId, active, node))
  return { view, scope, identity, auth, calls, traceId, active, node }
}
const span = (id, spanId = 'one') => ({ traceId: id, spanId, name: 'request', startWithNanos: '1', endWithNanos: '2' })

test('embedded trace queries only the saved identity and cancels hidden, replaced and disposed requests', async () => {
  const h = harness(false)
  assert.equal(h.calls.length, 0)
  h.active.value = true; await flush()
  assert.equal(h.calls[0].id, first)
  h.active.value = false; await flush()
  assert.equal(h.calls[0].signal.aborted, true)
  h.calls[0].resolve([span(first)]); await flush()
  assert.equal(h.view.tab.value.data, undefined)
  h.active.value = true; await flush()
  h.traceId.value = second; await flush()
  assert.equal(h.calls[1].signal.aborted, true)
  assert.equal(h.calls.at(-1).id, second)
  h.calls.at(-1).resolve([span(second)]); await flush()
  assert.equal(h.view.tab.value.data[0].traceId, second)
  h.view.select({ id: 'one', key: 'selected-row' })
  assert.equal(h.view.tab.value.selectedId, 'selected-row')
  void h.view.refresh(); await flush()
  h.scope.stop()
  assert.equal(h.calls.at(-1).signal.aborted, true)
})

test('identity, project and permission changes discard previous evidence and reject old responses', async () => {
  const h = harness()
  h.calls[0].resolve([span(first)]); await flush()
  assert.equal(h.view.tab.value.data.length, 1)
  h.identity.value = { accountId: 'admin', projectId: 'two' }; await flush()
  assert.equal(h.view.tab.value.data, undefined)
  const old = h.calls.at(-1)
  h.auth.permissions = { changed: ['query'] }; await flush()
  assert.equal(old.signal.aborted, true)
  old.resolve([span(first, 'stale')]); await flush()
  assert.equal(h.view.tab.value.data, undefined)
  h.identity.value = { accountId: '', projectId: '' }; await flush()
  assert.equal(h.calls.at(-1).signal.aborted, true)
  assert.equal(h.view.tab.value, undefined)
  h.scope.stop()
})

test('edge evidence uses the existing exact proxy and retains its source while HTTP refusal stays forbidden', async () => {
  const h = harness(false)
  h.node.value = 'edge /?#'; h.active.value = true; await flush()
  assert.deepEqual(h.calls[0].target, { key: 'device:edge /?#', thingType: 'device', thingId: 'edge /?#' })
  h.calls[0].resolve([span(first)]); await flush()
  assert.equal(h.view.tab.value.data[0].edgeSource.thingId, 'edge /?#')
  void h.view.refresh(); await flush()
  h.calls.at(-1).reject({ status: 403 }); await flush()
  assert.equal(h.view.tab.value.state.status, 'forbidden')
  assert.equal(h.view.tab.value.data, undefined)
  h.scope.stop()
})
