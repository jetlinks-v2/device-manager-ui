import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const settle = async () => { for (let i = 0; i < 8; i++) { await vue.nextTick(); await new Promise(resolve => setImmediate(resolve)) } }
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }

function setup(t, query) {
  const disposals = [], calls = []
  const runtime = { ...vue, onBeforeUnmount: fn => disposals.push(fn) }
  const route = vue.reactive({ path: '/resources/devices/list', query: {} })
  const scopeId = vue.ref('')
  const mocks = {
    vue: runtime,
    '@jetlinks-web/utils': { getToken: () => 'session' },
    'vue-router': { useRoute: () => route, useRouter: () => ({ replace: ({ query }) => { route.query = query } }) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({ hasMenu: () => true }) },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => true },
    '@jetlinks-web-core/utils/module-registry': { moduleRegistry: { getAllModuleIds: () => [] } },
    '../../../../api/device': {
      countDevice_api: async () => 0,
      aggregateDevices_api: async () => [],
      queryDeviceRows_api: async params => { calls.push(JSON.parse(JSON.stringify(params))); return query(params) },
    },
    '../../../../api/device-library': { queryDeviceLibraryProductFilterOptions_api: async () => [] },
    '../../../../api/deviceGroup': { queryRuntimeDevices_api: async () => ({ data: [] }) },
    '../hooks/useIotDeviceRouting': {
      isIotDeviceListEntry: () => false, resolveIotProjectId: () => '',
      getIotDeviceListMenuCode: () => 'iot-user-device-list', buildIotDeviceDetailPath: () => '/',
    },
    '../../../../deviceScope': { useDeviceScope: () => ({
      terms: vue.computed(() => scopeId.value ? [{ column: 'area', value: scopeId.value }] : []),
      scopeType: vue.ref('area'), scopeId, loadError: vue.ref(''), sidebarProps: vue.ref({ areas: [], groups: [] }), ensureReady: async () => {},
    }) },
    '@jetlinks-web-core/components/ConditionFilter': { decodeConditionFilterQuery: () => [], encodeConditionFilterQuery: () => '' },
    '../../../../deviceListFilter': { getDeviceListCommonFilterFields: () => [], getDeviceListFilterFields: () => [], getDeviceListSearchTerms: () => [] },
    '../hooks/useSupportedDeviceListProviders': { useSupportedDeviceListProviders: source => source },
  }
  const { useUnifiedDeviceList } = runtimeModules(mocks).load('views/device/list/unified/useUnifiedDeviceList.ts')
  const scope = vue.effectScope()
  const list = scope.run(useUnifiedDeviceList)
  t.after(() => { disposals.forEach(fn => fn()); scope.stop() })
  return { list, scopeId, calls }
}

// 设备目录已经改用游标。分页组件的页码、页长和末页回退仍由宿主的真实请求控制器验证。
function table(t, query) {
  const disposals = [], calls = [], failures = []
  const { useProTableRequest } = runtimeModules({
    vue: { ...vue, onBeforeUnmount: fn => disposals.push(fn) },
  }).load('../../jetlinks-web-core/src/components/base/ProTable/hooks/useProTableRequest.ts')
  const page = vue.reactive({ pageIndex: 0, pageSize: 12, total: 0, loading: false })
  const data = vue.ref([]), loading = vue.ref(false)
  const controller = useProTableRequest({
    defaultParams: {}, type: 'PAGE',
    async request(params) {
      calls.push(params)
      const result = await query(params)
      if (result.success === false) return result
      return { success: true, result: { ...params, ...result } }
    },
  }, page, loading, data, () => {}, reason => failures.push(reason))
  t.after(() => { disposals.forEach(fn => fn()); assert.deepEqual(failures, []) })
  const request = controller.handleSearch
  void request({})
  return { page, data, loading, calls, request, failures }
}

const record = id => ({ id, name: id })

test('ProTable owns initial pagination, subsequent pages and page size without duplicate list queries', async t => {
  const h = table(t, async params => ({ data: [record(`page-${params.pageIndex}`)], total: 100 }))
  await settle()
  assert.equal(h.calls.length, 1)
  assert.deepEqual([h.calls[0].pageIndex, h.calls[0].pageSize], [0, 12])
  await h.request({ pageIndex: 1, pageSize: 12 })
  assert.deepEqual([h.page.pageIndex, h.page.pageSize], [1, 12])
  assert.equal(h.data.value[0].id, 'page-1')
  await h.request({ pageIndex: 0, pageSize: 24 })
  assert.deepEqual([h.page.pageIndex, h.page.pageSize], [0, 24])
  assert.equal(h.calls.length, 3)
})

