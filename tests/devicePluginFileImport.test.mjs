import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const filename = new URL('../views/device/Instance/Import/file.vue', import.meta.url)
const { descriptor, errors } = parse(readFileSync(filename, 'utf8'), { filename: fileURLToPath(filename) })
assert.deepEqual(errors, [])
compileScript(descriptor, { id: 'device-plugin-file-import' })
assert.deepEqual(compileTemplate({ filename: fileURLToPath(filename), source: descriptor.template.content, id: 'device-plugin-file-import' }).errors, [])

for (const [accessProvider, prefix] of [
  ['plugin_gateway', '/device/instance/plugin'],
  ['agent-device-gateway', '/device-instance'],
]) {
  test(`${accessProvider} downloads its template from the same controller used for file import`, async () => {
    const requests = [], streams = [], downloads = []
    const modules = createComponentLoader({
      '@jetlinks-web/core': { request: { get: async (...args) => { requests.push(args); return new Uint8Array([1]) } } },
      '@jetlinks-web/utils': { getToken: () => 'test-token' },
      '@jetlinks-web/constants': { TOKEN_KEY_URL: 'token' },
      '@jetlinks-web-core/utils': { getBaseApi: () => '/api' },
    })
    const api = modules(fileURLToPath(new URL('../api/instance.ts', import.meta.url)))
    const loader = createComponentLoader({
      '@jetlinks-web-core/services/file-address': { getFileDownloadUrl: value => value },
      '../../../../api/instance': api,
      'vue-i18n': { useI18n: () => ({ t: key => key }) },
      '@jetlinks-web-core/api/comm': { FileStaticPath() {} },
      '@jetlinks-web-core/utils': { getUploadHeaders: () => ({}) },
      '@jetlinks-web/utils': { onlyMessage() {}, downloadFileByUrl: (...args) => downloads.push(args) },
      'event-source-polyfill': { EventSourcePolyfill: class { constructor(url) { this.url = url; streams.push(this) } close() { this.closed = true } } },
    })
    const { useDeviceFileImport } = loader(fileURLToPath(new URL('../views/device/Instance/Import/useDeviceFileImport.ts', import.meta.url)))
    let view
    const renderer = createComponentRenderer(), app = renderer.renderer.createApp({ setup() {
      vue.provide('flag', vue.ref(false)); view = useDeviceFileImport({ product: 'product-1', accessProvider }); return () => vue.h('div')
    } })
    app.mount(renderer.root)
    try {
      for (const format of ['csv', 'xlsx']) {
        await view.downFile(format)
        assert.deepEqual(requests.at(-1), [`${prefix}/product-1/template.${format}`, {}, { responseType: 'blob' }])
        assert.equal(downloads.at(-1)[2], format)
      }
      assert.equal(view.beforeUpload({ uid: 'current', type: 'text/csv' }), true)
      view.uploadChange({ file: { uid: 'current', status: 'done', response: { result: { accessUrl: 'https://files.example/devices.csv' } } } })
      assert.ok(streams[0].url.startsWith(`/api${prefix}/product-1/import/_withlog?`))
      assert.equal(view.flag.value, true)
    } finally { app.unmount() }
    assert.equal(streams[0].closed, true)
    assert.equal(view.flag.value, false)
  })
}

function fileSession(t) {
  const active = vue.ref(true), flag = vue.ref(false), props = vue.reactive({ product: 'A', accessProvider: 'plugin_gateway' })
  const streams = [], downloads = [], templates = []
  const template = () => {
    const task = Promise.withResolvers()
    templates.push(task)
    return task.promise
  }
  const { load } = runtimeModules({
    vue, '@jetlinks-web-core/api/comm': {}, '@jetlinks-web-core/utils': {},
    '@jetlinks-web-core/services/file-address': { getFileDownloadUrl: value => value },
    '../../../../api/instance': { templateDownload: template, pluginTemplateDownload: template, deviceImport: id => id, pluginDeviceImport: id => id },
    '@jetlinks-web/utils': { onlyMessage() {}, downloadFileByUrl: (...args) => downloads.push(args) },
    'event-source-polyfill': { EventSourcePolyfill: class { constructor(id) { this.id = id; streams.push(this) } close() { this.closed = true } } },
  })
  const { useDeviceFileImport } = load('views/device/Instance/Import/useDeviceFileImport.ts')
  const { renderer, root } = createComponentRenderer()
  let view
  const Host = { setup() { view = useDeviceFileImport(props); return () => vue.h('div') } }
  const app = renderer.createApp(() => vue.h(vue.KeepAlive, null, () => active.value ? vue.h(Host) : null))
  app.provide('flag', flag)
  app.mount(root)
  t.after(() => app.unmount())
  function upload(uid, status) {
    if (status === 'uploading') assert.equal(view.beforeUpload({ uid, type: 'text/csv' }), true)
    view.uploadChange({ file: { uid, status, response: { result: { accessUrl: uid } } } })
  }
  return { active, flag, props, streams, downloads, templates, view, upload }
}

