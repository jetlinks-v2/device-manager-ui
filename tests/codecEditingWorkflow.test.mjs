import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { transform } from 'esbuild'
import * as vue from 'vue'

const root = new URL('../', import.meta.url)
const tick = () => new Promise(setImmediate)
async function load(file, modules) {
  const { code } = await transform(await readFile(new URL(file, root), 'utf8'), { loader: 'ts', format: 'cjs' })
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, window: { addEventListener() {}, removeEventListener() {} }, require(id) {
    if (id === 'vue') return { ...vue, onMounted: () => {} }
    if (id === 'vue-i18n') return { useI18n: () => ({ t: key => key }) }
    if (id === '@vueuse/core') return { useFullscreen: () => ({ toggle() {} }) }
    if (id === 'lodash-es') return { isBoolean: value => typeof value === 'boolean' }
    const entry = Object.entries(modules).find(([name]) => id.includes(name))
    if (entry) return entry[1]
    throw Error(`Unexpected import ${id}`)
  } })
  return module.exports
}
function dialogs() {
  const opened = []
  return { opened, Modal: { confirm(config) { const instance = { config, update() {}, destroy() { config.afterClose?.() } }; opened.push(instance); return instance } }, message: { success() {}, error() {} } }
}
async function guardModule(ui) {
  return load('views/device/components/useCodecLeaveGuard.ts', { 'ant-design-vue': ui, 'vue-router': { onBeforeRouteLeave() {}, onBeforeRouteUpdate() {} } })
}
async function deviceHarness(overrides = {}, independent = false, onUpdated = () => {}) {
  const ui = dialogs(), requests = []
  const guard = await guardModule(ui)
  const api = {
    queryProtocolDetail: async () => ({ status: 200, result: { routes: [] } }),
    queryTransparentCodecTips: async () => ({ status: 200, result: '' }),
    saveDeviceTransparentCodec: async (...args) => { requests.push(['save', ...args]); return { status: 200 } },
    deleteDeviceTransparentCodec: async (...args) => { requests.push(['delete', ...args]); return { status: 200 } },
    testTransparentDecode: async payload => { requests.push(['debug', payload]); return { status: 200, result: { success: true, outputs: [{ temperature: 25 }] } } },
    ...overrides,
  }
  const { useIotDeviceScriptTransparentCodec } = await load('views/device/list/hooks/useIotDeviceScriptTransparentCodec.ts', {
    'ant-design-vue': ui, useCodecLeaveGuard: guard,
    'iotDeviceDetailReal.service': { iotDeviceDetailRealApi: api },
  })
  const props = vue.reactive({ device: { id: 'device', transport: 'MQTT', protocol: 'protocol' }, productId: 'product',
    codec: { deviceId: independent ? 'device' : undefined, configuration: { script: independent ? 'device-script' : 'product-script' } } })
  const scope = vue.effectScope(), state = scope.run(() => useIotDeviceScriptTransparentCodec(props, onUpdated))
  return { state, scope, ui, requests, props }
}

async function productHarness(overrides = {}, initialCodec, canUpdate = true) {
  const ui = dialogs(), guard = await guardModule(ui)
  let stored = initialCodec === undefined ? { provider: 'jsr223', configuration: { script: 'codec.onUpstream(function(ctx){ctx.sendMessage({temperature:25});});', lang: 'javascript' } } : initialCodec
  const api = { productCode: async () => ({ status: 200, result: structuredClone(stored) }),
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }, { id: 'modbus' }] }),
    queryProductCodeTips: async () => ({ success: true, result: '' }),
    saveProductCode: async (_id, value) => { stored = JSON.parse(JSON.stringify(value)); return { status: 200 } },
    testCode: async () => ({ status: 200, result: { success: true, outputs: [{ temperature: 25 }] } }),
    ...overrides,
  }
  const productCodec = await load('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', { 'api/instance': api })
  const { useProductDataAnalysis } = await load('views/device/Product/Detail/DataAnalysis/useProductDataAnalysis.ts', {
    useCodecLeaveGuard: guard, useProductCodec: productCodec, 'api/instance': api,
    'store/product': { useProductStore: () => ({ current: { id: 'product', transportProtocol: 'MQTT' } }) },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => canUpdate }) }, 'utils/comm': { onlyMessage() {} },
  })
  const scope = vue.effectScope(), state = scope.run(() => useProductDataAnalysis())
  await state.getProductCode()
  return { state, scope, ui }
}

