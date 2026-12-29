import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function saveHarness(t, api = {}, isAdd = 1) {
  const writes = [], events = [], messages = [], categoryRequests = []
  const { hasPermission = () => true, queryCategories = async () => ({ status: 200, result: [] }), ...productApi } = api
  const modules = runtimeModules({
    '../../../../assets': { device: { deviceProduct: 'default-photo' } },
    '@jetlinks-web/core': { request: { post: async (url, data) => {
      categoryRequests.push({ url, data })
      return queryCategories(data)
    } } },
    '../../../../api/product': {
      detail: async id => ({ status: 200, result: { id, name: id } }),
      queryDetailList: async () => ({ status: 200, result: { data: [] } }),
      addProduct: async data => { writes.push(data); return { success: true, result: { id: 'new', ...data } } },
      editProduct: async data => { writes.push(data); return { success: true } },
      ...productApi,
    },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission }) },
    '@jetlinks-web-core/utils': { onlyMessage: (...args) => messages.push(args) },
    '../../../../utils/dashboardProject': { ensureVisualizationDashboardProject: async () => {} },
    '@jetlinks-web-core/utils/project-runtime': { isProjectRuntime: () => false },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => false },
    '../hooks/useProductCreatedGuide': { useProductCreatedGuide: () => ({ open: vue.ref(false), state: vue.ref(), enabling: vue.ref(false), show: () => events.push('guide') }) },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => modules.load('views/device/Product/Save/useProductSave.ts').useProductSave({ isAdd }, () => events.push('success')))
  state.formRef.value = { validate: async () => {} }
  t.after(() => scope.stop())
  return { state, scope, writes, events, messages, categoryRequests }
}

test('creating a product loads the category tree with a POST query body', async t => {
  const h = saveHarness(t, { queryCategories: async () => ({ status: 200, result: [
    { id: 'category-1', name: 'Category' },
  ] }) })
  await h.state.show()
  assert.deepEqual(h.categoryRequests, [{ url: '/device/category/_tree', data: {
    paging: false, sorts: [{ name: 'sortIndex', order: 'asc' }],
  } }])
  assert.equal(h.state.loadError.value, false)
  assert.equal(h.state.treeList.value[0].key, 'category-1')
})

test('product save locks the asynchronous validator and submits an independent draft', async t => {
  const gate = deferred(), h = saveHarness(t)
  await h.state.show()
  h.state.form.name = 'new product'
  h.state.form.deviceType = 'device'
  h.state.formRef.value = { validate: () => gate.promise }
  const first = h.state.submitData(), second = h.state.submitData()
  assert.equal(h.state.loading.value, true)
  assert.equal(h.writes.length, 0)
  gate.resolve()
  await Promise.all([first, second])
  assert.equal(h.writes.length, 1)
  assert.equal(h.writes[0].name, 'new product')
  assert.equal('type' in h.writes[0], false)
  assert.equal(h.state.visible.value, false)
  assert.deepEqual(h.events, ['success', 'guide'])
})

test('product creation rechecks permission after asynchronous validation', async t => {
  const allowed = vue.ref(true)
  const h = saveHarness(t, { hasPermission: code => code === 'device/Product:add' && allowed.value })
  await h.state.show()
  h.state.formRef.value = { validate: async () => { allowed.value = false } }
  await h.state.submitData()
  assert.equal(h.writes.length, 0)
  assert.equal(h.state.visible.value, true)
  assert.equal(h.state.canSave.value, false)
})

test('closing a save session ignores a late successful response and releases the next session', async t => {
  const gate = deferred(), writes = []
  const h = saveHarness(t, { addProduct: async data => { writes.push(data); return gate.promise } })
  await h.state.show()
  h.state.form.name = 'draft'
  const saving = h.state.submitData()
  await tick()
  assert.equal(writes.length, 1)
  h.state.close()
  gate.resolve({ success: true, result: { id: 'new' } })
  await saving
  assert.deepEqual(h.events, [])
  assert.equal(h.state.loading.value, false)
  await h.state.show()
  assert.equal(h.state.form.name, '')
})

test('failed saves retain the draft and allow retry', async t => {
  let failures = true
  const h = saveHarness(t, { addProduct: async () => { if (failures) throw new Error('offline'); return { success: true, result: { id: 'new' } } } })
  await h.state.show()
  h.state.form.name = 'retained'
  await h.state.submitData()
  assert.equal(h.state.form.name, 'retained')
  assert.equal(h.state.visible.value, true)
  assert.equal(h.state.loading.value, false)
  assert.equal(h.messages.at(-1)[1], 'error')
  failures = false
  await h.state.submitData()
  assert.deepEqual(h.events, ['success', 'guide'])
})

