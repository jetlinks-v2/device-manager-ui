import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const path = value => fileURLToPath(new URL(value, import.meta.url))
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
const i18n = { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) }
const apiPath = '../../../../../../api/instance', storePath = '../../../../../../store/instance'
const functionRoot = '../views/device/Instance/Detail/Function/'
const propertyRoot = '../views/device/Instance/Detail/Running/Property/'
const eventRoot = '../views/device/Instance/Detail/Running/Event/'
function mount(t, setup) {
  let state
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { state = setup(); return () => vue.h('div') } })
  app.mount(view.root)
  let disposed = false
  const dispose = () => { if (!disposed) { disposed = true; app.unmount() } }
  t.after(dispose)
  return { state, dispose }
}
const query = createComponentLoader()(path('../../../jetlinks-web-core/src/hooks/useDiagnosticQuery.ts'))

test('legacy function drafts preserve scalar defaults, nested data and independent original definitions', () => {
  const { createFunctionDrafts, initialFunctionValue, simpleFunctionPayload } = createComponentLoader()(path(functionRoot + 'utils/functionDrafts.ts'))
  const source = [{ id: 'run', name: 'Run', inputs: [{ id: 'zero', valueType: { type: 'int' } }, { id: 'false', valueType: { type: 'boolean' } }, { id: 'text', valueType: { type: 'string' } }, { id: 'object', valueType: { type: 'object', properties: [{ id: 'a', valueType: { type: 'array' } }] } }] }]
  const before = structuredClone(source), [draft] = createFunctionDrafts(source, (item, field) => item[field] || '')
  assert.deepEqual(JSON.parse(draft.json), { zero: 0, false: false, text: '', object: { a: [] } })
  draft.table.forEach((field, index) => field.value = [0, false, '', '{"a":[0,false]}'][index])
  assert.deepEqual(simpleFunctionPayload(draft), { zero: 0, false: false, text: '', object: { a: [0, false] } })
  assert.deepEqual(initialFunctionValue({ type: 'object', properties: [{ id: 'flag', valueType: { type: 'boolean' } }] }), { flag: false })
  assert.deepEqual(source, before)
})

test('function execution locks asynchronous validation and ignores receipts after device or function switches', async t => {
  const device = vue.reactive({ current: { id: 'a' } }), active = vue.ref('run'), requests = [], messages = []
  const load = createComponentLoader({ 'vue-i18n': i18n, 'vue-router': { useRoute: () => ({ params: { id: 'a' } }) },
    [storePath]: { useInstanceStore: () => device }, [apiPath]: { execute: (...args) => { const next = deferred(); requests.push({ args, ...next }); return next.promise } },
    '@jetlinks-web/utils': { onlyMessage: value => messages.push(value) } })
  const { state } = mount(t, () => load(path(functionRoot + 'hooks/useDeviceFunctionExecution.ts')).useDeviceFunctionExecution(active, 'success'))
  const validation = deferred(), first = state.run('run', () => validation.promise)
  assert.equal(await state.run('run', () => ({})), false)
  device.current.id = 'b'; validation.resolve({ zero: 0 }); await first
  assert.equal(requests.length, 0)
  const old = state.run('run', () => ({ flag: false })); await flush()
  active.value = 'next'; requests[0].resolve({ success: true, result: ['late'] }); await old
  assert.equal(state.executeResult.value, ''); assert.deepEqual(messages, [])
  const next = state.run('next', () => ({ zero: 0, flag: false })); await flush()
  assert.deepEqual(requests[1].args, ['b', 'next', { zero: 0, flag: false }])
  requests[1].resolve({ success: true, result: [false] }); assert.equal(await next, true)
  assert.equal(state.executeResult.value, false); assert.deepEqual(messages, ['success'])
})

test('advanced JSON function calls preserve per-function drafts and accept object, array and null only', async t => {
  const calls = [], device = vue.reactive({ current: { id: 'a' }, detail: { metadata: JSON.stringify({ functions: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }) } })
  const load = createComponentLoader({ 'vue-i18n': i18n, 'vue-router': { useRoute: () => ({ params: {} }) }, [storePath]: { useInstanceStore: () => device },
    [apiPath]: { execute: async (...args) => { calls.push(args); return { success: true, result: [0] } } },
    '@jetlinks-web/utils': { onlyMessage() {} }, '@jetlinks-web-core/components/I18n': { i18nText: value => value } })
  const { state } = mount(t, () => load(path(functionRoot + 'hooks/useAdvancedFunctions.ts')).useAdvancedFunctions())
  state.current.value.json = '[0,false]'; state.onTabChange('b'); state.current.value.json = 'null'; state.onTabChange('a')
  assert.equal(state.current.value.json, '[0,false]')
  assert.equal(await state.handleExecute(state.current.value), true)
  state.onTabChange('b'); assert.equal(await state.handleExecute(state.current.value), true)
  for (const text of ['0', 'false', '"text"', '{broken}']) { state.current.value.json = text; assert.equal(await state.handleExecute(state.current.value), false) }
  assert.deepEqual(calls.map(entry => entry[2]), [[0, false], null])
})