test('product navigation and editors share one provider request and keep every registered codec type', async () => {
  let requests = 0, finish
  const { createProductCodecSupport } = await load('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', {
    'api/instance': { getTransparentCodecSupports: () => { requests++; return new Promise(resolve => { finish = resolve }) } },
  })
  const support = createProductCodecSupport()
  const first = support.load(), concurrent = support.load()
  assert.equal(first, concurrent)
  finish({ status: 200, result: [{ id: 'modbus' }, { id: 'jsr223' }, { id: 'vendor' }, { id: '' }, null] })
  assert.deepEqual((await first).map(item => item.id), ['modbus', 'jsr223', 'vendor'])
  assert.equal(await support.load(), support.providers.value)
  assert.equal(requests, 1)
})

test('a failed provider request can be retried and an empty provider list remains a valid capability result', async () => {
  let fail = true
  const { createProductCodecSupport } = await load('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', {
    'api/instance': { getTransparentCodecSupports: async () => { if (fail) throw Error('offline'); return { status: 200, result: [] } } },
  })
  const support = createProductCodecSupport()
  await assert.rejects(support.load())
  assert.equal(support.failed.value, true)
  fail = false
  assert.deepEqual(await support.load(), [])
  assert.equal(support.failed.value, false)
})

test('a late product codec response cannot replace the current product or an unmounted editor', async () => {
  const pending = []
  const { useProductCodec } = await load('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', {
    'api/instance': { productCode: () => new Promise(resolve => pending.push(resolve)) },
  })
  let id = 'first'
  const scope = vue.effectScope(), state = scope.run(() => useProductCodec(() => id, ''))
  const first = state.getProductCode()
  id = 'second'
  const second = state.getProductCode()
  pending[1]({ status: 200, result: { provider: 'vendor', configuration: { second: true } } })
  await second
  pending[0]({ status: 200, result: { provider: 'jsr223', configuration: { script: 'stale' } } })
  await first
  assert.equal(state.codec.value.provider, 'vendor')
  const final = state.getProductCode()
  scope.stop()
  pending[2]({ status: 200, result: { provider: 'jsr223', configuration: { script: 'unmounted' } } })
  await final
  assert.equal(state.codec.value.provider, 'vendor')
})

test('reloading an empty inherited codec discards JS edits, clears results and keeps simulation input', async () => {
  const { state: s, props, scope, ui } = await deviceHarness()
  props.codec = null; await vue.nextTick()
  s.beginEdit(); s.editorValue.value = 'unsaved'
  s.topic.value = '/report'; s.simulation.value = 'raw'
  s.debug(); await tick()
  assert.ok(s.resultTime.value)
  s.reloadCodec()
  assert.equal(s.readOnly.value, true)
  assert.equal(s.isDirty.value, false)
  assert.equal(s.resultTime.value, '')
  assert.equal(s.resultSuccess.value, undefined)
  assert.equal(s.simulation.value, 'raw')
  assert.equal(s.topic.value, '/report')
  assert.equal(ui.opened.length, 0)
  scope.stop()
})

test('a debug response arriving after reload cannot restore the old result', async () => {
  let finish
  const { state: s, scope } = await deviceHarness({ testTransparentDecode: () => new Promise(resolve => { finish = resolve }) })
  s.topic.value = '/report'; s.simulation.value = 'raw'
  s.debug()
  s.reloadCodec()
  finish({ status: 200, result: { success: true, outputs: [{ old: true }] } }); await tick()
  assert.equal(s.resultTime.value, '')
  assert.equal(s.resultDisplay.value, '')
  assert.equal(s.loading.value, false)
  scope.stop()
})

