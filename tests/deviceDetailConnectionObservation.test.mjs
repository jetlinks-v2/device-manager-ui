import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { createComponentRenderer, flush, textContent } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

function connection(hook) {
  const source = readFileSync(new URL('../deviceDetailConnection.ts', import.meta.url), 'utf8')
  const module = { exports: {} }
  new Function('require', 'module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(id => {
    if (id === 'vue') return vue
    if (id === './components/device-detail/useDeviceConnectionObservation') return { useDeviceConnectionObservation: hook }
    throw Error(id)
  }, module, module.exports)
  return module.exports
}

test('detail provider shares only the matching device/project and preview-style empty target falls back', t => {
  const calls = [], { provideDeviceConnectionObservation, useDeviceConnectionObservationSource } = connection(subject => {
    const observation = vue.reactive({ state: { status: 'loading' }, subject }); calls.push(observation); return observation
  })
  const seen = []
  const Child = vue.defineComponent({ setup() {
    seen.push(useDeviceConnectionObservationSource({ deviceId: 'A', projectId: 'P', scope: 'S', status: 'unknown' }))
    seen.push(useDeviceConnectionObservationSource({ deviceId: 'A', projectId: 'P', scope: 'other', status: 'unknown' }))
    seen.push(useDeviceConnectionObservationSource({ deviceId: 'B', projectId: 'P', status: 'unknown' }))
    seen.push(useDeviceConnectionObservationSource({ deviceId: '', projectId: 'P', status: 'unknown' }))
    return () => null
  } })
  const Parent = vue.defineComponent({ setup: () => { provideDeviceConnectionObservation({ deviceId: 'A', projectId: 'P', scope: 'S', status: 'online' }); return () => vue.h(Child) } })
  const view = createComponentRenderer(), app = view.renderer.createApp(Parent); app.mount(view.root); t.after(() => app.unmount())
  assert.equal(calls.length, 4)
  assert.equal(seen[0].observation, calls[0]); assert.equal(seen[0].status(), 'online')
  assert.notEqual(seen[1].observation, calls[0]); assert.notEqual(seen[2].observation, calls[0]); assert.notEqual(seen[3].observation, calls[0])
})

test('overview observation reads a replacement state object', async t => {
  let source = readFileSync(new URL('../components/DeviceOverview/DeviceOverviewObservation.vue', import.meta.url), 'utf8')
  const { parse, compileScript } = await import('vue/compiler-sfc')
  source = compileScript(parse(source, { filename: 'DeviceOverviewObservation.vue' }).descriptor, { id: 'observation', inlineTemplate: true }).content
  const observation = vue.reactive({ state: { status: 'loading' }, access: { allowed: true }, paused: false })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(id => {
    if (id === 'vue') return vue
    if (id === 'vue-i18n') return { useI18n: () => ({ t: key => key, locale: vue.ref('en') }) }
    if (id === '@jetlinks-web-core/components/RuntimeDiagnostics') return { formatDeviceSessionTimestamp: value => `at-${value}` }
    if (id === '../../deviceDetailConnection') return { useDeviceConnectionObservationSource: () => ({ observation, status: () => 'online' }) }
    if (id.endsWith('useDeviceConnectionMetrics')) return { useDeviceConnectionMetrics: () => ({ metrics: vue.computed(() => []), idle: vue.computed(() => observation.idle) }) }
    if (id.endsWith('useDeviceConnectionContext')) return { useDeviceConnectionContext: () => ({ lastCommAt: vue.computed(() => observation.lastCommAt), unavailable: vue.computed(() => !observation.access.allowed), hint: 'forbidden' }) }
    if (id === './DeviceOverviewTimestamp.vue') return { __esModule: true, default: { props: ['value'], render() { return vue.h('time', { 'data-sample-time': this.value }, String(this.value)) } } }
    throw Error(id)
  }, module, module.exports)
  const Component = module.exports.default, view = createComponentRenderer(), app = view.renderer.createApp({ render: () => vue.h(Component, { deviceId: 'A', preview: false }) })
  app.mount(view.root); t.after(() => app.unmount())
  assert.match(textContent(view.root), /connection.waiting/)
  observation.state = { status: 'ready', sampledAt: 10 }; await flush()
  assert.match(textContent(view.root), /10/)
  observation.lastCommAt = 7
  observation.idle = true
  await flush()
  assert.match(textContent(view.root), /lastCommunication.*7.*noTransfer/)
  assert.doesNotMatch(textContent(view.root), /10/)
  observation.access.allowed = false
  observation.lastCommAt = undefined
  await flush()
  assert.match(textContent(view.root), /forbidden/)
  assert.doesNotMatch(textContent(view.root), /noTransfer|lastCommunication/)
  observation.access.allowed = true
  observation.idle = false
  observation.state = { status: 'empty' }; await flush()
  assert.match(textContent(view.root), /connection.waiting/)
})
