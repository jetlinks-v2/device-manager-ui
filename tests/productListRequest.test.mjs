import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { buildSync } from 'esbuild'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const service = ts.transpileModule(readFileSync(new URL('../views/device/Product/services/productListRequest.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const controllerCode = buildSync({
  entryPoints: [require.resolve('@jetlinks-web/components/es/ProTable/hooks/useProTableRequest.js')],
  bundle: true, write: false, platform: 'node', format: 'cjs', external: ['vue'],
}).outputFiles[0].text
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const settle = async () => { for (let i = 0; i < 6; i++) { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)) } }
const pageResponse = (data, pageIndex = 0) => ({ success: true, result: { data, pageIndex, pageSize: 12, total: 20 } })

function setup(queryDetailList) {
  const calls = []
  const module = { exports: {} }
  const wrapped = {
    queryDetailList: async (params, config) => {
      calls.push({ params, config })
      return queryDetailList(params, config)
    },
    queryNoPagingPost: async (params, config) => {
      calls.push({ params, config, supplemental: true })
      return { success: true, result: [] }
    },
  }
  new Function('require', 'exports', service)(id => id === '../../../../api/product' ? wrapped : require(id), module.exports)
  return { request: module.exports.queryProductList, calls }
}

test('loads brand, model and device count from a single paginated detail request', async () => {
  const original = pageResponse([
    { id: 'b', manufacturer: '厂商 B', model: 'B-1', i18nManufacturer: 'Brand B', i18nModel: 'Model B', deviceCount: 7, state: 1 },
    { id: 'a', manufacturer: null, model: '', deviceCount: 2, state: 0 },
  ], 3)
  const params = { pageIndex: 3, pageSize: 12, terms: [{ column: 'name', termType: 'like', value: '%传感器%' }] }
  const { signal } = new AbortController()
  const h = setup(async () => original)
  const result = await h.request(params, { signal })
  assert.deepEqual(h.calls, [{ params, config: { signal } }])
  assert.equal(result, original)
})

test('returns empty or unsuccessful detail responses unchanged', async () => {
  for (const original of [pageResponse([]), { success: false }]) {
    const h = setup(async () => original)
    assert.equal(await h.request({}), original)
    assert.deepEqual(h.calls, [{ params: {}, config: undefined }])
  }
})

test('detail query exceptions still reach ProTable error handling', async () => {
  const h = setup(async () => { throw Error('detail query failed') })
  await assert.rejects(h.request({}), /detail query failed/)
  assert.equal(h.calls.length, 1)
})

function table(t, request) {
  let dispose
  const module = { exports: {} }
  new Function('require', 'module', 'exports', controllerCode)(id => id === 'vue'
    ? { ...vue, onBeforeUnmount: callback => { dispose = callback } } : require(id), module, module.exports)
  const page = vue.reactive({ pageIndex: 0, pageSize: 12, total: 0, loading: false })
  const rows = vue.ref([]), loading = vue.ref(false), errors = []
  const controller = module.exports.useProTableRequest({ request, defaultParams: {}, type: 'PAGE' }, page, loading, rows, () => {}, error => errors.push(error))
  t.after(() => dispose())
  return { page, rows, loading, errors, load: pageIndex => controller.handleSearch({ pageIndex, pageSize: 12 }) }
}

test('a superseded detail response cannot replace rows or clear loading for a newer page', async t => {
  const old = deferred(), current = deferred()
  const h = setup(async params => params.pageIndex === 0 ? old.promise : current.promise)
  const ui = table(t, h.request), previous = ui.load(0)
  await settle()
  const latest = ui.load(1)
  await settle()
  assert.equal(h.calls.length, 2)
  assert.equal(h.calls[0].config.signal.aborted, true)
  old.resolve(pageResponse([{ id: 'old' }]))
  await previous
  assert.deepEqual(ui.rows.value, [])
  assert.equal(ui.loading.value, true)
  current.resolve(pageResponse([{ id: 'new', model: 'new-model', deviceCount: 1 }], 1))
  await latest
  assert.equal(ui.rows.value[0].id, 'new')
  assert.equal(ui.rows.value[0].model, 'new-model')
  assert.equal(ui.page.pageIndex, 1)
  assert.equal(ui.loading.value, false)
  assert.deepEqual(ui.errors, [])
})