test('late topic, tips and save responses cannot cross device sessions', async () => {
  const protocolRequests = []
  const tipsRequests = []
  const saveRequests = []
  const { state: s, props, scope } = await deviceHarness({
    queryProtocolDetail: () => new Promise(resolve => protocolRequests.push(resolve)),
    queryTransparentCodecTips: () => new Promise(resolve => tipsRequests.push(resolve)),
    saveDeviceTransparentCodec: () => new Promise(resolve => saveRequests.push(resolve)),
  })
  assert.equal(protocolRequests.length, 1)
  assert.equal(tipsRequests.length, 1)

  props.device = { id: 'device-b', transport: 'TCP', protocol: 'protocol-b' }
  props.productId = 'product-b'
  await vue.nextTick()
  assert.equal(protocolRequests.length, 2)
  assert.equal(tipsRequests.length, 2)

  protocolRequests[1]({ status: 200, result: { routes: [{ topic: '/b' }] } })
  tipsRequests[1]({ status: 200, result: 'tips-b' })
  await tick()
  protocolRequests[0]({ status: 200, result: { routes: [{ topic: '/a' }] } })
  tipsRequests[0]({ status: 200, result: 'tips-a' })
  await tick()
  assert.equal(s.topicOptions.value.length, 1)
  assert.equal(s.topicOptions.value[0].value, '/b')
  assert.equal(s.typescriptTip.typescript, 'tips-b')

  s.beginEdit()
  s.editorValue.value = 'device-b-script'
  const pendingSave = s.saveCodec()
  assert.equal(saveRequests.length, 1)
  props.device = { id: 'device-c', transport: 'TCP', protocol: 'protocol-c' }
  props.productId = 'product-c'
  await vue.nextTick()
  saveRequests[0]({ status: 200 })
  await pendingSave
  assert.equal(s.hasIndependentCodec.value, false)
  assert.equal(s.savingConfig.value, false)
  scope.stop()
})

test('late restore responses cannot replace the current device codec', async () => {
  const deletes = []
  let updates = 0
  const { state: s, props, scope, ui } = await deviceHarness({
    deleteDeviceTransparentCodec: () => new Promise(resolve => deletes.push(resolve)),
  }, true, () => updates++)
  s.resetDeviceCodec()
  const dialog = ui.opened[0]
  dialog.config.onOk(() => {})
  await tick()
  assert.equal(deletes.length, 1)

  props.device = { id: 'device-b', transport: 'MQTT', protocol: 'protocol-b' }
  props.productId = 'product-b'
  deletes[0]({ status: 200 })
  await tick()
  assert.equal(updates, 0)
  assert.equal(s.editorValue.value, 'device-script')
  assert.equal(s.resettingConfig.value, false)
  scope.stop()
})

test('product reload drops unsaved changes without prompting and clears debug results', async () => {
  const { state: s, scope, ui } = await productHarness()
  const original = s.editorValue.value
  assert.equal(s.isDirty.value, false)
  s.editorValue.value += '\n// user edit'
  s.topic.value = '/report'; s.simulation.value = 'raw'
  s.debug(); await tick()
  assert.ok(s.resultTime.value)
  await s.reload()
  assert.equal(ui.opened.length, 0)
  assert.equal(s.editorValue.value, original)
  assert.equal(s.isDirty.value, false)
  assert.equal(s.resultTime.value, '')
  assert.equal(s.simulation.value, 'raw')
  s.editorValue.value += '\n// actual change'
  assert.equal(await s.save(), true)
  assert.equal(s.isDirty.value, false)
  scope.stop()
})

test('product provider switching tracks dirty state and discards back to the saved provider', async () => {
  const { state: s, scope, ui } = await productHarness()
  const original = s.editorValue.value
  await s.changeProvider('modbus')
  assert.equal(s.editorLanguage.value, 'json')
  assert.equal(s.isDirty.value, true)
  const pending = s.changeProvider('jsr223')
  assert.equal(ui.opened.length, 1)
  ui.opened[0].config.onCancel()
  await pending
  assert.equal(s.codec.value.provider, 'jsr223')
  assert.equal(s.editorValue.value, original)
  assert.equal(s.isDirty.value, false)
  scope.stop()
})

