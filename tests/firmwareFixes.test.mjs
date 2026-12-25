import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as vue from 'vue'
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
const ok = { status: 200, success: true }
const page = { ...ok, result: { data: [{ id: 'one' }], total: 1 } }
const failed = { status: 200, success: false, message: 'rejected' }

function firmware(t, api, create) {
  const events = [], messages = []
  const modules = runtimeModules({
    'ant-design-vue': {
      Form: { useForm: model => ({ validate: async () => vue.unref(model), validateInfos: {} }) },
      theme: { useToken: () => ({ token: vue.ref({}) }) },
    },
    '@jetlinks-web-core/utils': { onlyMessage: (...args) => messages.push(args) },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => true }) },
    '@device-manager-ui/hooks/useValidateInfosBlur': { useValidateInfosBlur() {} },
    '../../../../utils/i18n': { getI18nText: (value, key) => value[key] ?? '' },
    '../../../../api/firmware': api,
    '../../../../../api/firmware': api,
    '@device-manager-ui/api/firmware': api,
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const load = file => modules.load('views/device/Firmware/' + file)
  const state = scope.run(() => create(load, (...args) => events.push(args)))
  return { state, events, messages }
}

test('manual edit preserves the draft on nested updates and isolates pending writes across records', async t => {
  const first = Promise.withResolvers(), second = Promise.withResolvers(), writes = []
  const props = vue.reactive({
    data: { id: 'a', name: 'original', properties: [{ id: 'key', value: 'old' }], sign: 'abc', url: '/a' },
    productOptions: [],
  })
  const { state, events, messages } = firmware(t, {
    update: data => { writes.push(data); return data.id === 'a' ? first.promise : second.promise },
  }, (load, emit) => load('Save/useFirmwareSave').useFirmwareSave(props, emit))

  state.formData.value.name = 'draft'
  state.extraValue.value = { length: 123, md5: 'abc' }
  props.data.properties[0].value = 'external'
  await vue.nextTick()
  assert.equal(state.formData.value.name, 'draft')
  assert.equal(state.dynamicValidateForm.properties[0].value, 'old')
  const savingA = state.handleOk()
  await tick()
  await state.handleOk()
  state.handleCancel()
  state.changeSignMethod()
  state.addList()
  assert.equal(state.dynamicValidateForm.properties.length, 1)
  state.removeList(state.dynamicValidateForm.properties[0])
  assert.equal(state.dynamicValidateForm.properties.length, 1)
  assert.equal(state.formData.value.url, '/a')
  assert.equal(state.extraValue.value.length, 123)
  assert.equal(writes.length, 1)
  assert.equal(state.loading.value, true)
  assert.deepEqual(events, [])

  props.data = { id: 'b', size: 0, sign: 'new', url: '/b' }
  await vue.nextTick()
  assert.equal(state.loading.value, false)
  assert.deepEqual(state.extraValue.value, {})
  assert.equal(state.formData.value.size, 0)
  const savingB = state.handleOk()
  await tick()
  first.resolve(ok)
  await savingA
  assert.equal(state.loading.value, true)
  assert.deepEqual(events, [])
  assert.deepEqual(messages, [])
  second.resolve(failed)
  await savingB
  assert.equal(state.loading.value, false)
  assert.deepEqual(messages, [['rejected', 'error']])
  assert.deepEqual(writes.map(row => row.id), ['a', 'b'])
  state.extraValue.value = { length: 7 }
  state.changeSignMethod()
  await vue.nextTick()
  assert.deepEqual(state.extraValue.value, {})
  assert.equal(state.formData.value.size, undefined)
  assert.equal(state.formData.value.sign, '')
  assert.equal(state.formData.value.url, '')
  state.handleCancel()
  assert.deepEqual(events, [['change', false]])
})

test('manual create locks before nested validation and allows retry after validation fails', async t => {
  const validation = Promise.withResolvers(), writes = []
  const { state, events } = firmware(t, {
    save: async value => { writes.push(value); return ok },
  }, (load, emit) => load('Save/useFirmwareSave').useFirmwareSave({ data: {}, productOptions: [] }, emit))
  state.formRef.value = { validate: () => validation.promise }
  const pending = state.handleOk()
  state.handleCancel()
  assert.equal(state.loading.value, true)
  validation.reject({ errorFields: [{}] })
  await pending
  assert.equal(state.loading.value, false)
  assert.deepEqual(writes, [])
  state.formRef.value = { validate: async () => ({ properties: [{ id: 'key', value: 'v' }] }) }
  await state.handleOk()
  assert.deepEqual(writes[0].properties, [{ id: 'key', value: 'v' }])
  assert.deepEqual(events, [['change', true]])
})

