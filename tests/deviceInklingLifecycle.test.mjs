import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const deferred = () => { let resolve, reject; const promise = new Promise((done, fail) => { resolve = done; reject = fail }); return { promise, resolve, reject } }
const settle = async () => { for (let i = 0; i < 10; i++) await vue.nextTick() }

function environment(t) {
  const calls = [], activate = [], deactivate = []
  const modules = runtimeModules({
    vue: { ...vue, onActivated: fn => activate.push(fn), onDeactivated: fn => deactivate.push(fn) },
    '../../../../api/inklingDevice': {
      loadInklingCommands: async () => [{ id: 'QueryDevicePage', expands: { terms: [{ id: 'name', name: 'Name', valueType: { type: 'string' } }] } }],
    },
    '../../../../services/inklingDevice': {
      loadInklingDevices(accessId, query) { const request = deferred(); calls.push({ accessId, query, ...request }); return request.promise },
    },
  })
  const props = vue.reactive({ accessId: 'a', value: [], multiple: true }), events = [], scope = vue.effectScope()
  t.after(() => scope.stop())
  const view = scope.run(() => modules.load('views/device/components/InklingDevice/useInklingDevice.ts').useInklingDevice(props, (...args) => events.push(args)))
  return { props, calls, events, view, scope, activate: () => activate.forEach(fn => fn()), deactivate: () => deactivate.forEach(fn => fn()) }
}

test('linked-device queries isolate access changes, errors, retry and disposal', async t => {
  const e = environment(t)
  await settle()
  assert.equal(e.calls.length, 1)
  assert.equal(e.view.showPage.value, true)
  assert.equal(e.view.columns.value[0].dataIndex, 'name')
  e.props.accessId = 'b'
  await settle()
  assert.equal(e.calls.length, 2)
  e.calls[0].resolve({ devices: [{ id: 'old' }], total: 1, disabledKeys: ['old'] })
  await settle()
  assert.deepEqual(e.view.deviceList.value, [])
  assert.equal(e.view.deviceSpinning.value, true)
  e.calls[1].reject(new Error('offline'))
  await settle()
  assert.equal(e.view.error.value, 'offline')
  assert.equal(e.view.deviceSpinning.value, false)
  const retry = e.view.retry()
  await settle()
  e.calls[2].resolve({ devices: [{ id: 'current' }], total: 1, disabledKeys: [] })
  await retry
  assert.equal(e.view.error.value, '')
  assert.deepEqual(e.view.deviceList.value.map(item => item.id), ['current'])
  e.view.pageChange(2, 10)
  e.scope.stop()
  e.calls[3].resolve({ devices: [{ id: 'disposed' }], total: 99, disabledKeys: [] })
  await settle()
  assert.equal(e.view.pageData.total, 1)
  assert.deepEqual(e.view.deviceList.value.map(item => item.id), ['current'])
})

test('select-all excludes bound devices and external selection updates prune the cross-page cache', async t => {
  const e = environment(t)
  await settle()
  e.calls[0].resolve({ devices: [{ id: 'a', name: 'A' }, { id: 'bound' }], total: 3, disabledKeys: ['bound'] })
  await settle()
  e.view.checkChange({ target: { checked: true } })
  assert.deepEqual(e.view.checkKeys.value, ['a'])
  assert.equal(e.view.checkAll.value, true)
  assert.deepEqual(e.events.at(-1)[1].map(item => item.id), ['a'])
  e.view.deviceClick({ id: 'bound' })
  assert.deepEqual(e.view.checkKeys.value, ['a'])
  e.view.pageChange(2, 10)
  e.calls[1].resolve({ devices: [{ id: 'b', name: 'B' }], total: 3, disabledKeys: [] })
  await settle()
  e.view.deviceClick(e.view.deviceList.value[0])
  assert.deepEqual(e.events.at(-1)[1].map(item => item.id), ['a', 'b'])
  e.props.value = ['b']
  await settle()
  e.view.checkChange({ target: { checked: false } })
  assert.deepEqual(e.events.at(-1)[1], [])
})

test('KeepAlive does not duplicate the first query and resumes only the current access', async t => {
  const e = environment(t)
  e.activate()
  await settle()
  assert.equal(e.calls.length, 1)
  e.deactivate()
  e.props.accessId = 'b'
  await settle()
  assert.equal(e.calls.length, 1)
  e.calls[0].resolve({ devices: [{ id: 'late-a' }], total: 1, disabledKeys: [] })
  await settle()
  assert.deepEqual(e.view.deviceList.value, [])
  e.activate()
  await settle()
  assert.equal(e.calls.length, 2)
  assert.equal(e.calls[1].accessId, 'b')
})

test('remote-file API keeps GET, authentication, credentials, abort and the unread response stream', async t => {
  const original = globalThis.fetch, calls = []
  const response = new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('streamed')); controller.close() } }))
  globalThis.fetch = async (...args) => { calls.push(args); return response }
  t.after(() => { globalThis.fetch = original })
  const modules = runtimeModules({
    '@jetlinks-web/utils': { getToken: () => 'token' },
    '@jetlinks-web/constants': { TOKEN_KEY: 'X-Access-Token' },
    '@jetlinks-web-core/utils': { getBaseApi: () => '/api/' },
  })
  const transport = modules.load('api/remoteFileDownload.ts').createRemoteFileDownloadTransport('device')
  const controller = new AbortController()
  const result = await transport('/a b.txt', controller.signal)
  assert.equal(calls[0][0], '/api/edge/device/device/_/file/system/download?fileName=%2Fa%20b.txt')
  assert.deepEqual(calls[0][1], { method: 'GET', headers: { 'X-Access-Token': 'token' }, credentials: 'include', signal: controller.signal })
  assert.equal(result, response)
  assert.equal(result.bodyUsed, false)
  assert.equal(await result.text(), 'streamed')
})

test('an uncontrolled access change discards all selected IDs and objects even if row IDs overlap', async t => {
  const e = environment(t)
  e.props.value = undefined
  await settle()
  e.calls[0].resolve({ devices: [{ id: 'shared', name: 'old' }], total: 1, disabledKeys: [] })
  await settle()
  e.view.deviceClick(e.view.deviceList.value[0])
  assert.deepEqual(e.view.checkKeys.value, ['shared'])
  e.props.accessId = 'b'
  await settle()
  assert.deepEqual(e.view.checkKeys.value, [])
  e.calls[1].resolve({ devices: [{ id: 'shared', name: 'new' }, { id: 'B' }], total: 2, disabledKeys: [] })
  await settle()
  e.view.deviceClick(e.view.deviceList.value[1])
  assert.deepEqual(e.events.slice(-2), [['update:value', ['B']], ['change', [{ id: 'B' }]]])
})

test('an atomic page failure clears the preceding bound IDs without committing partially loaded rows', async t => {
  const e = environment(t)
  await settle()
  e.calls[0].resolve({ devices: [{ id: 'old' }], total: 1, disabledKeys: ['old'] })
  await settle()
  e.view.pageChange(2, 10)
  e.calls[1].reject(new Error('binding error'))
  await settle()
  assert.deepEqual(e.view.disabledKeys.value, [])
  assert.deepEqual(e.view.deviceList.value, [])
  assert.equal(e.view.pageData.total, 0)
  assert.equal(e.view.error.value, 'binding error')
})