test('inherited JS is read-only but can debug without creating an override; clicking Edit alone is clean', async () => {
  const { state: s, requests, scope } = await deviceHarness()
  assert.equal(s.readOnly.value, true)
  assert.equal(await s.saveCodec(), false)
  s.simulation.value = '{"temperature":25}'
  s.topic.value = '/report'
  assert.equal(s.debugDisabled.value, false)
  s.debug(); await tick()
  assert.equal(requests[0][0], 'debug')
  assert.equal(s.resultDisplay.value.includes('25'), true)
  s.beginEdit()
  assert.equal(s.isDirty.value, false)
  assert.equal(await s.confirmLeave(), true)
  assert.equal(requests.some(([action]) => action === 'save'), false)
  scope.stop()
})

test('saving creates an independent device configuration and tracks the submitted snapshot', async () => {
  let finish
  const { state: s, scope } = await deviceHarness({ saveDeviceTransparentCodec: () => new Promise(resolve => { finish = resolve }) })
  s.beginEdit(); s.editorValue.value = 'first edit'
  const pending = s.saveCodec()
  assert.equal(s.savingConfig.value, true)
  s.editorValue.value = 'newer edit'
  finish({ status: 200 }); assert.equal(await pending, true)
  assert.equal(s.hasIndependentCodec.value, true)
  assert.equal(s.editorValue.value, 'newer edit')
  assert.equal(s.isDirty.value, true)
  scope.stop()
})

test('failed device save preserves the draft and clears loading', async () => {
  const { state: s, scope } = await deviceHarness({ saveDeviceTransparentCodec: async () => { throw Error('offline') } })
  s.beginEdit(); s.editorValue.value = 'draft'
  assert.equal(await s.saveCodec(), false)
  assert.equal(s.isDirty.value, true)
  assert.equal(s.hasIndependentCodec.value, false)
  assert.equal(s.savingConfig.value, false)
  scope.stop()
})

test('debug request failure produces a recoverable result and retains the simulation input', async () => {
  const { state: s, scope } = await deviceHarness({ testTransparentDecode: async () => { throw Error('offline') } })
  s.simulation.value = 'raw-message'
  s.topic.value = '/report'
  s.debug(); await tick()
  assert.equal(s.loading.value, false)
  assert.equal(s.resultSuccess.value, false)
  assert.equal(s.resultDisplay.value, 'deviceDetailOptimization.debugRequestFailed')
  assert.equal(s.simulation.value, 'raw-message')
  assert.ok(s.resultTime.value)
  assert.equal(s.debugDisabled.value, false)
  scope.stop()
})

test('refreshing the same device during restore keeps the save lock until deletion completes', async t => {
  const deletion = Promise.withResolvers()
  let updates = 0
  const { state: s, props, scope, ui, requests } = await deviceHarness({
    deleteDeviceTransparentCodec: () => deletion.promise,
  }, true, () => updates++)
  t.after(() => scope.stop())
  s.resetDeviceCodec()
  ui.opened[0].config.onOk(() => {})
  props.device = { ...props.device, name: 'refreshed device' }
  await tick()
  assert.equal(await s.saveCodec(), false)
  deletion.resolve({ status: 200 })
  await tick()
  assert.equal(updates, 1)
  assert.equal(await s.saveCodec(), false)
  assert.deepEqual(requests, [])
})