test('application save ignores reupload, product changes, cancel and repeat submission until receipt', async t => {
  const pending = Promise.withResolvers(), writes = [], parses = []
  const { state, events, messages } = firmware(t, {
    parseApplicationFirmware: async data => {
      parses.push(data)
      return { ...ok, result: { metadata: { application: {} } } }
    },
    saveApplicationFirmware: data => { writes.push(data); return writes.length === 1 ? pending.promise : ok },
  }, (load, emit) => load('Application/useApplicationFirmwareSave').useApplicationFirmwareSave(emit))
  state.formData.productId = 'p'
  state.handleFileChange({ url: '/app', signMethod: 'SHA256' })
  await tick()
  const saving = state.handleOk()
  await tick()
  assert.equal(state.submitting.value, true)
  state.handleProductChange()
  state.handleFileChange({ url: '/another' })
  state.handleCancel()
  await state.handleOk()
  assert.equal(parses.length, 1)
  assert.equal(writes.length, 1)
  assert.deepEqual(events, [])
  pending.resolve(failed)
  await saving
  assert.equal(state.submitting.value, false)
  assert.deepEqual(messages, [['rejected', 'error']])
  const retry = state.handleOk()
  state.handleFileChange()
  state.handleCancel()
  await retry
  assert.equal(writes[1].url, '/app')
  assert.equal(state.submitting.value, false)
  assert.deepEqual(events, [['change', true]])
})

test('failed application parse can fall back to manual entry without a sign method', async t => {
  const { state, events } = firmware(t, { parseApplicationFirmware: async () => failed },
    (load, emit) => load('Application/useApplicationFirmwareSave').useApplicationFirmwareSave(emit))
  state.formData.productId = 'p'
  state.handleFileChange({ url: '/app' })
  await tick()
  assert.equal(state.parsing.value, false)
  assert.equal(events[0][0], 'fallback')
  assert.equal(events[0][1].signMethod, undefined)
  assert.equal(events[0][1].url, '/app')
  state.handleCancel()
  assert.deepEqual(events[1], ['change', false])
})

test('both modal templates lock dismissal, editing and uploads during submission', () => {
  function bindings(file) {
    const filename = new URL('../views/device/Firmware/' + file, import.meta.url)
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename: filename.pathname })
    const { bindings } = compileScript(descriptor, { id: 'firmware' })
    const { errors } = compileTemplate({
      filename: filename.pathname, id: 'firmware', source: descriptor.template.content,
      compilerOptions: { bindingMetadata: bindings },
    })
    assert.deepEqual(errors, [])
    const elements = []
    function collect(node) {
      if (node.tag) elements.push(node)
      node.children?.forEach(collect)
    }
    collect(descriptor.template.ast)
    return (tag, prop = 'disabled') => elements.filter(el => el.tag === tag).map(el =>
      el.props.find(p => p.name === 'bind' && p.arg?.content === prop)?.exp?.content)
  }
  for (const [folder, lock] of [['Application', 'submitting'], ['Save', 'loading']]) {
    const values = bindings(folder + '/index.vue')
    assert.deepEqual(values('a-modal', 'closable'), ['!' + lock])
    assert.deepEqual(values('a-modal', 'keyboard'), ['!' + lock])
    assert.deepEqual(values('a-modal', 'cancel-button-props'), ['{ disabled: ' + lock + ' }'])
    assert.deepEqual(values('a-form'), folder === 'Save' ? [lock, lock] : [lock])
    assert.deepEqual(values('I18nTextField'), [lock, lock])
    assert.deepEqual(values('FileUpload'), [folder === 'Save' ? lock : '!formData.productId || submitting'])
    if (folder === 'Save') {
      assert.deepEqual(values('a-button'), [lock, lock])
      assert.deepEqual(values('a-popconfirm'), [lock])
    }
  }
  assert.deepEqual(bindings('Save/FileUpload.vue')('CoreFileUpload'), ['props.disabled || uploading'])
})

