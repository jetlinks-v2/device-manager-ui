import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { transformSync } from 'esbuild'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const flush = () => new Promise(resolve => setImmediate(resolve))

function harness() {
  const cache = new Map()
  let receive, counter = 0
  function load(file) {
    if (cache.has(file)) return cache.get(file)
    const module = { exports: {} }
    const { code } = transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' })
    const localRequire = id => {
      if (id === 'vue') return { ref: value => ({ value }), onScopeDispose: () => {} }
      if (id === 'rxjs/operators') return { map: mapper => mapper }
      if (id === '@jetlinks-web/utils') return { randomString: () => `observation-${++counter}` }
      if (id === '@jetlinks-web/core') return { wsClient: { getWebSocket: () => ({ pipe: mapper => ({
        subscribe: callback => { receive = frame => callback(mapper(frame)); return { unsubscribe() {} } },
      }) }) } }
      return id.startsWith('.') ? load(resolve(dirname(file), `${id}.ts`)) : require(id)
    }
    new Function('require', 'module', 'exports', 'requestAnimationFrame', 'cancelAnimationFrame', code)(
      localRequire, module, module.exports, callback => { setImmediate(callback); return 1 }, () => {},
    )
    cache.set(file, module.exports)
    return module.exports
  }
  return { load, receive: frame => receive(frame) }
}

const { readTraceObservation, traceObservationStepLabel, traceObservationItems } = harness().load(resolve(root, 'utils/deviceTraceObservation.ts'))
const messages = JSON.parse(readFileSync(resolve(root, 'locales/lang/zh.json'), 'utf8'))
const t = key => messages[key] || key
const label = op => ({ upstream: '上行', downstream: '下行' }[op] || op)

test('keeps ZLM business code independent of HTTP status and preserves only safe fields', () => {
  const attrs = readTraceObservation({ attrs: { protocol: 'ZLM', operation: 'zlm.openRtpServer',
    'http.status': 200, 'media.code': -1, 'media.serverId': 'zlm-1', 'media.protocol': 'GB28181',
    'error.type': 'ZLMApiException', secret: 'private', url: 'private-url' } })
  assert.equal(traceObservationStepLabel({ operation: 'upstream', observation: attrs }, label, t),
    '上行 · zlm.openRtpServer · HTTP 200 · ZLM -1')
  assert.equal(traceObservationItems(attrs, t).find(item => item.key === 'media.serverId').value, 'zlm-1')
  assert.equal(traceObservationItems(attrs, t).find(item => item.key === 'error.type').value, 'ZLMApiException')
  assert.ok(!JSON.stringify(attrs).includes('private'))
  assert.match(traceObservationStepLabel({ observation: { protocol: 'ZLM', 'media.code': 0 } }, label, t), /ZLM 0/)
})

test('keeps only bounded diagnostic attributes and preserves false and zero', () => {
  const attrs = { protocol: 'ONVIF', operation: 'HTTP', 'http.status': 401, 'http.retry': false,
    'sip.cseq': 0, password: 'private-password', url: 'http://private/token', message: 'private-soap',
    'snapshot.requestId': 'request-1', channelId: { token: 'private' } }
  const value = readTraceObservation({ attrs })
  assert.deepEqual(value, { protocol: 'ONVIF', operation: 'HTTP', 'http.status': 401,
    'http.retry': false, 'sip.cseq': 0, 'snapshot.requestId': 'request-1' })
  assert.deepEqual(readTraceObservation(JSON.stringify({ attributes: attrs })), value)
  assert.equal(readTraceObservation({ operation: 'HTTP', password: 'private' }), undefined)
  assert.equal(readTraceObservation('plain SIP text'), undefined)
  assert.equal(readTraceObservation({ attrs: { operation: 'x'.repeat(1000) } }).operation.length, 256)
})

test('shows the action and response without changing the direction or treating a challenge as failure', () => {
  const event = { operation: 'upstream', type: 'data', error: false,
    observation: { operation: 'REGISTER', 'sip.status': 401 } }
  assert.equal(traceObservationStepLabel(event, label, t), '上行 · REGISTER · SIP 401')
  assert.equal(event.error, false)
  assert.equal(traceObservationStepLabel({ operation: 'downstream', observation: { operation: 'snapshot.upload' } }, label, t), '下行 · 接收截图上传')
  assert.equal(traceObservationStepLabel({ operation: 'upstream' }, label, t), '上行')
  assert.equal(traceObservationStepLabel({ ...event, type: 'log' }, label, t), '上行')
})

test('renders snapshot correlation, boundary, retry and SIP identifiers as separate fields', () => {
  const items = traceObservationItems({ operation: 'snapshot.read', boundary: 'snapshot-service',
    'snapshot.requestId': 'request-1', channelId: 'channel-1', 'http.retry': false,
    'sip.callId': 'call-1', 'sip.cseq': 0, 'sip.method': 'INVITE', 'onvif.requestId': 'soap-1', 'onvif.action': 'GetStreamUri' }, t)
  assert.equal(items.find(item => item.key === 'boundary').value, '截图服务')
  assert.equal(items.find(item => item.key === 'http.retry').value, '否')
  assert.equal(items.find(item => item.key === 'snapshot.requestId').value, 'request-1')
  assert.equal(items.find(item => item.key === 'sip.cseq').value, '0')
  assert.equal(items.find(item => item.key === 'sip.method').value, 'INVITE')
  assert.equal(items.find(item => item.key === 'onvif.requestId').value, 'soap-1')
  assert.equal(items.find(item => item.key === 'onvif.action').value, 'GetStreamUri')
})

for (const [file, hook] of [
  ['views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog.ts', 'useDeviceTraceLog'],
  ['views/device/list/components/device-detail/useIotDeviceTraceLog.ts', 'useIotDeviceTraceLog'],
]) {
  test(`${hook} retains observation fields for realtime and history while keeping the original payload`, async () => {
    const h = harness(), trace = h.load(resolve(root, file))[hook]({ value: 'device-1' })
    trace.subscribe()
    const event = { type: 'data', operation: 'upstream', traceId: 'trace-1', spanId: 'span-1', startTime: 1,
      detail: { attrs: { operation: 'INVITE', 'sip.status': 100, 'sip.cseq': 1, message: 'SIP/2.0 100 Trying', secret: 'private' } } }
    h.receive({ payload: event })
    await flush()
    const received = trace.traceGroups.value[0].events[0]
    assert.equal(received.detail, 'SIP/2.0 100 Trying')
    assert.deepEqual(received.observation, { operation: 'INVITE', 'sip.status': 100, 'sip.cseq': 1 })
    trace.appendTracePayload({ ...event, spanId: 'span-2', detail: { attrs: { operation: 'INVITE', 'sip.status': 200 } } })
    await flush()
    assert.equal(trace.traceGroups.value[0].events[1].observation['sip.status'], 200)
    trace.unsubscribe()
  })
}

test('all three locales cover every observation field and action', () => {
  for (const locale of ['zh', 'en', 'ja']) {
    const dict = JSON.parse(readFileSync(resolve(root, `locales/lang/${locale}.json`), 'utf8'))
    for (const key of Object.keys(messages).filter(key => key.startsWith('DeviceTraceObservation.'))) {
      assert.ok(dict[key]?.trim(), `${locale}: ${key}`)
    }
  }
})