test('restore re-reads the effective rule once and blocks saves through failure and retry', async t => {
  const pending = Promise.withResolvers()
  let reads = 0
  const api = {
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }] }),
    getDeviceTransparentCodec: async () => {
      if (++reads === 2) return pending.promise
      return { status: 200, result: reads === 1 ? props.codec : { provider: 'custom', configuration: { keep: 42 } } }
    },
  }
  const { state: s, props, scope, requests, ui } = await deviceHarness(api, true, () => page.loadDeviceCodec())
  t.after(() => scope.stop())
  const { useIotDeviceParsingTab } = await load('views/device/list/components/device-detail/useIotDeviceParsingTab.ts', {
    'ant-design-vue': ui, 'api/deviceDetail': { iotDeviceDetailRealApi: api },
    deviceCodecTypes: await load('views/device/components/deviceCodecTypes.ts', {}),
  })
  props.codec.provider = 'jsr223'
  const page = scope.run(() => useIotDeviceParsingTab(props))
  page.scriptCodecRef.value = s
  await tick()
  s.resetDeviceCodec()
  ui.opened[0].config.onOk(() => {})
  await tick()
  assert.equal(reads, 2)
  page.save()
  pending.resolve({ status: 503 })
  await tick()
  page.save()
  assert.deepEqual(requests.map(([action]) => action), ['delete'])
  assert.equal(page.failed.value, true)
  await page.reload()
  assert.equal(reads, 3)
  assert.equal(page.ruleType.value, undefined)
  assert.equal(page.codecState.value.configuration.keep, 42)
  page.save()
  assert.deepEqual(requests.map(([action]) => action), ['delete'])
})

test('restore requires confirmation, discards an unsaved override locally and deletes only a saved override', async () => {
  for (const independent of [false, true]) {
    const { state: s, ui, requests, scope, props } = await deviceHarness({}, independent, () => {
      props.codec = { provider: 'jsr223', configuration: { script: 'product-script' } }
    })
    s.beginEdit(); s.editorValue.value = 'draft'
    s.resetDeviceCodec()
    assert.equal(requests.length, 0)
    assert.equal(s.editorValue.value, 'draft')
    const dialog = ui.opened[0]
    let closed = false
    dialog.config.onOk(() => { closed = true })
    await tick()
    assert.equal(closed, true)
    assert.equal(requests.filter(([action]) => action === 'delete').length, independent ? 1 : 0)
    assert.equal(s.editorValue.value, 'product-script')
    assert.equal(s.readOnly.value, true)
    assert.equal(await s.saveCodec(), false)
    assert.equal(s.isDirty.value, false)
    scope.stop()
  }
})

test('a saved independent configuration opens editable and can be saved without a debug request', async () => {
  const { state: s, requests, scope } = await deviceHarness({}, true)
  assert.equal(s.readOnly.value, false)
  assert.equal(s.isDirty.value, false)
  s.editorValue.value = 'updated'
  assert.equal(await s.saveCodec(), true)
  assert.equal(s.isDirty.value, false)
  assert.equal(requests[0][0], 'save')
  assert.equal(requests[0][3].configuration.script, 'updated')
  scope.stop()
})

test('leave confirmation distinguishes closing, discarding and saving, and stays open after a failed save', async () => {
  const ui = dialogs(), { useCodecLeaveGuard } = await guardModule(ui)
  let dirty = true, saveResult = false, discarded = 0
  const scope = vue.effectScope()
  const guard = scope.run(() => useCodecLeaveGuard({ dirty: () => dirty, busy: () => false,
    save: async () => { if (saveResult) dirty = false; return saveResult }, discard: () => { discarded++; dirty = false } }))
  const closePending = guard.confirmLeave()
  assert.equal(guard.confirmLeave(), closePending, 'concurrent navigation shares one decision')
  ui.opened[0].config.onCancel(() => {}, {})
  assert.equal(await closePending, false)
  assert.equal(discarded, 0)
  const savePending = guard.confirmLeave(), dialog = ui.opened[1]
  let closed = false
  dialog.config.onOk(() => { closed = true }); await tick()
  assert.equal(closed, false)
  saveResult = true
  dialog.config.onOk(() => { closed = true }); await tick()
  assert.equal(await savePending, true)
  assert.equal(closed, true)
  dirty = true
  const discardPending = guard.confirmLeave()
  ui.opened[2].config.onCancel()
  assert.equal(await discardPending, true)
  assert.equal(discarded, 1)
  scope.stop()
})

