import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { transformSync } from 'esbuild'
import { parse, compileScript } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'
import * as vue from 'vue'

const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, '..')
function loader(extra = {}) {
  const cache = new Map()
  return function load(filename) {
    if (cache.has(filename)) return cache.get(filename)
    const source = readFileSync(filename, 'utf8')
    const content = filename.endsWith('.vue') ? compileScript(parse(source, { filename }).descriptor, { id: 'communication', inlineTemplate: true }).content : source
    const module = { exports: {} }, { code } = transformSync(content, { loader: 'ts', format: 'cjs' })
    new Function('require', 'module', 'exports', code)(id => {
      if (id in extra) return extra[id]
      if (id === 'vue') return vue
      if (id === '@jetlinks-web/core') return { wsClient: { getWebSocket: () => { throw new Error('Read-only view must not subscribe') } } }
      if (id === '@jetlinks-web/utils') return { randomString: () => 'generated' }
      return id.startsWith('.') ? load(resolve(dirname(filename), `${id}.ts`)) : require(id)
    }, module, module.exports)
    cache.set(filename, module.exports); return module.exports
  }
}
const traceId = '11111111111111111111111111111111'
const entry = extra => ({ type: 'data', traceId, spanId: 'device-entry', operation: 'downstream', startTime: 1797400000000,
  endTime: 1797400000015, startTimeNano: '1797400000000000001', detail: { attrs: { message: 'INVITE sip:camera SIP/2.0', response: 'SIP/2.0 200 OK', 'sip.status': 200 } }, ...extra })
const load = loader(), { communicationGroups } = load(resolve(root, 'components/DeviceCommunicationEvidence/communicationData.ts'))
const flush = async () => { await vue.nextTick(); await new Promise(done => setImmediate(done)); await vue.nextTick() }

function harness(visible = true) {
  const calls = [], configCalls = [], identity = vue.ref({ accountId: 'admin', projectId: 'one' }), auth = vue.reactive({ permissions: {} })
  const device = vue.ref('camera'), trace = vue.ref(traceId), proxy = vue.ref(), active = vue.ref(visible), scope = vue.effectScope()
  const local = loader({
    '@jetlinks-web-core/store/auth': { useAuthStore: () => auth },
    '../../views/link/diagnostics/useDiagnosticScope': { useDiagnosticScope: () => identity },
    '../../api/deviceCommunication': {
      queryDeviceCommunication: (device, trace, page, signal, proxy) => new Promise((resolve, reject) => calls.push({ device, trace, page, signal, proxy, resolve, reject })),
      communicationSavingEnabled: (device, signal, proxy) => new Promise(resolve => configCalls.push({ device, signal, proxy, resolve })),
    },
  })
  const view = scope.run(() => local(resolve(root, 'components/DeviceCommunicationEvidence/useDeviceCommunication.ts')).useDeviceCommunication(device, trace, proxy, active))
  return { view, calls, configCalls, identity, auth, device, trace, proxy, active, scope }
}

test('device communication preserves request/response, status, errors and time without accepting system Spans', () => {
  const groups = communicationGroups([entry({ error: true, message: 'device offline' }), entry({ traceId: 'other' }),
    { name: '/_sql/select', traceId, spanId: 'sql' }], 'camera', traceId)
  assert.equal(groups[0].events.length, 1)
  const value = groups[0].events[0]
  assert.ok(value.detail.includes('INVITE')); assert.ok(value.detail.includes('SIP/2.0 200 OK'))
  assert.equal(value.observation['sip.status'], 200); assert.equal(value.message, 'device offline'); assert.equal(value.error, true)
  assert.equal(value.startTimeNano, '1797400000000000001')
  assert.equal(communicationGroups([entry({ startTimeNano: 1797400000000000000 })], 'camera', traceId)[0].events[0].startTimeNano, undefined)
})

test('history uses exact device/request/proxy and cancels hidden, replaced and disposed reads', async () => {
  const h = harness(false)
  assert.equal(h.calls.length, 0)
  h.proxy.value = 'edge'; h.active.value = true; await flush()
  assert.deepEqual([h.calls[0].device, h.calls[0].trace, h.calls[0].page, h.calls[0].proxy], ['camera', traceId, 0, 'edge'])
  h.active.value = false; await flush(); assert.equal(h.calls[0].signal.aborted, true)
  h.calls[0].resolve({ entries: [entry()], count: 1, total: 1 }); await flush(); assert.equal(h.view.entries.value.length, 0)
  h.active.value = true; await flush()
  const pending = h.calls.at(-1)
  h.device.value = 'other'; await flush(); assert.equal(pending.signal.aborted, true)
  h.scope.stop(); assert.equal(h.calls.at(-1).signal.aborted, true)
})

