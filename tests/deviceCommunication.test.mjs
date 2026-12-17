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
const load = loader(), { communicationGroups } = load(resolve(root, 'components/DeviceCommunicationEvidence/communicationSpans.ts'))
const { isDeviceCommunicationSpan } = load(resolve(root, 'api/link/deviceCommunication.ts'))
const traceId = '11111111111111111111111111111111'
const span = extra => ({ traceId, spanId: 'device-span', name: '/device/camera/downstream',
  startWithNanos: '1797400000000000001', endWithNanos: '1797400000015000001', attributes: {}, ...extra })

test('communication scope matches exact DeviceTraceHelper prefixes and refuses contradictory identities', () => {
  assert.ok(isDeviceCommunicationSpan(span(), 'camera'))
  assert.ok(isDeviceCommunicationSpan(span({ name: '/protocol/gb28181/camera/sip/send' }), 'camera'))
  for (const name of ['/device/camera-2/downstream', '/device/other/upstream', '/protocol/gb28181/other/send', '/java/service', '/_sql/select', '/http/GET/camera'])
    assert.equal(isDeviceCommunicationSpan(span({ name, attributes: { deviceId: 'camera' } }), 'camera'), false)
  assert.equal(isDeviceCommunicationSpan(span({ attributes: { deviceId: 'other' } }), 'camera'), false)
})

test('communication reuses device event formatting and preserves SIP request/response, errors and exact times', () => {
  const packet = 'INVITE sip:camera SIP/2.0\r\nCall-ID: request-one\r\n\r\nv=0'
  const groups = communicationGroups([span({ attributes: { message: packet, response: 'SIP/2.0 200 OK', protocol: 'GB28181', 'sip.status': 200 },
    events: [{ name: 'exception', attributes: { 'exception.message': 'response timeout' } }] }),
    span({ spanId: 'sql', name: '/_sql/select' }), span({ spanId: 'other-trace', traceId: 'other' })], 'camera', traceId)
  assert.equal(groups.length, 1); assert.equal(groups[0].events.length, 1)
  const event = groups[0].events[0]
  assert.equal(event.operation, 'downstream'); assert.equal(event.downstream, true)
  assert.ok(event.detail.includes(packet)); assert.ok(event.detail.includes('SIP/2.0 200 OK'))
  assert.equal(event.observation['sip.status'], 200); assert.equal(event.message, 'response timeout'); assert.equal(event.error, true)
  assert.equal(event.startTimeNano, '1797400000000000001')
})

test('saved normalized spans are scoped, empty evidence is honest, historical operations require a history source', () => {
  assert.deepEqual(communicationGroups([span({ name: '/_sql/select' })], 'camera', traceId), [])
  assert.deepEqual(communicationGroups([span({ name: 'downstream' })], 'camera', traceId), [])
  assert.equal(communicationGroups([span({ name: 'downstream' })], 'camera', traceId, true).length, 1)
  const archived = { id: 'saved', traceId, name: '/device/camera/request', startNanos: '1000001', endNanos: '2000001', attributes: { message: 'request' } }
  assert.equal(communicationGroups([archived], 'camera', traceId)[0].events[0].spanId, 'saved')
  const unsafe = communicationGroups([span({ startWithNanos: 1797400000000000000 })], 'camera', traceId)[0].events[0]
  assert.equal(unsafe.startTimeNano, undefined); assert.equal(unsafe.startTime, 1797400000000)
})

test('provided snapshots never activate live reads and the reused communication list is read-only', async () => {
  for (const spans of [[], [span()]]) {
    let liveActive, listProps
    const local = loader({
      'vue-i18n': { useI18n: () => ({ t: key => key }) },
      '../TraceEvidence/useTraceEvidence': { useTraceEvidence: (_id, active) => {
        liveActive = active.value; return { tab: vue.ref(), history: vue.ref(), refresh() {}, loadMore() {} }
      } },
      '../../views/device/Instance/Detail/DeviceAccess/TraceChainList.vue': { props: { traceGroups: Array, readOnly: Boolean }, setup: props => {
        listProps = props; return () => vue.h('div', 'communication messages')
      } },
    })
    const component = local(resolve(root, 'components/DeviceCommunicationEvidence/index.vue')).default
    const app = vue.createSSRApp({ render: () => vue.h(component, { deviceId: 'camera', traceId, spans, active: true }) })
    app.component('AEmpty', { props: ['description'], setup: props => () => vue.h('p', props.description) })
    for (const name of ['ASkeleton', 'AAlert', 'AButton']) app.component(name, { setup: (_, { slots }) => () => vue.h('div', slots.default?.()) })
    const html = await renderToString(app)
    assert.equal(liveActive, false)
    if (spans.length) { assert.equal(listProps.readOnly, true); assert.equal(listProps.traceGroups.length, 1) }
    else assert.ok(html.includes('DeviceCommunicationEvidence.notSaved'))
  }
})