test('product JS and JSON save without prior debugging and preserve provider/configuration', async () => {
  for (const configuration of [{ script: 'product-script', lang: 'javascript', custom: 1 }, { mapping: { properties: [] } }]) {
    const ui = dialogs(), guard = await guardModule(ui), requests = []
    const api = { productCode: async () => ({ status: 200, result: { provider: configuration.script ? 'jsr223' : 'custom', configuration } }),
      getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'jsr223' }, { id: 'custom' }] }),
      queryProductCodeTips: async () => ({ success: true, result: '' }),
      saveProductCode: async (...args) => { requests.push(args); return { status: 200 } } }
    const productCodec = await load('views/device/Product/Detail/DataAnalysis/useProductCodec.ts', { 'api/instance': api })
    const { useProductDataAnalysis } = await load('views/device/Product/Detail/DataAnalysis/useProductDataAnalysis.ts', {
      useCodecLeaveGuard: guard, useProductCodec: productCodec, 'api/instance': api,
      'store/product': { useProductStore: () => ({ current: { id: 'product' } }) },
      '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => true }) }, 'utils/comm': { onlyMessage() {} },
    })
    const scope = vue.effectScope(), s = scope.run(() => useProductDataAnalysis())
    await s.getProductCode()
    assert.equal(s.isDirty.value, false)
    assert.equal(s.saveDisabled.value, false)
    assert.equal(await s.save(), true)
    assert.equal(requests.length, 1)
    assert.equal(requests[0][1].provider, configuration.script ? 'jsr223' : 'custom')
    assert.deepEqual(JSON.parse(JSON.stringify(requests[0][1].configuration)), configuration)
    if (!configuration.script) {
      s.editorValue.value = 'invalid JSON'
      assert.equal(await s.save(), false)
      assert.equal(requests.length, 1)
      assert.equal(s.isDirty.value, true)
    }
    scope.stop()
  }
})

test('Modbus edits use the same leave confirmation while retaining the mapping provider', async () => {
  const ui = dialogs(), guard = await guardModule(ui), requests = []
  const { useMappingConfiguration } = await load('views/device/Instance/Detail/Parsing/modbus/mapping/useMappingConfiguration.ts', {
    'ant-design-vue': { ...ui, message: { ...ui.message, warning() {} } }, useCodecLeaveGuard: guard,
    'store/instance': { useInstanceStore: () => ({ current: {} }) },
    'store/product': { useProductStore: () => ({ current: {} }) },
    'api/instance': { deviceCode: async () => ({ status: 200, result: null }),
      saveDeviceCode: async (...args) => { requests.push(args); return { status: 200 } } },
  })
  const scope = vue.effectScope()
  const s = scope.run(() => useMappingConfiguration(key => key, { thingId: 'device', productId: 'product' }, {
    doParseRegisterStr: () => ({ slaveId: 1, type: 'HoldingRegisters', address: 0, count: 1 }),
    ZONE_INFO: vue.ref({ HoldingRegisters: { addressing: 'word' } }),
  }, { layoutWordCountForSave: () => 1, layoutLogicalToBackend: () => 'AB', normalizeLayoutToLogical: () => 'AB', layoutWordCountFromRegisterReg: () => 1 },
  { normalizeCodecId: value => value || 'int16' }, { toFiniteNumberOr: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback, autoFillLayout() {} }))
  const { confirmLeave } = scope.run(() => guard.useCodecLeaveGuard({ dirty: () => s.isDirty.value,
    busy: () => s.loading.value || s.saving.value, save: s.saveConfig, discard: s.discardChanges }))
  await s.loadConfig()
  assert.equal(await confirmLeave(), true)
  s.mappings.value.push({ property: 'temperature', registerStr: '3_0' })
  const pending = confirmLeave()
  assert.equal(ui.opened.length, 1)
  ui.opened[0].config.onOk(() => {})
  assert.equal(await pending, true)
  assert.equal(requests[0][2].provider, 'modbus')
  assert.equal(requests[0][2].configuration.mapping.properties[0].property, 'temperature')
  assert.equal(await confirmLeave(), true)
  s.mappings.value[0].property = 'humidity'
  const discard = confirmLeave()
  ui.opened[1].config.onCancel()
  assert.equal(await discard, true)
  assert.equal(s.mappings.value[0].property, 'temperature')
  assert.equal(requests.length, 1)
  scope.stop()
})

