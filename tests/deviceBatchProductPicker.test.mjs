import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

function mountedPicker(t, enabledOnly = true) {
  const pages = [], trees = [], selected = []
  const shown = vue.ref(true), step = vue.ref(0), key = vue.ref('kept')
  const { load } = runtimeModules({
    vue, '@device-manager-ui/api/device': {
      queryDeviceProductCategoryTree_api() {
        const task = Promise.withResolvers()
        trees.push(task)
        return task.promise
      },
      queryDeviceProductPage_api(query) {
        const task = Promise.withResolvers()
        pages.push({ ...task, query })
        return task.promise
      },
    },
  })
  const { useIotDeviceProductPicker } = load('views/device/list/hooks/useIotDeviceProductPicker.ts')
  let state
  const Host = { setup() {
    state = useIotDeviceProductPicker({
      enabledOnly, active: () => step.value === 0, selectedKey: () => key.value,
      onSelect: product => { selected.push(product); key.value = product.id },
    })
    return () => vue.h('div')
  } }
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp(() => vue.h(vue.KeepAlive, null, () => shown.value ? vue.h(Host) : null))
  app.mount(root)
  const unmount = () => app.unmount()
  t.after(() => { if (root.children.length) unmount() })
  return { state, unmount, shown, step, key, selected, pages, trees }
}

test('KeepAlive discards both first-load responses and resumes once', async t => {
  const { state, shown, pages, trees } = mountedPicker(t)
  assert.deepEqual([trees.length, pages.length], [1, 1])
  shown.value = false
  await flush()
  pages[0].resolve({ data: [{ id: 'old' }], total: 10, pageIndex: 0 })
  trees[0].resolve({ categories: [{ id: 'old' }], total: 10, unclassified: 4 })
  await flush()
  assert.deepEqual([state.pickerProps.value.products, state.pickerProps.value.categoryTree], [[], []])
  shown.value = true
  await flush()
  assert.deepEqual([trees.length, pages.length], [2, 2])
})

test('leaving step zero synchronously cancels queries and returning resets the filters', async t => {
  const { state, step, pages, trees, key } = mountedPicker(t)
  state.selectUnclassified()
  void state.loadProducts({ terms: [{ column: 'name', value: 'test' }], pageIndex: 3 })
  step.value = 1
  step.value = 0
  await flush()
  assert.deepEqual([trees.length, pages.length], [2, 4])
  assert.equal(pages.at(-1).query.pageIndex, 0)
  assert.equal(pages.at(-1).query.unclassified, false)
  assert.deepEqual(pages.at(-1).query.terms, [])
  assert.equal(key.value, 'kept')
})

test('category descendants, paging and OR searches keep the import scope and original editor terms', async t => {
  const { state, trees, pages } = mountedPicker(t)
  trees[0].resolve({
    categories: [{ id: 'parent', name: '父分类', _children: [{ id: 'child', name: '子分类' }] }], total: 12, unclassified: 2,
  })
  pages[0].resolve({ data: [], total: 0, pageIndex: 0 })
  await flush()
  const { pickerProps } = state
  assert.equal(pickerProps.value.totalProductCount, 12)
  assert.equal(pickerProps.value.unclassifiedProductCount, 2)
  assert.equal(Object.keys(pickerProps.value).length, 13)
  const raw = [{ column: 'name', termType: 'like', value: 'MQTT' }, { column: 'deviceType', type: 'or', value: 'gateway' }]
  const search = state.loadProducts({ terms: raw, pageIndex: 3 })
  assert.equal(pages[1].query.enabledOnly, true)
  assert.equal(pages[1].query.pageIndex, 3)
  assert.deepEqual(pages[1].query.terms, [{ type: 'and', terms: raw }])
  pages[1].resolve({ data: [], total: 0, pageIndex: 3 })
  await search
  state.selectCategory('parent')
  assert.equal(pages[2].query.pageIndex, 0)
  assert.deepEqual(pages[2].query.classifiedIds, ['parent', 'child'])
  assert.equal(pickerProps.value.filterTerms[0].value, 'MQTT')
  state.selectUnclassified()
  assert.equal(pages[3].query.unclassified, true)
  assert.equal(pages[3].query.classifiedIds, undefined)
})

test('export includes disabled products and stale or unmounted responses cannot replace current cards', async t => {
  const { state, pages, unmount, selected } = mountedPicker(t, false)
  assert.equal(pages[0].query.enabledOnly, false)
  const latest = state.loadProducts({ pageIndex: 1 })
  const product = { id: 'latest', accessId: 'link', configuration: { protocol: 'mqtt' }, storePolicy: 'p' }
  pages[1].resolve({ data: [product], total: 12, pageIndex: 1 })
  await latest
  pages[0].resolve({ data: [{ id: 'old' }], total: 1, pageIndex: 0 })
  await flush()
  assert.equal(state.pickerProps.value.products[0].id, 'latest')
  state.selectProduct('old')
  state.selectProduct('latest')
  assert.equal(state.pickerProps.value.selectedProductKey, 'latest')
  const closed = state.loadProducts()
  state.selectProduct('latest')
  unmount()
  state.selectProduct('latest')
  pages[2].resolve({ data: [{ id: 'closed' }], total: 1, pageIndex: 0 })
  await closed
  assert.deepEqual(selected, [product])
  assert.equal(state.pickerProps.value.products[0].id, 'latest')
})

test('old category and product failures cannot settle new loading states', async t => {
  const { state, shown, pages, trees } = mountedPicker(t)
  shown.value = false
  await flush()
  shown.value = true
  await flush()
  trees[0].reject(new Error('old'))
  pages[0].reject(new Error('old'))
  await flush()
  assert.equal(state.pickerProps.value.categoryLoading, true)
  assert.equal(state.pickerProps.value.loading, true)
  assert.equal(state.pickerProps.value.message, '')
})

test('product API keeps enabled-only as its default and can explicitly query all product states', async () => {
  const requests = []
  const { load } = runtimeModules({
    '@jetlinks-web/core': { request: { post: async (url, query) => {
      requests.push({ url, query })
      return { result: { data: [], total: 0 } }
    } } },
    '@jetlinks-web/constants': { TOKEN_KEY: 'token' },
    '@jetlinks-web-core/api/comm': {}, '@jetlinks-web-core/utils/project-storage': { getProjectStorage() {} },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' },
    '@jetlinks-web-core/utils/request-context': { getRequestBaseApi: () => '', getRequestHeaders: () => ({ token: 'test' }) },
    '@device-manager-ui/assets/device/device-product.png': '', './deviceGroup': {},
  })
  const { queryDeviceProductPage_api } = load('api/device.ts')
  await queryDeviceProductPage_api()
  assert.equal(requests[0].query.terms[0].column, 'state')
  assert.equal(requests[0].query.terms[0].value, 1)
  const terms = [{ terms: [{ column: 'name', termType: 'like', value: 'MQTT' }] }]
  await queryDeviceProductPage_api({ enabledOnly: false, terms })
  assert.equal(requests[1].query.terms.some(t => t.column === 'state'), false)
  assert.equal(requests[1].query.terms[0].terms[0].value, '%MQTT%')
  assert.equal(terms[0].terms[0].value, 'MQTT')
})