test('late upload completion cannot open a stream during deactivation or after resuming', async t => {
  const { active, streams, upload } = fileSession(t)
  upload('old', 'uploading')
  active.value = false
  await flush()
  upload('old', 'done')
  assert.equal(streams.length, 0)
  active.value = true
  await flush()
  upload('old', 'done')
  assert.equal(streams.length, 0)
  upload('new', 'uploading')
  upload('new', 'done')
  assert.equal(streams.length, 1)
})

test('template download is discarded after deactivation', async t => {
  const { active, downloads, templates, view } = fileSession(t)
  const pending = view.downFile('csv')
  active.value = false
  await flush()
  templates[0].resolve('stale')
  await pending
  assert.deepEqual(downloads, [])
})

test('only the current upload can open a stream and old messages never unlock the new one', t => {
  const { streams, upload, view, flag } = fileSession(t)
  upload('one', 'uploading')
  upload('two', 'uploading')
  upload('one', 'done')
  upload('one', 'error')
  assert.equal(streams.length, 0)
  assert.equal(flag.value, true)
  upload('two', 'done')
  upload('two', 'done')
  assert.equal(streams.length, 1)
  streams[0].onmessage({ data: '{"success":true,"result":{"total":3}}' })
  assert.equal(view.count.value, 3)
  upload('three', 'uploading')
  assert.equal(streams[0].closed, true)
  upload('three', 'done')
  streams[0].onmessage({ data: '{"success":true,"result":{"total":9}}' })
  streams[0].onerror({ status: 403 })
  assert.equal(view.count.value, 0)
  assert.equal(view.error.value, '')
  assert.equal(flag.value, true)
  streams[1].onerror({ status: 403 })
  assert.equal(view.error.value, 'Import.file.677857-16')
  assert.equal(streams[1].closed, true)
  assert.equal(flag.value, false)
  upload('four', 'uploading')
  upload('four', 'done')
  streams[2].onmessage({ data: '{' })
  assert.equal(view.error.value, 'Import.file.677857-17')
  assert.equal(streams[2].closed, true)
  assert.equal(view.disabled.value, false)
})

test('changing product or provider releases the stream, download and queued upload', async t => {
  const { active, streams, upload, props, view, flag, templates, downloads } = fileSession(t)
  upload('one', 'uploading')
  upload('one', 'done')
  streams[0].onmessage({ data: '{"success":false,"detailFile":"error.csv"}' })
  streams[0].onmessage({ data: '{"success":false}' })
  assert.equal(view.errCount.value, 1)
  assert.equal(view.errMessage.value, 'error.csv')
  const old = view.downFile('csv')
  props.accessProvider = 'other'
  assert.equal(streams[0].closed, true)
  assert.equal(view.importLoading.value, false)
  assert.equal(view.errCount.value, 0)
  assert.equal(view.errMessage.value, '')
  templates[0].resolve('old')
  await old
  assert.deepEqual(downloads, [])
  upload('two', 'uploading')
  props.product = 'B'
  upload('two', 'done')
  assert.equal(streams.length, 1)
  assert.equal(flag.value, false)
  upload('three', 'uploading')
  upload('three', 'done')
  assert.equal(streams[1].id, 'B')
  active.value = false
  await flush()
  assert.equal(streams[1].closed, true)
  assert.equal(flag.value, false)
  assert.equal(view.disabled.value, false)
  assert.equal(view.importLoading.value, false)
})

test('a current download always revokes its object URL', async t => {
  const { templates, downloads, view } = fileSession(t)
  const revoke = t.mock.method(URL, 'revokeObjectURL')
  const pending = view.downFile('xlsx')
  templates[0].resolve('current')
  await pending
  assert.equal(downloads.length, 1)
  assert.deepEqual(revoke.mock.calls.map(call => call.arguments), [[downloads[0][0]]])
})
