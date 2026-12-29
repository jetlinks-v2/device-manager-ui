import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function scoped(t, modules, file, create) { const scope = vue.effectScope(); const state = scope.run(() => create(modules.load(file))); t.after(() => scope.stop()); return { state, scope } }

test('child device save locks asynchronous validation and retries mapping with the already-created ID', async t => {
  const validating = deferred(), writes = [], events = []
  let failMapping = true
  const modules = runtimeModules({
    vue: { ...vue, onMounted() {} },
    '../../../../../../store/instance': { useInstanceStore: () => ({ current: { id: 'parent' } }) },
    '../../../../../../api/instance': {
      addDevice: async data => { writes.push(['create', data]); return { success: true, result: { id: 'created' } } },
      saveDeviceMapping: async (id, data) => { writes.push(['mapping', id, data]); return { success: !failMapping } },
    },
  })
  const { state } = scoped(t, modules, 'views/device/Instance/Detail/ChildDevice/SaveChild/useDeviceChildEditor.ts', module => module.useDeviceChildEditor({}, (...args) => events.push(args)))
  state.form.name = 'Child'; state.form.productId = 'product'
  state.formRef.value = { validateFields: () => validating.promise }
  const first = state.save(), second = state.save()
  validating.resolve(); await Promise.all([first, second])
  assert.equal(writes.filter(([type]) => type === 'create').length, 1)
  assert.equal(state.failed.value, true)
  assert.equal(state.saving.value, false)
  assert.deepEqual(events, [])
  failMapping = false
  await state.save()
  assert.equal(writes.filter(([type]) => type === 'create').length, 1)
  assert.equal(writes.at(-1)[2].info[0].deviceId, 'created')
  assert.deepEqual(events, [['closeChildSave', true]])
})

test('tag save keeps 0 and false and awaits every deletion before reporting success', async t => {
  const deletion = deferred(), events = [], saved = []
  const modules = runtimeModules({
    '@device-manager-ui/store/instance': { useInstanceStore: () => ({ current: { id: 'device', tags: [{ key: 'zero', value: 0 }, { key: 'false', value: false }, { key: 'remove', id: 'tag', value: '' }] } }) },
    '@device-manager-ui/api/instance': { saveTags: async (_id, rows) => { saved.push(rows); return { status: 200 } }, delTags: () => deletion.promise },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '@jetlinks-web-core/api/comm': { FileStaticPath: () => '/upload' },
    '@jetlinks-web-core/utils': { getUploadHeaders: () => ({}) },
  })
  const { state } = scoped(t, modules, 'views/device/Instance/Detail/Info/components/Tags/useDeviceInstanceTagEditor.ts', module => module.useDeviceInstanceTagEditor(event => events.push(event)))
  const saving = state.handleOk(); await tick()
  assert.deepEqual(saved[0].map(row => row.value), [0, false])
  assert.deepEqual(events, [])
  assert.equal(state.loading.value, true)
  deletion.resolve({ status: 200 }); await saving
  assert.deepEqual(events, ['save'])
  assert.equal(state.loading.value, false)
})

test('firmware selection transforms version leaves without mutating nested OR or falsy values', () => {
  const { firmwareSelectionTerms, firmwareSelectionResultTerms } = runtimeModules().load('views/device/Firmware/Task/Save/firmwareDeviceSelection.ts')
  const terms = [{ type: 'and', terms: [{ column: 'version', termType: 'eq', value: '1.0' }, { column: 'number', type: 'or', value: 0 }, { column: 'enabled', value: false }] }]
  const previous = JSON.stringify(terms), converted = firmwareSelectionTerms(terms)
  assert.equal(JSON.stringify(terms), previous)
  assert.equal(converted[0].terms[0].column, 'id$dev-firmware')
  assert.equal(converted[0].terms[1].value, 0)
  assert.equal(converted[0].terms[1].type, 'or')
  assert.equal(converted[0].terms[2].value, false)
  assert.deepEqual(firmwareSelectionResultTerms({}, 'All'), [])
  assert.deepEqual(firmwareSelectionResultTerms(['one'], 'Self'), [{ column: 'id', termType: 'in', value: ['one'] }])
})

test('zero-total firmware progress never renders NaN and an empty task cannot query all history', t => {
  const queries = []
  const modules = runtimeModules({
    'ant-design-vue': { theme: { useToken: () => ({ token: vue.ref({ colorPrimary: 'blue', colorWarning: 'orange', colorSuccess: 'green', colorError: 'red' }) }) } },
    '@jetlinks-web-core/utils': { onlyMessage() {} },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: () => true }) },
    '../../../../../api/firmware': { historyPaginateNot: async query => { queries.push(query); return { status: 200, result: [] } } },
  })
  const { state } = scoped(t, modules, 'views/device/Firmware/Task/Detail/useFirmwareTaskDetail.ts', module => module.useFirmwareTaskDetail({ data: { total: 0 }, taskState: [], types: 'product' }, () => {}))
  assert.equal(queries.length, 0)
  assert.ok(!state.progressStyles.value['background-image'].includes('NaN'))
})

test('missing synchronized card location remains empty and coordinates at zero stay available', async t => {
  const modules = runtimeModules({
    'vue-router': { useRoute: () => ({ params: { id: 'card' } }) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({ jumpPage() {} }) },
    '@jetlinks-web/utils': { onlyMessage() {} },
    '../../../../../api/iot-card/cardManagement': { queryDetailById: async () => ({ success: true, result: { id: 'card', platformType: { value: 'onelink' } } }) },
    '@device-manager-ui/api/iot-card/realtimePositioning': { queryLocationById: async () => ({ success: true }), getPositionById: async () => ({ success: true, result: { longitude: 0, latitude: 0, error: false } }) },
    './useIotCardTraffic': { useIotCardTraffic: () => ({}) },
  })
  const { state } = scoped(t, modules, 'views/device/Instance/components/IotCard/useIotCardDetail.ts', module => module.useIotCardDetail({ type: 'card' }))
  await tick()
  assert.deepEqual(state.marks.value, [])
  assert.equal(state.loading.value, false)
  await state.getPositions('card')
  assert.equal(state.marks.value[0].longitude, 0)
  assert.equal(state.marks.value[0].latitude, 0)
})

test('a failed mapping save leaves route confirmation open and does not accept navigation', async t => {
  const dialogs = [], decisions = [], modules = runtimeModules({
    vue: { ...vue, onMounted() {}, onActivated() {}, onDeactivated() {} },
    'vue-router': { onBeforeRouteUpdate: guard => decisions.push(guard), onBeforeRouteLeave: guard => decisions.push(guard) },
    '@jetlinks-web/utils': { getToken: () => 'token', EventEmitter: { subscribe() {}, unSubscribe() {} } },
    'ant-design-vue': { Modal: { confirm: dialog => { dialogs.push(dialog); return { destroy() {} } } } },
  })
  const navigations = []
  scoped(t, modules, 'views/device/Instance/Detail/Child/useChildMappingLeave.ts', module => module.useChildMappingLeave({ $t: key => key, editStatus: vue.ref(true), isToDetail: vue.ref(false) }, async () => false))
  decisions[0]({}, {}, accepted => navigations.push(accepted))
  await assert.rejects(dialogs[0].onOk(), /912481-23/)
  assert.deepEqual(navigations, [])
  dialogs[0].onCancel({ triggerCancel: true })
  assert.deepEqual(navigations, [false])
})
