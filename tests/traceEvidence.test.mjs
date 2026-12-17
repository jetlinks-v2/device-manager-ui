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
function harness(visible = true, communicationsOnly = false) {
  const scope = vue.effectScope(), identity = vue.ref({ accountId: 'admin', projectId: 'one' })
  const auth = vue.reactive({ permissions: {} }), calls = [], cache = new Map()
  const traceId = vue.ref(first), active = vue.ref(visible), node = vue.ref(), device = vue.ref(), historyCalls = [], configCalls = []
  const request = (id, signal, target) => new Promise((resolve, reject) => calls.push({ id, signal, target, resolve, reject }))
  function load(path) {
    if (cache.has(path)) return cache.get(path)
    const module = { exports: {} }, { code } = transformSync(readFileSync(path, 'utf8'), { loader: 'ts', format: 'cjs' })
    new Function('require', 'module', 'exports', code)(id => {
      if (id === '@jetlinks-web-core/store/auth') return { useAuthStore: () => auth }
      if (id.endsWith('/useDiagnosticScope')) return { useDiagnosticScope: () => identity }
      if (id.endsWith('/diagnostics/status')) return { diagnosticErrorState: error => ({ status: error.status === 403 ? 'forbidden' : error.status === 404 ? 'unsupported' : 'error' }) }
      if (id.endsWith('/api/link/diagnostics')) return { queryTrace: (id, signal) => request(id, signal), queryEdgeTrace: (target, id, signal) => request(id, signal, target) }
      if (id.endsWith('/api/link/traceHistory')) return {
        queryTraceHistory: (device, id, page, signal, proxy) => new Promise((resolve, reject) => historyCalls.push({ device, id, page, signal, proxy, resolve, reject })),
        traceHistorySavingEnabled: (device, signal, proxy) => new Promise((resolve, reject) => configCalls.push({ device, signal, proxy, resolve, reject })),
      }
      if (id.startsWith('@jetlinks-web-core/components/RuntimeDiagnostics/')) return load(resolve(root, '../../jetlinks-web-core/src/components/RuntimeDiagnostics', `${id.split('/').at(-1)}.ts`))
      return id.startsWith('.') ? load(resolve(dirname(path), `${id}.ts`)) : require(id)
    }, module, module.exports)
    cache.set(path, module.exports); return module.exports
  }
  const { useTraceEvidence } = load(resolve(root, 'components/TraceEvidence/useTraceEvidence.ts'))
  const view = scope.run(() => useTraceEvidence(traceId, active, node, device, communicationsOnly))
  return { view, scope, identity, auth, calls, traceId, active, node, device, historyCalls, configCalls }
}
const span = (id, spanId = 'one') => ({ traceId: id, spanId, name: 'request', startWithNanos: '1', endWithNanos: '2' })

test('communication mode excludes system and other-device spans and does not scan unrelated edges', async () => {
  const h = harness(false, true)
  h.device.value = 'camera'; h.active.value = true; await flush()
  h.calls[0].resolve([
    { ...span(first, 'sql'), name: '/_sql/select', attributes: { deviceId: 'camera' } },
    { ...span(first, 'other'), name: '/device/other/downstream' },
    { ...span(first, 'sip'), name: '/device/camera/downstream', attributes: { message: 'INVITE sip:camera SIP/2.0' } },
    { ...span(first, 'protocol'), name: '/protocol/gb28181/camera/send' },
  ]); await flush()
  assert.deepEqual(h.view.tab.value.data.map(value => value.spanId), ['sip', 'protocol'])
  assert.equal(h.historyCalls.length, 0); assert.equal(h.calls.length, 1)
  h.scope.stop()
})

test('system spans without device communication still fall back to exact device history', async () => {
  const h = harness(false, true)
  h.device.value = 'camera'; h.active.value = true; await flush()
  h.calls[0].resolve([{ ...span(first), name: '/java/service/start' }]); await flush()
  assert.equal(h.historyCalls[0].device, 'camera'); assert.equal(h.historyCalls[0].id, first)
  h.active.value = false; await flush()
  assert.equal(h.historyCalls[0].signal.aborted, true)
  h.historyCalls[0].resolve({ spans: [span(first)], count: 1, total: 1 }); await flush()
  assert.equal(h.view.tab.value.data, undefined)
  h.scope.stop()
})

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