test('public message viewer reuses payload and observation readers without a history subscription', async () => {
  let content, observation
  const local = loader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    './DeviceTraceObservation.vue': { props: ['observation'], setup: props => { observation = props.observation; return () => vue.h('div') } },
    '../views/device/Instance/Detail/DeviceAccess/TracePayloadViewer.vue': { props: ['content'], setup: props => {
      content = props.content; return () => vue.h('pre', props.content)
    } },
  })
  const component = local(resolve(root, 'components/DeviceCommunicationMessage.vue')).default
  const app = vue.createSSRApp({ render: () => vue.h(component, { entry: entry({ detail: { attrs: { protocol: 'GB28181', operation: 'ACK', 'sip.method': 'ACK', message: 'ACK sip:camera SIP/2.0' } } }), label: 'Platform → Device · ACK' }) })
  for (const name of ['ACollapse', 'ACollapsePanel', 'AAlert']) app.component(name, { setup: (_, { slots }) => () => vue.h('div', [slots.header?.(), slots.default?.()]) })
  const html = await renderToString(app)
  assert.ok(html.includes('Platform → Device · ACK')); assert.ok(content.includes('ACK sip:camera SIP/2.0'))
  assert.equal(observation['sip.method'], 'ACK')
})

test('identity and permission changes reject late pages and empty history explains saving without enabling it', async () => {
  const h = harness()
  h.identity.value = { accountId: 'admin', projectId: 'two' }; await flush(); assert.equal(h.calls[0].signal.aborted, true)
  h.auth.permissions = { changed: ['query'] }; await flush(); assert.equal(h.calls[1].signal.aborted, true)
  h.calls.at(-1).resolve({ entries: [], count: 0, total: 0 }); await flush()
  h.configCalls[0].resolve(false); await flush(); assert.equal(h.view.status.value, 'empty'); assert.equal(h.view.history.value.savingEnabled, false)
  h.scope.stop()
})

test('paging preserves communication on transient failures and clears it on permission rejection', async () => {
  const h = harness()
  h.calls[0].resolve({ entries: [entry()], count: 1, total: 3 }); await flush()
  const more = h.view.loadMore(); await flush(); h.calls[1].reject({ status: 500 }); await more
  assert.equal(h.view.entries.value.length, 1); assert.equal(h.view.history.value.moreError, true)
  const retry = h.view.loadMore(); await flush(); h.calls[2].reject({ status: 403 }); await retry
  assert.equal(h.view.status.value, 'forbidden'); assert.equal(h.view.entries.value.length, 0)
  h.scope.stop()
})

test('provided snapshots including empty arrays never activate history and the list stays read-only', async () => {
  for (const entries of [[], [entry()]]) {
    let active, listProps
    const local = loader({
      'vue-i18n': { useI18n: () => ({ t: key => key }) },
      './useDeviceCommunication': { useDeviceCommunication: (_device, _trace, _proxy, visible) => {
        active = visible.value; return { entries: vue.ref([]), status: vue.ref('empty'), history: vue.ref(), refresh() {}, loadMore() {} }
      } },
      '../../views/device/Instance/Detail/DeviceAccess/TraceChainList.vue': { props: { traceGroups: Array, readOnly: Boolean }, setup: props => {
        listProps = props; return () => vue.h('div', 'communication messages')
      } },
    })
    const component = local(resolve(root, 'components/DeviceCommunicationEvidence/index.vue')).default
    const app = vue.createSSRApp({ render: () => vue.h(component, { deviceId: 'camera', traceId, entries, active: true }) })
    app.component('AEmpty', { props: ['description'], setup: props => () => vue.h('p', props.description) })
    for (const name of ['ASkeleton', 'AAlert', 'AButton']) app.component(name, { setup: (_, { slots }) => () => vue.h('div', slots.default?.()) })
    const html = await renderToString(app); assert.equal(active, false)
    if (entries.length) assert.equal(listProps.readOnly, true)
    else assert.ok(html.includes('DeviceCommunicationEvidence.notSaved'))
  }
})

test('history transport queries only the scoped communication endpoint and rejects wrong request data', async () => {
  const calls = [], replies = [{ status: 200, result: { data: [entry()], total: 1 } }, { status: 200, result: { data: [entry({ traceId: 'other' })], total: 1 } }]
  const local = loader({ './instance': { queryDebugLogList: (...args) => { calls.push(args); return Promise.resolve(replies.shift()) } } })
  const api = local(resolve(root, 'api/deviceCommunication.ts')), signal = new AbortController().signal
  assert.equal((await api.queryDeviceCommunication('camera', traceId, 0, signal, 'edge')).entries[0].spanId, 'device-entry')
  assert.deepEqual(calls[0][1].terms, [{ column: 'traceId', termType: 'eq', value: traceId }, { column: 'type', termType: 'eq', value: 'data' }])
  assert.equal(calls[0][2].proxyNodeId, 'edge'); assert.equal(calls[0][2].signal, signal)
  await assert.rejects(api.queryDeviceCommunication('camera', traceId, 0, signal))
})