test('event value projections retain false, zero, enum labels and original complex records', () => {
  const load = createComponentLoader({ 'vue-i18n': i18n, '../Property/index': { fileList: [], imgList: ['.png'], videoList: ['.mp4'], imgMap: new Map(), getType: () => 'img' } })
  const { useEventValueDisplay } = load(path(eventRoot + 'useEventValueDisplay.ts'))
  const props = vue.reactive({ record: { value: false }, field: { id: 'value', valueType: { type: 'boolean', trueValue: true, falseValue: false, falseText: 'Off' } } })
  const state = useEventValueDisplay(props)
  assert.equal(state.displayText.value, 'Off')
  props.field.valueType = { type: 'enum', elements: [{ value: 0, text: 'Normal' }] }; props.record.value = 0
  assert.equal(state.displayText.value, 'Normal')
  props.field.valueType = { type: 'object' }; props.record.value = { n: 0, flag: false }
  const before = JSON.stringify(props.record); assert.equal(state.displayText.value, '{"n":0,"flag":false}'); assert.equal(JSON.stringify(props.record), before)
  props.field.valueType = { type: 'string' }; props.record.value = '  x\n'; assert.equal(state.displayText.value, '  x\n')
})

test('event proxy previews reject late receipts and revoke accepted Blob URLs on disposal', async t => {
  const prior = globalThis.window, urls = [], revoked = [], requests = [], opened = []
  globalThis.window = { URL: { createObjectURL: () => { const url = `blob:${urls.length}`; urls.push(url); return url }, revokeObjectURL: value => revoked.push(value) }, open: (...args) => opened.push(args) }
  t.after(() => { if (prior === undefined) delete globalThis.window; else globalThis.window = prior })
  const device = vue.reactive({ current: { id: 'a', accessProvider: 'agent-device-gateway' } })
  const load = createComponentLoader({ '@jetlinks-web-core/services/file-address': { getFileReadUrl: value => value }, 'vue-i18n': i18n, [storePath]: { useInstanceStore: () => device }, [apiPath]: { proxyUrl: (...args) => { const next = deferred(); requests.push({ args, ...next }); return next.promise } }, '@jetlinks-web/utils': { onlyMessage() {} } })
  const display = { fieldId: vue.ref('file'), fileSource: vue.ref('https://file/a.png'), bodyType: vue.ref('url'), fileCategory: vue.ref('img'), canPreview: vue.ref(true), valueType: vue.ref('file') }
  const { state, dispose } = mount(t, () => load(path(eventRoot + 'useEventValuePreview.ts')).useEventValuePreview(display))
  const first = state.openPreview(); device.current.id = 'b'; await flush(); requests[0].resolve(new Blob(['old'])); await first
  assert.deepEqual(urls, []); assert.equal(state.previewVisible.value, false)
  const second = state.openPreview(); requests[1].resolve(new Blob(['new'])); await second
  assert.equal(state.previewVisible.value, true); assert.deepEqual(urls, ['blob:0']); assert.deepEqual(opened, [])
  device.current.deviceType = { value: 'childrenDevice' }; device.current.parentId = 'parent'; display.fileSource.value = 'https://file/child.png'; await flush()
  const late = state.openPreview(); assert.deepEqual(requests[2].args, ['parent', 'https://file/child.png'])
  dispose(); requests[2].resolve(new Blob(['late child'])); await late
  assert.deepEqual(revoked, ['blob:0']); assert.deepEqual(urls, ['blob:0'])
})

test('property history points update when both endpoints already exist and retain zero', () => {
  const { historyChartPoints, historyPeriods } = createComponentLoader()(path(propertyRoot + 'Detail/propertyHistoryModel.ts'))
  const rows = [{ timestamp: 0, value: 0 }, { timestamp: 1000, value: 1 }], before = structuredClone(rows)
  assert.deepEqual(historyChartPoints(rows, { name: 'Value' }, [0, 1000], '*', false).map(item => item.value), [0, 1])
  assert.deepEqual(rows, before)
  assert.deepEqual(historyChartPoints([], { name: 'Value' }, [0, 1000], '*', false), [])
  assert.deepEqual(historyPeriods([0, 30 * 60_000], true), ['*', '1m'])
  assert.deepEqual(historyPeriods([0, 30 * 60_000], false), ['1m'])
})