test('device queries keep permission params with and without an AbortSignal', async () => {
  const calls = []
  const { queryDetailList } = runtimeModules({
    '@jetlinks-web/core': { request: { post: (...args) => calls.push(args) } },
    '@jetlinks-web-core/api/comm': {},
  }).load('api/firmware.ts')
  const params = { permission: 'save' }, query = { pageIndex: 0 }, { signal } = new AbortController()
  await queryDetailList(query, params)
  await queryDetailList(query, params, { signal })
  assert.deepEqual(calls[0], ['/device-instance/detail/_query', query, { params }])
  assert.deepEqual(calls[1][2].params, params)
  assert.equal(calls[1][2].signal, signal)
})

function selection(t, queryDetailList, props = { type: 'All', data: [], productId: 'product' }) {
  const result = firmware(t, { queryDetailList }, (load, emit) =>
    load('Task/Save/SelectDevices/useFirmwareDeviceSelectionTable').useFirmwareDeviceSelectionTable(props, emit))
  result.state.tableRef.value = { dataSource: page.result.data }
  return result
}

test('All requires a successful current query and nonempty rows even when ProTable retains old results', async t => {
  const pending = Promise.withResolvers(), calls = []
  const responses = [page, pending.promise, failed, new Error('offline'), page]
  const { state, messages } = selection(t, async (...args) => {
    calls.push(args)
    const response = responses.shift()
    if (response instanceof Error) throw response
    return response
  })
  const { signal } = new AbortController()
  assert.equal(await state.onSave(), false)
  await state.tableRequest({}, { signal })
  assert.equal(calls[0][2].signal, signal)
  assert.deepEqual(calls[0][1], { permission: 'save' })
  assert.deepEqual(await state.onSave(), {})
  const query = { terms: [{ column: 'name', value: 'new' }] }
  state.handleSearch(query)
  assert.equal(await state.onSave(), false)
  const request = state.tableRequest(query)
  assert.equal(await state.onSave(), false)
  pending.resolve(page)
  await request
  assert.deepEqual(await state.onSave(), query)
  const businessFailure = state.tableRequest(query)
  assert.equal(await state.onSave(), false)
  assert.deepEqual(await businessFailure, { success: false, result: { data: [], total: 0 } })
  assert.equal(state.loadError.value, true)
  assert.equal(await state.onSave(), false)
  state.handleRetry()
  assert.equal(await state.onSave(), false)
  await assert.rejects(state.tableRequest(query), /offline/)
  assert.equal(state.loadError.value, true)
  assert.equal(await state.onSave(), false)
  await state.tableRequest(query)
  assert.equal(state.loadError.value, false)
  assert.deepEqual(await state.onSave(), query)
  state.tableRef.value.dataSource = []
  assert.equal(await state.onSave(), false)
  assert.equal(messages.at(-1)[1], 'error')
})

test('All invalidates old successes and ignores failures after filters or product change', async t => {
  const props = vue.reactive({ type: 'All', data: [{ column: 'name', value: 'a' }], productId: 'p' })
  const early = Promise.withResolvers(), late = Promise.withResolvers()
  const responses = [page, early.promise, late.promise, page, page]
  const { state } = selection(t, () => responses.shift(), props)
  await state.tableRequest({})
  assert.deepEqual(await state.onSave(), { terms: props.data })
  props.data = [{ column: 'name', value: 'b' }]
  await vue.nextTick()
  assert.equal(await state.onSave(), false)
  const previous = state.tableRequest({})
  props.data = []
  await vue.nextTick()
  early.resolve(page)
  await previous
  assert.equal(await state.onSave(), false)
  const stale = state.tableRequest({})
  await state.tableRequest({})
  late.resolve(failed)
  await stale
  assert.equal(state.loadError.value, false)
  assert.deepEqual(await state.onSave(), {})
  props.productId = 'other'
  await vue.nextTick()
  assert.equal(await state.onSave(), false)
  await state.tableRequest({})
  assert.deepEqual(await state.onSave(), {})
  props.data = [{ column: 'id', termType: 'in', value: ['self-selected'] }]
  await vue.nextTick()
  assert.deepEqual(state.params.value, {})
  assert.equal(await state.onSave(), false)
})