test('an empty product chooses an available parser and starts clean', async () => {
  const { state: s, scope } = await productHarness({
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'modbus' }] }),
  }, null)
  assert.equal(s.codec.value.provider, 'modbus')
  assert.equal(s.modbusMode.value, true)
  assert.equal(s.editorValue.value, '{}')
  assert.equal(s.isDirty.value, false)
  assert.equal(s.saveDisabled.value, true, 'wait for the mapping workspace to load')
  scope.stop()
})

test('empty or failed capability queries never invent a parser', async () => {
  for (const getTransparentCodecSupports of [
    async () => ({ status: 200, result: [] }),
    async () => { throw Error('offline') },
  ]) {
    const { state: s, scope } = await productHarness({ getTransparentCodecSupports }, null)
    assert.equal(s.codec.value?.provider, undefined)
    assert.equal(s.codecMenuItems.value.length, 0)
    assert.equal(s.saveDisabled.value, true)
    assert.equal(await s.save(), false)
    assert.equal(s.isDisabled.value, true)
    scope.stop()
  }
})

test('an unavailable saved parser remains readable and cannot save or debug', async () => {
  const { state: s, scope } = await productHarness({
    getTransparentCodecSupports: async () => ({ status: 200, result: [{ id: 'modbus' }] }),
  })
  assert.equal(s.codec.value.provider, 'jsr223')
  assert.match(s.editorValue.value, /onUpstream/)
  assert.equal(s.providerAvailable.value, false)
  assert.equal(s.saveDisabled.value, true)
  assert.equal(s.isDirty.value, false)
  await s.changeProvider('modbus')
  assert.equal(s.modbusMode.value, true)
  scope.stop()
})

test('read-only product users do not mount the editable Modbus workspace', async () => {
  const { state: s, scope } = await productHarness({}, { provider: 'modbus', configuration: { mapping: { properties: [] } } }, false)
  assert.equal(s.modbusMode.value, false)
  assert.equal(await s.save(), false)
  assert.match(s.editorValue.value, /properties/)
  scope.stop()
})

test('product Modbus save accepts the submitted mapping and leaves newer edits dirty', async () => {
  const { state: s, scope } = await productHarness()
  await s.changeProvider('modbus')
  const accepted = { provider: 'modbus', configuration: { mapping: { properties: [{ property: 'temperature' }] } } }
  const editor = vue.reactive({ loading: false, saving: false, failed: false, isDirty: true, acceptedCodec: undefined,
    saveConfig: async () => { editor.acceptedCodec = accepted; return true }, discardChanges() { editor.isDirty = false } })
  s.modbusEditor.value = editor
  assert.equal(await s.save(), true)
  assert.equal(s.codec.value.provider, 'modbus')
  assert.equal(s.isDirty.value, true)
  editor.isDirty = false
  assert.equal(s.isDirty.value, false)
  scope.stop()
})

async function mappingHarness(props, apiOverrides = {}) {
  const requests = []
  const api = {
    productCode: async (...args) => { requests.push(['read-product', ...args]); return { status: 200 } },
    deviceCode: async (...args) => { requests.push(['read-device', ...args]); return { status: 200 } },
    saveProductCode: async (...args) => { requests.push(['save-product', ...args]); return { status: 200 } },
    saveDeviceCode: async (...args) => { requests.push(['save-device', ...args]); return { status: 200 } },
    ...apiOverrides,
  }
  const { useMappingConfiguration } = await load('views/device/Instance/Detail/Parsing/modbus/mapping/useMappingConfiguration.ts', {
    'ant-design-vue': { message: { success() {}, warning() {}, error() {} } },
    'store/instance': { useInstanceStore: () => ({ current: { id: 'other-device', productId: 'other-product', metadata: { properties: [{ id: 'device-property' }] } } }) },
    'store/product': { useProductStore: () => ({ current: { id: 'product', metadata: { properties: [{ id: 'product-property' }] } } }) },
    'api/instance': api,
  })
  const scope = vue.effectScope()
  const state = scope.run(() => useMappingConfiguration(key => key, props, {
    doParseRegisterStr: () => ({ slaveId: 1, type: 'HoldingRegisters', address: 0, count: 1 }),
    ZONE_INFO: vue.ref({ HoldingRegisters: { addressing: 'word' } }),
  }, { layoutWordCountForSave: () => 1, layoutLogicalToBackend: () => 'AB', normalizeLayoutToLogical: () => 'AB', layoutWordCountFromRegisterReg: () => 1 },
  { normalizeCodecId: value => value || 'int16' }, { toFiniteNumberOr: (value, fallback) => value ?? fallback, autoFillLayout() {} }))
  return { state, scope, requests }
}