test('property history query keeps request shape and ignores earlier time-range receipts', async t => {
  const requests = [], device = vue.ref({ id: 'a', name: 'A' }), props = vue.reactive({ data: { id: 'p', name: 'P', valueType: { type: 'int' } }, time: [1, 1001] })
  const load = createComponentLoader({ 'vue-i18n': i18n, '@jetlinks-web-core/hooks': query, '../useDeviceDetail': { useDeviceDetail: () => device },
    '@jetlinks-web-core/utils': { downloadBlob() {} }, '@device-manager-ui/api/instance': { getPropertyData: (...args) => { const next = deferred(); requests.push({ args, ...next }); return next.promise } } })
  const { state } = mount(t, () => load(path(propertyRoot + 'Detail/usePropertyHistoryTable.ts')).usePropertyHistoryTable(props))
  assert.deepEqual(requests[0].args, ['a', 'p', { pageSize: 12, pageIndex: 0, sorts: [{ name: 'timestamp', order: 'desc' }], terms: [{ terms: [{ column: 'timestamp', termType: 'btw', value: [1, 1001] }] }, {}] }])
  props.time = [2, 1002]; await flush()
  requests[1].resolve({ status: 200, result: { data: [{ id: 'new', value: 0 }], total: 1 } }); await flush()
  requests[0].resolve({ status: 200, result: { data: [{ id: 'old' }], total: 1 } }); await flush()
  assert.equal(state.dataSource.value.data[0].id, 'new'); assert.equal(state.loading.value, false)
  const retry = state.reload(); requests[2].resolve({ status: 500, success: false }); await retry
  assert.equal(state.error.value, 'DeviceDataCapability.error.loadFailed'); assert.equal(state.loading.value, false)
})

test('property metric drafts preserve zero, false, source independence and wire delimiters', () => {
  const { propertyMetricDrafts, serializePropertyMetrics } = createComponentLoader()(path(propertyRoot + 'propertyMetricDrafts.ts'))
  const source = [{ id: 'zero', value: 0 }, { id: 'false', value: false }, { id: 'range', value: [0, 3] }], before = structuredClone(source)
  assert.deepEqual(propertyMetricDrafts(source).map(row => row.value), [[0], [false], [0, 3]])
  assert.deepEqual(serializePropertyMetrics(propertyMetricDrafts(source)).map(row => row.value), ['0', 'false', '0,3'])
  assert.deepEqual(propertyMetricDrafts([{ value: [false, true] }], 'boolean')[0].value, ['false', 'true'])
  assert.deepEqual(source, before)
})

test('property write blocks duplicate validation and ignores a cancelled session', async t => {
  const validation = deferred(), device = vue.reactive({ current: { id: 'a' } }), calls = [], closes = []
  const load = createComponentLoader({ 'vue-i18n': i18n, [storePath]: { useInstanceStore: () => device }, [apiPath]: { setProperty: async (...args) => { calls.push(args); return { status: 200 } } }, '@jetlinks-web-core/utils/comm': { onlyMessage() {} } })
  const { state } = mount(t, () => load(path(propertyRoot + 'usePropertyWrite.ts')).usePropertyWrite({ data: { id: 'p' } }, () => closes.push(true)))
  let validations = 0
  state.formRef.value = { validate: () => { validations++; return validation.promise }, resetFields() {} }; state.modelRef.propertyValue = false
  const first = state.handleSave(); await state.handleSave(); assert.equal(validations, 1)
  state.handleCancel(); validation.resolve(); await first
  assert.deepEqual(calls, []); assert.deepEqual(closes, [true])
})

test('property chart requests retain raw and aggregate contracts and expose non-200 failures', async t => {
  const requests = [], props = vue.reactive({ data: { id: 'temperature', name: 'Temperature', valueType: { type: 'int' } }, time: [1, 1001] }), device = vue.ref({ id: 'device' })
  const enqueue = (...args) => { const next = deferred(); requests.push({ args, ...next }); return next.promise }
  const load = createComponentLoader({ 'vue-i18n': i18n, '@jetlinks-web-core/hooks': query, '../useDeviceDetail': { useDeviceDetail: () => device },
    '@device-manager-ui/api/instance': { getPropertiesInfo: enqueue, getPropertiesList: enqueue } })
  const { state } = mount(t, () => load(path(propertyRoot + 'Detail/usePropertyHistoryChart.ts')).usePropertyHistoryChart(props))
  assert.deepEqual(requests[0].args, ['device', 'temperature', { paging: false, terms: [{ column: 'timestamp$BTW', value: [1, 1001], type: 'and' }], sorts: [{ name: 'timestamp', order: 'asc' }] }])
  requests[0].resolve({ status: 200, result: [{ timestamp: 1, value: 0 }, { timestamp: 1001, value: 2 }] }); await flush()
  assert.deepEqual(state.chartsList.value.map(point => point.value), [0, 2]); assert.equal(state.options.value.tooltip.valueFormatter(0), '0')
  state.cycle.value = '1m'; const pending = state.queryCharts()
  assert.deepEqual(requests[1].args, ['device', { columns: [{ property: 'temperature', alias: 'temperature', agg: 'AVG' }], query: { interval: '1m', format: 'yyyy-MM-dd HH:mm:ss', from: 1, to: 1001 } }])
  requests[1].resolve({ status: 503, success: false }); await pending
  assert.equal(state.loading.value, false); assert.equal(state.error.value, 'DeviceDataCapability.error.loadFailed')
})

