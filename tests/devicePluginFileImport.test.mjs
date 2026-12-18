import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import * as vue from 'vue'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { createComponentLoader, createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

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
      view.uploadChange({ file: { status: 'done', response: { result: { accessUrl: 'https://files.example/devices.csv' } } } })
      assert.ok(streams[0].url.startsWith(`/api${prefix}/product-1/import/_withlog?`))
      assert.equal(view.flag.value, true)
    } finally { app.unmount() }
    assert.equal(streams[0].closed, true)
    assert.equal(view.flag.value, false)
  })
}