test('saved device history is read only after an empty trace and paged by the exact original identity', async () => {
  const h = harness(false)
  h.device.value = 'device-one'; h.node.value = 'edge-one'; h.active.value = true; await flush()
  h.calls[0].resolve([]); await flush()
  assert.equal(h.historyCalls.length, 1)
  const firstPage = h.historyCalls[0]
  assert.deepEqual([firstPage.device, firstPage.id, firstPage.page, firstPage.proxy], ['device-one', first, 0, 'edge-one'])
  firstPage.resolve({ spans: [span(first)], count: 1, total: 3 }); await flush()
  assert.equal(h.view.history.value.loaded, 1)
  assert.equal(h.configCalls.length, 0)
  const next = h.view.loadMore(); await flush()
  assert.equal(h.historyCalls[1].page, 1)
  h.historyCalls[1].resolve({ spans: [span(first), span(first, 'two')], count: 2, total: 3 }); await next
  assert.equal(h.view.tab.value.data.length, 2)
  assert.equal(h.view.history.value.loaded, 3)
  await h.view.loadMore(); assert.equal(h.historyCalls.length, 2)
  h.scope.stop()
})

test('trace refusals and failures never switch to a different history permission path', async () => {
  for (const status of [403, 500]) {
    const h = harness(false); h.device.value = 'one'; h.active.value = true; await flush()
    h.calls[0].reject({ status }); await flush()
    assert.equal(h.historyCalls.length, 0)
    assert.equal(h.configCalls.length, 0)
    h.scope.stop()
  }
})

test('an available trace remains authoritative without reading or copying device history', async () => {
  const h = harness(false); h.device.value = 'one'; h.active.value = true; await flush()
  h.calls[0].resolve([span(first)]); await flush()
  assert.equal(h.view.tab.value.data.length, 1)
  assert.equal(h.historyCalls.length, 0)
  assert.equal(h.configCalls.length, 0)
  assert.equal(h.view.history.value, undefined)
  h.scope.stop()
})

test('device changes, hidden views and scope disposal cancel history and reject late pages', async () => {
  const h = harness(false); h.device.value = 'one'; h.active.value = true; await flush()
  h.calls[0].resolve([]); await flush()
  const old = h.historyCalls[0]
  h.device.value = 'two'; await flush()
  assert.equal(old.signal.aborted, true)
  old.resolve({ spans: [span(first, 'old')], count: 1, total: 1 }); await flush()
  assert.equal(h.view.tab.value.data, undefined)
  h.calls.at(-1).resolve([]); await flush()
  h.historyCalls.at(-1).resolve({ spans: [span(first)], count: 1, total: 3 }); await flush()
  const loading = h.view.loadMore(); await flush()
  const more = h.historyCalls.at(-1)
  h.active.value = false; await flush()
  assert.equal(more.signal.aborted, true)
  more.resolve({ spans: [span(first, 'late')], count: 1, total: 3 }); await loading
  assert.equal(h.view.tab.value.data.length, 1)
  h.active.value = true; await flush()
  const again = h.view.loadMore(); await flush()
  h.scope.stop(); assert.equal(h.historyCalls.at(-1).signal.aborted, true)
  h.historyCalls.at(-1).resolve({ spans: [], count: 0, total: 0 }); await again
})

test('empty history checks the current save switch without enabling it; history denials remain forbidden', async () => {
  const h = harness(false); h.device.value = 'one'; h.active.value = true; await flush()
  h.calls[0].resolve([]); await flush()
  h.historyCalls[0].resolve({ spans: [], count: 0, total: 0 }); await flush()
  h.configCalls[0].resolve(false); await flush()
  assert.equal(h.view.history.value.savingEnabled, false)
  assert.equal(h.view.tab.value.state.status, 'empty')
  void h.view.refresh(); await flush(); h.calls.at(-1).resolve([]); await flush()
  h.historyCalls.at(-1).reject({ status: 403 }); await flush()
  assert.equal(h.view.tab.value.state.status, 'forbidden')
  assert.equal(h.view.tab.value.data, undefined)
  h.scope.stop()
})

test('history load-more errors preserve evidence for retry while permission denial clears it', async () => {
  const h = harness(false); h.device.value = 'one'; h.active.value = true; await flush()
  h.calls[0].resolve([]); await flush()
  h.historyCalls[0].resolve({ spans: [span(first)], count: 1, total: 2 }); await flush()
  const failed = h.view.loadMore(); await flush(); h.historyCalls.at(-1).reject({ status: 500 }); await failed
  assert.equal(h.view.tab.value.data.length, 1); assert.equal(h.view.history.value.moreError, true)
  const denied = h.view.loadMore(); await flush(); h.historyCalls.at(-1).reject({ status: 403 }); await denied
  assert.equal(h.view.tab.value.data, undefined); assert.equal(h.view.tab.value.state.status, 'forbidden')
  h.scope.stop()
})