test('runtime event columns are pure and preserve boolean filters and legacy detail records', async t => {
  const calls = [], device = vue.reactive({ current: { id: 'device', features: [] } }), props = vue.reactive({ data: { id: 'event', valueType: { type: 'object', properties: [{ id: 'zero', name: 'Zero', valueType: { type: 'boolean', trueValue: 1, falseValue: 0, trueText: 'On', falseText: 'Off' } }] } } })
  const load = createComponentLoader({ 'vue-i18n': i18n, [storePath]: { useInstanceStore: () => device }, [apiPath]: { getEventList: async (...args) => { calls.push(args); return { status: 200, success: true, result: { data: [] } } } } })
  const { state } = mount(t, () => load(path(eventRoot + 'useRuntimeEvents.ts')).useRuntimeEvents(props))
  let resets = 0; state.searchRef.value = { reset() { resets++ } }
  assert.deepEqual(state.columns.value[0].search.options, [{ label: 'Off', value: 0 }, { label: 'On', value: 1 }])
  void state.columns.value; await flush(); assert.equal(resets, 0)
  await state._getEventList({ pageIndex: 0 }); assert.deepEqual(calls, [['device', 'event', { pageIndex: 0 }]])
  state.detail({ column: 'local', key: 'local', index: 0, id: 'record', value: false })
  assert.deepEqual(state.info.value, { id: 'record', value: false })
  props.data.id = 'next'; await flush(); assert.deepEqual(state.params.value, {}); assert.equal(state.visible.value, false)
})

test('metric query failure blocks persistence and a successful retry uses metadata defaults', async t => {
  const requests = [], writes = [], device = vue.reactive({ current: { id: 'a' } }), props = vue.reactive({ data: { id: 'p', valueType: { type: 'boolean' }, expands: { metrics: [{ id: 'off', value: [false] }] } } })
  const load = createComponentLoader({ 'vue-i18n': i18n, [storePath]: { useInstanceStore: () => device }, [apiPath]: {
    queryMetric: () => { const next = deferred(); requests.push(next); return next.promise }, saveMetric: async (...args) => { writes.push(args); return { status: 200, success: true } },
  }, '@jetlinks-web/utils': { onlyMessage() {} } })
  const { state } = mount(t, () => load(path(propertyRoot + 'usePropertyMetrics.ts')).usePropertyMetrics(props, () => {}))
  requests[0].resolve({ success: false, status: 500 }); await flush(); await state.handleSave(); assert.deepEqual(writes, [])
  const retry = state.reload(); requests[1].resolve({ success: true, result: [] }); await retry
  assert.deepEqual(state.modelRef.metrics[0].value, ['false'])
  state.formRef.value = { validate: async () => {} }; await state.handleSave()
  assert.deepEqual(writes, [['a', 'p', [{ id: 'off', value: 'false' }]]])
})


test('property history map reports an empty path explicitly and keeps zero coordinates', async t => {
  const requests = [], device = vue.ref({ id: 'device' }), props = vue.reactive({ data: { id: 'location', name: 'Location' }, time: [1, 1001] })
  const load = createComponentLoader({ 'vue-i18n': i18n, '@jetlinks-web-core/hooks': query, '../useDeviceDetail': { useDeviceDetail: () => device },
    '@device-manager-ui/api/instance': { getPropertyData: () => { const next = deferred(); requests.push(next); return next.promise } } })
  const { state } = mount(t, () => load(path(propertyRoot + 'Detail/usePropertyHistoryMap.ts')).usePropertyHistoryMap(props))
  requests[0].resolve({ status: 200, result: { data: [], total: 0 } }); await flush()
  assert.equal(state.hasPoints.value, false); assert.equal(state.loading.value, false)
  const retry = state.reload(); requests[1].resolve({ status: 200, result: { data: [{ value: { lon: 0, lat: 0 } }], total: 1 } }); await retry
  assert.equal(state.hasPoints.value, true); assert.deepEqual(state.geoList.value[0].path, [[0, 0]])
})