test('shared Modbus workspace routes product and device configuration to their own scope', async () => {
  for (const target of ['product', 'device']) {
    const { state: s, scope, requests } = await mappingHarness({ target, productId: 'product', thingId: 'device' })
    await s.loadConfig()
    assert.equal(s.metadataProperties.value[0].id, `${target}-property`)
    assert.equal(requests[0][0], `read-${target}`)
    assert.deepEqual(requests[0].slice(1), target === 'product' ? ['product'] : ['product', 'device'])
    s.mappings.value.push({ property: 'temperature', registerStr: '3_0' })
    assert.equal(await s.saveConfig(), true)
    assert.equal(requests[1][0], `save-${target}`)
    const payload = requests[1].at(-1)
    assert.equal(payload.configuration.mapping.thingId, target === 'product' ? 'product' : 'device')
    assert.equal(payload.provider, 'modbus')
    scope.stop()
  }
})

test('a failed Modbus load cannot overwrite stored configuration', async () => {
  const { state: s, scope, requests } = await mappingHarness({ target: 'product', productId: 'product' }, {
    productCode: async () => { throw Error('offline') },
  })
  await s.loadConfig()
  assert.equal(s.failed.value, true)
  assert.equal(s.loading.value, false)
  s.mappings.value.push({ property: 'temperature', registerStr: '3_0' })
  assert.equal(await s.saveConfig(), false)
  assert.equal(requests.length, 0)
  scope.stop()
})

test('Modbus loading ignores late responses after the target changes', async () => {
  let finish
  const props = vue.reactive({ target: 'product', productId: 'first' })
  const { state: s, scope } = await mappingHarness(props, {
    productCode: async id => id === 'first' ? new Promise(resolve => { finish = resolve })
      : { status: 200, result: { provider: 'modbus', configuration: { mapping: { modbusLinkType: 'RTU', properties: [] } } } },
  })
  const pending = s.loadConfig()
  props.productId = 'second'
  await s.loadConfig()
  finish({ status: 200, result: { provider: 'modbus', configuration: { mapping: { modbusLinkType: 'TCP', properties: [] } } } })
  await pending
  assert.equal(s.modbusLinkType.value, 'RTU')
  assert.equal(s.failed.value, false)
  scope.stop()
})

test('Modbus save failure preserves drafts and only the submitted snapshot becomes accepted', async () => {
  let finish, reject = true
  const { state: s, scope } = await mappingHarness({ target: 'product', productId: 'product' }, {
    saveProductCode: async () => { if (reject) throw Error('offline'); return new Promise(resolve => { finish = resolve }) },
  })
  await s.loadConfig()
  s.mappings.value.push({ property: 'temperature', registerStr: '3_0' })
  assert.equal(await s.saveConfig(), false)
  assert.equal(s.isDirty.value, true)
  reject = false
  const pending = s.saveConfig()
  s.mappings.value[0].property = 'humidity'
  finish({ status: 200 })
  assert.equal(await pending, true)
  assert.equal(s.acceptedCodec.value.configuration.mapping.properties[0].property, 'temperature')
  assert.equal(s.isDirty.value, true)
  s.discardChanges()
  assert.equal(s.mappings.value[0].property, 'temperature')
  scope.stop()
})
