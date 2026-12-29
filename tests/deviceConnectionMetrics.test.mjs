import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { createComponentLoader } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const load = createComponentLoader({ 'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('en-US') }) } })
const observation = load(fileURLToPath(new URL('../../../jetlinks-web-core/src/components/RuntimeDiagnostics/device-sessions/observation.ts', import.meta.url)))
const { useDeviceConnectionMetrics } = createComponentLoader({
  'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('en-US') }) },
  '@jetlinks-web-core/components/RuntimeDiagnostics': observation,
})(fileURLToPath(new URL('../components/device-detail/useDeviceConnectionMetrics.ts', import.meta.url)))
const sample = (at, receive = '0', send = '0') => ({ sampledAt: at, connections: [{ key: 'socket', physicalKey: 'socket', sampledAt: at, receive, send, messages: '0' }] })

test('rates wait for a pair, preserve real zero and never turn unknown traffic into zero', () => {
  const source = vue.reactive({ history: [], state: { status: 'loading' }, paused: false, requesting: true })
  const { metrics, traffic } = useDeviceConnectionMetrics(source)
  assert.equal(traffic.value.loading, true)
  source.history = [sample(1000)]; source.state = { status: 'ready', sampledAt: 1000 }
  assert.equal(traffic.value.loading, true)
  source.history.push(sample(3000))
  assert.equal(traffic.value.loading, false)
  assert.equal(traffic.value.value, '0 B/s')
  assert.equal(metrics.value[0].value, '0 B/s')
  source.history[1].connections[0].send = undefined
  assert.equal(traffic.value.loading, false)
  assert.equal(traffic.value.value, 'IotDeviceDetail.connection.notProvided')
})

test('only complete quiet readings collapse, preserving pending work, missing samples and pauses', () => {
  const source = vue.reactive({ history: [sample(1000)], state: { status: 'ready', sampledAt: 1000 }, paused: false })
  const { idle } = useDeviceConnectionMetrics(source)
  assert.equal(idle.value, false)
  const next = { ...sample(3000), pending: 0 }
  source.history.push(next)
  assert.equal(idle.value, true)
  for (const field of ['receive', 'send', 'messages']) {
    const counters = source.history[1].connections[0]
    counters[field] = '1'
    assert.equal(idle.value, false)
    counters[field] = undefined
    assert.equal(idle.value, false)
    counters[field] = '0'
  }
  source.history[1].pending = 3
  assert.equal(idle.value, false)
  source.history[1].pending = 0
  source.paused = true
  assert.equal(idle.value, false)
  source.paused = false
  source.state.status = 'error'
  assert.equal(idle.value, false)
})

test('paused and failed observation stops skeletons without inventing a rate', () => {
  const source = vue.reactive({ history: [sample(1000)], state: { status: 'ready', sampledAt: 1000 }, paused: false, requesting: false })
  const { traffic } = useDeviceConnectionMetrics(source)
  source.paused = true
  assert.equal(traffic.value.loading, false)
  assert.equal(traffic.value.value, 'IotDeviceDetail.connection.notProvided')
  source.paused = false; source.state.status = 'error'
  assert.equal(traffic.value.loading, false)
})

test('counters without captured identity and timestamps are unavailable rather than waiting forever', () => {
  const source = vue.reactive({ history: [{ sampledAt: 1000, connections: [{ key: 'legacy', receive: '1', send: '2', messages: '3' }] }], state: { status: 'ready', sampledAt: 1000 }, paused: false, requesting: false })
  const { metrics, traffic } = useDeviceConnectionMetrics(source)
  assert.equal(traffic.value.loading, false)
  assert.equal(traffic.value.value, 'IotDeviceDetail.connection.notProvided')
  assert.ok(metrics.value.every(metric => !metric.loading))
})

test('emphasis follows nonzero measured rates and leaves zero or unknown readings neutral', () => {
  const source = vue.reactive({ history: [sample(1000)], state: { status: 'ready', sampledAt: 1000 }, paused: false, requesting: false })
  const { metrics, traffic } = useDeviceConnectionMetrics(source)
  assert.ok(metrics.value.every(metric => !metric.nonzero))
  assert.equal(traffic.value.nonzero, false)
  source.history.push(sample(3000, '1'))
  assert.equal(metrics.value[0].nonzero, true)
  assert.equal(metrics.value[1].nonzero, false)
  assert.equal(traffic.value.nonzero, true)
  source.history[1].connections[0].send = undefined
  assert.equal(traffic.value.nonzero, false)
})