test('canceled queries never enable All or signal a load error', async t => {
  const pending = Promise.withResolvers()
  const { state } = selection(t, () => pending.promise)
  const controller = new AbortController()
  const request = state.tableRequest({}, { signal: controller.signal })
  controller.abort()
  pending.resolve(page)
  await request
  assert.equal(state.loadError.value, false)
  assert.equal(await state.onSave(), false)
  for (const cause of [{ name: 'AbortError' }, { name: 'CanceledError' }, { code: 'ERR_CANCELED' }, new Error('aborted')]) {
    const { state: canceled } = selection(t, async () => { throw cause })
    const context = cause instanceof Error ? { signal: controller.signal } : undefined
    await assert.rejects(canceled.tableRequest({}, context), error => error === cause)
    assert.equal(canceled.loadError.value, false)
    assert.equal(await canceled.onSave(), false)
  }
})

test('Self still confirms explicit IDs independently of the current page', async t => {
  const { state } = selection(t, async () => failed, { type: 'Self', data: [{ column: 'id', value: ['a', 'b'] }] })
  await state.tableRequest({})
  assert.deepEqual(await state.onSave(), ['a', 'b'])
  state.onChange([])
  assert.equal(await state.onSave(), false)
})

function detail(t, props, api) {
  return firmware(t, api, (load, emit) =>
    load('Task/Detail/useFirmwareTaskDetail').useFirmwareTaskDetail(props, emit))
}

test('only an unfiltered final history row can delete the entire upgrade task', async t => {
  for (const [types, deviceId, total, rows, wholeTask] of [
    ['device', 'dev', 100, 1, false],
    ['device', undefined, 1, 1, false],
    ['product', 'dev', undefined, 1, false],
    ['firmware', undefined, 100, 1, false],
    ['product', undefined, 1, 2, false],
    ['product', undefined, 1, 1, true],
    ['firmware', undefined, undefined, 1, true],
  ]) {
    const deleted = [], queries = []
    const { state, events } = detail(t, { types, deviceId, data: { id: 'task', total } }, {
      historyPaginateNot: async query => {
        queries.push(query)
        return { ...ok, result: Array.from({ length: rows }, (_, i) => ({ id: 'row' + i })) }
      },
      deleteHistory: async id => { deleted.push(id); return ok },
    })
    await tick()
    if (deviceId) assert.deepEqual(queries[0].terms[1].terms, [{ column: 'deviceId', value: deviceId }])
    await state.deleteUpgrades('row0')
    assert.deepEqual(deleted, wholeTask ? [] : ['row0'])
    assert.deepEqual(events, wholeTask ? [['delete', 'task']] : [['refresh']])
  }
})

test('switching task or device isolates operation locks, errors and refreshes even when returning to the same task', async t => {
  const props = vue.reactive({ data: { id: 'a' }, types: 'device', deviceId: 'one' })
  const old = Promise.withResolvers(), next = Promise.withResolvers(), current = Promise.withResolvers()
  const operations = [failed, old.promise, next.promise, current.promise]
  const { state, events, messages } = detail(t, props, {
    historyPaginateNot: async () => ({ ...ok, result: [{ id: 'row' }] }),
    deleteHistory: () => operations.shift(),
  })
  await tick()
  await state.deleteUpgrades('row')
  assert.equal(state.failed.value, true)
  const first = state.deleteUpgrades('row')
  assert.equal(state.busy.value, true)
  props.data = { id: 'b' }
  await tick()
  assert.equal(state.failed.value, false)
  assert.equal(state.busy.value, false)
  props.data = { id: 'a' }
  await tick()
  const second = state.deleteUpgrades('row')
  old.reject(new Error('stale'))
  await first
  assert.equal(state.failed.value, false)
  assert.equal(state.busy.value, true)
  props.deviceId = 'two'
  await tick()
  assert.equal(state.busy.value, false)
  const third = state.deleteUpgrades('row')
  next.resolve(ok)
  await second
  assert.equal(state.busy.value, true)
  assert.deepEqual(events, [])
  assert.deepEqual(messages, [['rejected', 'error']])
  current.resolve(ok)
  await third
  assert.equal(state.busy.value, false)
  assert.deepEqual(events, [['refresh']])
})