test('editing uses fresh product detail and owns an independent translation draft', async t => {
  const source = { id: 'second', name: 'Second', i18nMessages: { name: { en: 'Second' } } }
  const h = saveHarness(t, { detail: async () => ({ status: 200, result: source }) }, 2)
  await h.state.show({ id: 'second', name: 'list' })
  assert.equal(h.state.form.name, 'Second')
  assert.equal(h.state.form.manufacturer, '')
  h.state.form.i18nMessages.name.en = 'draft only'
  assert.equal(source.i18nMessages.name.en, 'Second')
  h.state.close()
  await h.state.show({ id: 'second' })
  assert.equal(h.state.form.i18nMessages.name.en, 'Second')
})

function importHarness(t, api = {}) {
  const events = [], messages = [], subscriptions = []
  const preflight = { environment: vue.ref({ storagePolicies: [], gatewayProviders: [] }), errors: vue.ref([]), load: async () => {}, validate: () => true, isStoragePolicyAvailable: () => true }
  const modules = runtimeModules({
    vue: { ...vue, onBeforeUnmount: vue.onScopeDispose },
    '@jetlinks-web/utils': { onlyMessage: (...args) => messages.push(args) },
    '@jetlinks-web-core/utils': { filterSelectNode() {}, encodeQuery: query => query },
    '../../../../assets': { device: {} },
    './useResourcePackagePreflight': { useResourcePackagePreflight: () => preflight },
    '../../../../api/link/type': {},
    '../../../../api/product': {
      category: async () => ({ result: [] }), queryNoPagingPost: async () => ({ result: [] }),
      parseProductResourcePackage: async () => ({ result: { manifest: { product: { id: 'p', name: 'p', deviceType: 'device' } } } }),
      importProductResourcePackage: () => ({ subscribe(observer) { const subscription = { observer, stopped: false, unsubscribe() { this.stopped = true } }; subscriptions.push(subscription); return subscription } }),
      ...api,
    },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => modules.load('views/device/Product/ResourcePackage/useResourcePackageWorkflow.ts').useResourcePackageWorkflow(event => events.push(event), vue.ref('resource')))
  t.after(() => scope.stop())
  return { state, scope, events, messages, subscriptions }
}

test('closing or replacing a resource package rejects older parse responses', async t => {
  const gates = [deferred(), deferred()]
  let index = 0
  const h = importHarness(t, { parseProductResourcePackage: () => gates[index++].promise })
  const first = h.state.beforeUpload(new File(['old'], 'old.zip'))
  const second = h.state.beforeUpload(new File(['new'], 'new.zip'))
  gates[1].resolve({ result: { manifest: { product: { id: 'new', name: 'New', deviceType: 'device' } } } })
  await second
  gates[0].resolve({ result: { manifest: { product: { id: 'old', name: 'Old', deviceType: 'gateway' } } } })
  await first
  assert.equal(h.state.product.id, 'new')
  assert.equal(h.state.step.value, 1)
  assert.equal(h.state.loading.value, false)
  const closed = importHarness(t, { parseProductResourcePackage: () => gates[0].promise })
  const pending = closed.state.beforeUpload(new File(['old'], 'closed.zip'))
  closed.state.close()
  await pending
  assert.equal(closed.state.product.id, undefined)
  assert.equal(closed.state.loading.value, false)
})

test('resource import unsubscribes on close and ignores queued terminal frames', async t => {
  const h = importHarness(t)
  await h.state.beforeUpload(new File(['zip'], 'product.zip'))
  await h.state.next()
  await h.state.next()
  assert.equal(h.state.importing.value, true)
  h.state.close()
  assert.equal(h.subscriptions[0].stopped, true)
  h.subscriptions[0].observer.next({ type: 'completed' })
  assert.deepEqual(h.events, [])
  assert.deepEqual(h.state.progress.value, [])
})

test('an import stream without a terminal result releases the busy state and displays an error', async t => {
  const h = importHarness(t)
  await h.state.beforeUpload(new File(['zip'], 'product.zip'))
  await h.state.next(); await h.state.next()
  h.subscriptions[0].observer.complete()
  assert.equal(h.state.importing.value, false)
  assert.equal(h.state.progress.value.at(-1).type, 'error')
  assert.deepEqual(h.events, [])
})

function mappingHarness(t, source = {}, api = {}) {
  const entity = vue.reactive({ id: 'p', protocol: 'protocol', transport: 'MQTT', metadata: JSON.stringify({ properties: [{ id: 'temperature', name: 'Temperature', valueType: { type: 'double' } }] }), ...source })
  const writes = []
  const modules = runtimeModules({
    '@jetlinks-web-core/utils/comm': { onlyMessage() {} },
    '../../../../api/instance': {
      getMetadataMapById: async () => ({ success: true, result: [] }),
      getProtocolMetadata: async () => ({ success: true, result: JSON.stringify({ properties: [{ id: 'temperature' }] }) }),
      metadataMapById: async (...args) => { writes.push(args); return { success: true } },
      ...api,
    },
  })
  const scope = vue.effectScope()
  const state = scope.run(() => modules.load('views/device/shared/standard-model/useMetadataMapping.ts').useMetadataMapping({
    target: 'device', entity: () => entity, labels: { index: 'index', name: 'name', original: 'original', saved: 'saved' },
    defaultMappings: rows => rows.filter(row => row.original).map(row => ({ metadataType: 'property', metadataId: row.id, originalId: row.original })),
  }))
  t.after(() => scope.stop())
  return { entity, writes, state, scope }
}

test('mapping defaults preserve raw IDs and pending changes cannot be auto-saved during disposal', async t => {
  const gate = deferred(), h = mappingHarness(t, {}, { metadataMapById: async (...args) => { h.writes.push(args); return gate.promise } })
  await tick()
  const row = h.state.dataSourceCache.value[0]
  assert.equal(row.original, 'temperature')
  row.original = 'edited'
  const save = h.state.pluginChange(row, 'edited')
  assert.equal(h.state.pendingIds.has('temperature'), true)
  h.scope.stop()
  assert.equal(h.writes.length, 1)
  gate.resolve({ success: true })
  await save
  assert.equal(h.writes.length, 1)
})

test('mapping failures are recoverable and do not write synthesized defaults', async t => {
  let fail = true
  const h = mappingHarness(t, {}, { getProtocolMetadata: async () => { if (fail) throw new Error('offline'); return { success: true, result: '{}' } } })
  await tick()
  assert.equal(h.state.failed.value, true)
  assert.equal(h.state.loading.value, false)
  assert.equal(h.state.dataSourceCache.value.length, 0)
  fail = false
  await h.state.load()
  assert.equal(h.state.failed.value, false)
  assert.equal(h.state.dataSourceCache.value[0].id, 'temperature')
  h.scope.stop()
  assert.equal(h.writes.length, 1)
})

test('threshold transformations retain zero bounds, combined processors and file storage semantics', () => {
  const modules = runtimeModules(), { normalizeThreshold, thresholdPayload } = modules.load('views/device/shared/standard-model/thresholdDefinition.ts')
  const source = { property: 'temperature', configuration: { matcher: { provider: 'number-range', configuration: { min: 0, max: 100 } }, processors: [{ provider: 'device-alarm' }, { provider: 'device-record' }] } }
  const row = normalizeThreshold(source, new Map([['temperature', { id: 'temperature', valueType: { type: 'double' } }]]))
  assert.equal(row.lower, 0)
  assert.equal(row.mode, 'record-alarm')
  assert.deepEqual(thresholdPayload(row).configuration.matcher.configuration, { max: 100, min: 0, not: true })
  assert.deepEqual(thresholdPayload({ ...row, dataType: 'file' }).configuration.processors, [{ provider: 'file-storage', configuration: {} }])
  assert.equal(source.configuration.matcher.configuration.min, 0)
})

test('shared threshold session blocks duplicate submission, keeps failed draft and respects inherited deletion', async t => {
  const gate = deferred(), calls = [], scope = vue.effectScope(), messages = [], key = vue.ref('device')
  const modules = runtimeModules({ '@jetlinks-web/utils': { onlyMessage: (...args) => messages.push(args) } })
  let fail = true
  const state = scope.run(() => modules.load('views/device/shared/standard-model/useThresholdEditor.ts').useThresholdEditor({
    entityId: () => key.value, entityKey: () => key.value,
    propertyMap: vue.computed(() => new Map([['temperature', { id: 'temperature', valueType: { type: 'double' } }]])),
    tableRef: vue.ref({ reload: () => calls.push('reload') }),
    loadConfiguredIds: async () => [],
    save: async (id, form) => { calls.push({ id, form }); if (fail) { await gate.promise; throw new Error('offline') } return { status: 200 } },
    remove: async () => ({ status: 200 }), canDelete: row => row.source === 'device', savedMessage: 'saved',
  }))
  t.after(() => scope.stop())
  assert.deepEqual(state.getActions({ propertyId: 'temperature', source: 'product' }).map(item => item.key), ['edit'])
  assert.deepEqual(state.getActions({ propertyId: 'temperature', source: 'device' }).map(item => item.key), ['edit', 'delete'])
  await state.openCreate()
  state.editor.form.propertyId = 'temperature'
  await tick()
  state.editor.form.lower = 0; state.editor.form.upper = 1
  state.formRef.value = { validate: () => state.validateLimit() }
  const first = state.saveThreshold(), second = state.saveThreshold()
  await tick()
  assert.equal(calls.length, 1)
  gate.resolve()
  await Promise.all([first, second])
  assert.equal(state.editor.visible, true)
  assert.equal(state.editor.loading, false)
  assert.equal(state.editor.form.lower, 0)
  fail = false
  await state.saveThreshold()
  assert.equal(state.editor.visible, false)
  assert.equal(calls.at(-1), 'reload')
})

test('device threshold pages query only current property IDs and prefer device overrides to inherited rules', async t => {
  const calls = [], store = vue.reactive({ current: { id: 'device', productId: 'product', productMetadata: JSON.stringify({ properties: [
    { id: 'temperature', name: 'Temperature', valueType: { type: 'double' } },
    { id: 'file', name: 'File', valueType: { type: 'file' } },
    { id: 'count', valueType: { type: 'long' } },
    { id: 'text', valueType: { type: 'string' } },
  ] }) } })
  const modules = runtimeModules({
    '../../../../../store/instance': { useInstanceStore: () => store },
    '../../../../../api/instance': {
      queryDeviceThresholdList: async (product, device, query) => { calls.push({ product, device, query }); return { status: 200, result: [{ id: 'device-row', property: 'temperature', configuration: { matcher: { provider: 'number-range', configuration: { min: 0, max: 1 } }, processors: [{ provider: 'device-alarm' }] } }] } },
      queryProductThresholdList: async () => ({ status: 200, result: { data: [{ property: 'temperature', configuration: { matcher: { provider: 'number-range', configuration: { min: -1, max: 10 } } } }] } }),
    },
  })
  const scope = vue.effectScope(), state = scope.run(() => modules.load('views/device/Instance/Detail/Threshold/useDeviceThresholdList.ts').useDeviceThresholdList())
  t.after(() => scope.stop())
  const response = await state.queryThresholdList({ pageIndex: 0, pageSize: 2 })
  assert.deepEqual(calls[0].query.terms[0].value, ['temperature', 'file'])
  assert.equal(response.result.total, 3)
  assert.equal(response.result.data[0].source, 'device')
  assert.equal(response.result.data[0].lower, 0)
  assert.equal(response.result.data[0].id, 'device-row')
  assert.equal(response.result.data[1].source, 'none')
  assert.equal(response.result.data[1].mode, '')
})

test('failed edit-detail reads block partial submission until a successful retry', async t => {
  let fail = true
  const h = saveHarness(t, { detail: async () => { if (fail) throw new Error('offline'); return { status: 200, result: { id: 'p', name: 'Complete', metadata: '{"properties":[]}', classifiedId: 'category' } } } }, 2)
  await h.state.show({ id: 'p', name: 'partial row' })
  assert.equal(h.state.visible.value, true)
  assert.equal(h.state.detailReady.value, false)
  assert.equal(h.state.loadError.value, true)
  await h.state.submitData()
  assert.equal(h.writes.length, 0)
  fail = false
  await h.state.retry()
  assert.equal(h.state.detailReady.value, true)
  assert.equal(h.state.form.metadata, '{"properties":[]}')
  assert.equal(h.state.form.classifiedId, 'category')
  await h.state.submitData()
  assert.equal(h.writes[0].metadata, '{"properties":[]}')
})

test('a failed category reload clears the previous tree and retry preserves the current draft', async t => {
  let fail = false
  const h = saveHarness(t, { queryCategories: async () => { if (fail) throw new Error('offline'); return { status: 200, result: [{ id: 'category', name: 'Category' }] } } })
  await h.state.show()
  assert.equal(h.state.treeList.value.length, 1)
  h.state.close()
  fail = true
  await h.state.show()
  assert.deepEqual(h.state.treeList.value, [])
  h.state.form.name = 'retained while retrying'
  fail = false
  await h.state.retry()
  assert.equal(h.state.treeList.value.length, 1)
  assert.equal(h.state.form.name, 'retained while retrying')
})