const batch = () => Array.from({ length: 51 }, (_, i) => ({ ...record(String(i)), directoryCursor: 'cursor-' + i }))

test('device directory loads one initial batch and resets the cursor on scope, status or refresh', async t => {
  const h = setup(t, async params => params.pageIndex ? [record('next')] : batch())
  await settle()
  assert.equal(h.calls.length, 1)
  assert.equal(h.list.rows.value.length, 50)
  await Promise.all([h.list.loadMore(), h.list.loadMore()])
  assert.deepEqual(h.calls.map(q => [q.pageIndex, q.pageSize]), [[0, 51], [1, 51]])
  assert.equal(h.calls[1].context.deviceDirectoryCursor, 'cursor-49')
  assert.equal(h.list.rows.value.at(-1).id, 'next')
  h.scopeId.value = 'area-a'
  await settle()
  assert.ok(h.calls.at(-1).terms.some(term => term.value === 'area-a'))
  assert.equal(h.list.rows.value.length, 50)
  h.list.changeStatus('offline')
  await settle()
  assert.ok(h.calls.at(-1).terms.some(term => term.column === 'state' && term.value === 'offline'))
  h.list.refresh()
  await settle()
  assert.deepEqual(h.calls.slice(2).map(q => [q.pageIndex, q.pageSize, q.context]), Array(3).fill([0, 51, undefined]))
})

test('a late cursor response cannot append rows to a new scope', async t => {
  const old = deferred()
  const h = setup(t, params => params.pageIndex ? old.promise : params.terms.length ? [record('current')] : batch())
  await settle()
  const pending = h.list.loadMore()
  h.scopeId.value = 'new'
  await settle()
  old.resolve([record('old')])
  await pending
  assert.deepEqual(h.list.rows.value.map(row => row.id), ['current'])
  assert.equal(h.list.loading.value, false)
  assert.equal(h.list.loadingMore.value, false)
})

test('slow previous pages cannot replace current rows, totals or loading', async t => {
  const old = deferred()
  const h = table(t, params => params.pageIndex === 1 ? old.promise : Promise.resolve({ data: [record('current')], total: 100 }))
  await settle()
  const previous = h.request({ pageIndex: 1, pageSize: 12 })
  await settle()
  await h.request({ pageIndex: 2, pageSize: 12 })
  old.resolve({ data: [record('old')], total: 200 })
  await previous
  assert.equal(h.page.pageIndex, 2)
  assert.equal(h.page.total, 100)
  assert.equal(h.data.value[0].id, 'current')
  assert.equal(h.loading.value, false)
})

test('ProTable returns to the last valid page when the dataset shrinks', async t => {
  const h = table(t, async params => ({ data: params.pageIndex > 1 ? [] : [record('remaining')], total: 13 }))
  await settle()
  await h.request({ pageIndex: 5, pageSize: 12 })
  assert.deepEqual(h.calls.slice(-2).map(call => call.pageIndex), [5, 1])
  assert.equal(h.page.pageIndex, 1)
  assert.equal(h.page.total, 13)
  assert.equal(h.data.value[0].id, 'remaining')
})

test('ProTable clears rows and totals after a rejected result and reloads the chosen page size', async t => {
  let failed = false
  const h = table(t, async () => failed ? { success: false } : { data: [record('current')], total: 24 })
  await settle()
  assert.equal(h.page.total, 24)
  failed = true
  await h.request({ pageIndex: 0, pageSize: 24 })
  assert.deepEqual(h.data.value, [])
  assert.equal(h.page.total, 0)
  assert.equal(h.loading.value, false)
  assert.deepEqual(h.failures.splice(0), [{ success: false }])
  failed = false
  await h.request({ pageIndex: 0, pageSize: 24 })
  assert.equal(h.data.value[0].id, 'current')
  assert.equal(h.page.pageSize, 24)
})

test('failed scope queries clear old rows and recover through refresh', async t => {
  let fail = false
  const h = setup(t, async () => { if (fail) throw Error('network unavailable'); return [record('recovered')] })
  await settle()
  assert.equal(h.list.rows.value[0].id, 'recovered')
  fail = true
  h.scopeId.value = 'new'
  await settle()
  assert.equal(h.list.error.value, 'network unavailable')
  assert.deepEqual(h.list.rows.value, [])
  assert.equal(h.list.loading.value, false)
  fail = false
  h.list.refresh()
  await settle()
  assert.equal(h.list.error.value, '')
  assert.equal(h.list.rows.value[0].id, 'recovered')
})
