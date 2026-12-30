import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const hookPath = 'views/device/list/hooks/useIotDeviceDetailView.ts'
const routing = runtimeModules({ '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' } })
  .load('views/device/list/hooks/useIotDeviceRouting.ts')
const servicePath = 'views/device/list/services/iotDevice.service.ts'

// 四组回归共用真实详情 Hook。组件内沿用 Vue 生命周期，单独执行时由 effectScope 释放侦听与订阅。
export function createDetail(t, {
  id = vue.ref('A'), props = {}, custom = false, properties = [], device = {}, query = {},
  system = vue.reactive({ showThreshold: true }), extensions = [], allowed = () => true,
  store = vue.reactive({ current: {}, setCurrent(value) { this.current = value } }),
  deviceApi = {}, onEmbeddedMetadataChanged, push = () => {}, onlyMessage = () => {},
  EventEmitter = { subscribe() {}, unSubscribe() {} },
  service = {}, api = {}, observeRef, menu = {}, auth = {}, clipboard = {}, parent = {}, routeEntry = {},
} = {}) {
  const calls = [], statusCallbacks = [], propertyCallbacks = [], subscriptions = new Set()
  const route = vue.reactive({ matched: [{ name: 'iot-user-device-list/Detail' }], params: { id }, query, project: 'P', ...routeEntry })
  const detail = {
    productKey: 'p', name: 'current', telemetry: [], rules: [], alarms: [],
    thingModelMetadata: { properties: properties.map(key => ({ id: key, expands: { isKeyMetric: true } })) },
    ...device,
  }
  const iotDeviceService = {
    async getDevice(_project, deviceId) { calls.push('device'); return { ok: true, data: { ...detail, id: deviceId } } },
    async listDeviceCommands() { calls.push('commands'); return { ok: true, data: [] } },
    async getWorkbench() { calls.push('workbench'); return { ok: true, data: { devices: [], todos: [] } } },
    async getDeviceHealthDiagnosis() { calls.push('diagnosis'); return { ok: true, data: { timeline: {}, features: { points: [] } } } },
    ...service,
  }
  const iotDeviceDetailRealApi = {
    async queryDashboard() { return { result: [] } },
    async queryChildDevices() { calls.push('children'); return { result: { total: 2 } } },
    async saveTags(key) { calls.push('save-tags:' + key) },
    async deleteTag(key) { calls.push('delete-tag:' + key) },
    ...api,
  }
  function subscribe(callback, keys) {
    const entry = { callback, keys }
    subscriptions.add(entry)
    return { unsubscribe() { subscriptions.delete(entry) } }
  }
  let refresh
  const lifecycle = vue.getCurrentInstance() ? vue : { ...vue, onMounted() {}, onActivated() {}, onDeactivated() {} }
  const modules = runtimeModules({
    vue: observeRef ? { ...lifecycle, ref(value) {
      const source = vue.ref(value)
      observeRef(source)
      return source
    } } : lifecycle,
    'vue-router': { useRoute: () => route, useRouter: () => ({ push, replace(next) { route.query = next.query } }) },
    '@jetlinks-web-core/store': { useMenuStore: () => menu, useAuthStore: () => auth, useSystemStore: () => system },
    '@jetlinks-web-core/utils/utils': { isNoCommunity: false },
    '@jetlinks-web-core/utils': { EventEmitter, onlyMessage },
    '@jetlinks-web/utils': { EventEmitter, onlyMessage },
    'vue-clipboard3': () => clipboard,
    '@device-manager-ui/api/device': deviceApi,
    './useIotDeviceParentLink': { useIotDeviceParentLink: () => parent },
    './useDeviceLibrary': { useDeviceLibrary: () => ({ devices: vue.ref([]) }) },
    './useIotDataAccessRefresh': { useIotDataAccessRefresh(_project, callback) { refresh = callback } },
    './useIotDeviceRouting': { ...routing, resolveIotProjectId: current => current.project, buildIotDeviceListPath: project => project + '/devices' },
    './useDeviceListProvider': { useDeviceListProvider: () => vue.shallowRef(custom ? { detailContent: {} } : undefined) },
    './useDeviceDetailTabs': { useDeviceDetailTabs: () => vue.ref(extensions) },
    './useDeviceDetailPermissions': { useDeviceDetailPermissions: () => allowed },
    '@device-manager-ui/store/instance': { useInstanceStore: () => store },
    '@device-manager-ui/views/device/shared/standard-model/standardModelMappers': {},
    '../services/iotDevice.service': { iotDeviceService },
    '../services/adapters/iotDeviceApiAdapter': {
      mapApiDevice: value => ({ ...detail, ...value }),
      mapDeviceCommandsFromMetadata: () => [],
    },
    '../services/iotDeviceDetailReal.service': {
      iotDeviceDetailRealApi, formatApiTime: () => '', extractRows: result => result?.data || [],
      subscribeDeviceStatus(_device, callback) { statusCallbacks.push(callback); return subscribe(callback) },
      subscribeDeviceProperties(_device, _product, keys, callback) {
        propertyCallbacks.push(callback)
        return subscribe(callback, keys)
      },
    },
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const hook = modules.load(hookPath)
  const state = scope.run(() => hook.useIotDeviceDetailView(props, onEmbeddedMetadataChanged))
  if (custom) state.detailContentRef.value = { async refresh() { calls.push('content') } }
  return {
    hook, state, calls, route, store, refresh, service: iotDeviceService, api: iotDeviceDetailRealApi,
    dispose: () => scope.stop(), statusCallbacks, propertyCallbacks,
    activeStatus: () => [...subscriptions].filter(item => !item.keys).length,
    activeKeys: () => [...subscriptions].filter(item => item.keys).map(item => [...item.keys]),
  }
}

// 作为其他测试的夹具导入时不重复注册本文件的用例。
if (import.meta.main) {
  test('独立业务详情读取目标设备，离开到接入页后不读取编辑ID', async t => {
    const f = createDetail(t, { id: 'B', routeEntry: { path: '/resources/video/devices/Detail/B', matched: [],
      meta: { deviceList: { menuCode: 'video/devices', path: '/resources/video/devices', type: 'video' } } } })
    await f.state.ready
    assert.equal(f.state.device.value.id, 'B')
    f.route.path = '/resources/video/devices/save/C'
    f.route.params.id = 'C'
    await vue.nextTick()
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(f.state.device.value, null)
  })
  for (const [handler, method, args, busy, idle] of [
    ['onCompleteTodo', 'completeTodo', ['todo', 'done'], 'todoBusyId', ''],
    ['onSnoozeTodo', 'snoozeTodo', ['todo', 'later'], 'todoBusyId', ''],
    ['onExecuteDeviceCommand', 'executeDeviceCommand', ['read', { value: 0 }], 'commandBusy', false],
  ]) {
    const command = busy === 'commandBusy'
    const action = command ? [{ projectId: 'P', deviceId: 'A', commandId: args[0], params: args[1] }] : ['P', ...args]
    const pendingValue = command ? true : 'todo'
    for (const change of ['device', 'project', 'refresh', 'dispose']) {
      test(method + ' ignores completion after ' + change, async t => {
        const request = Promise.withResolvers()
        // 独立详情按设备重建，嵌入详情可在同一实例切换 A → B。
        const props = vue.reactive({ embedded: change === 'device' ? {
          deviceId: 'A', deviceDetail: { id: 'A' }, panel: 'thing-model',
        } : undefined })
        const f = createDetail(t, { props, service: { [method](...input) { assert.deepEqual(input, action); return request.promise } } })
        await f.state.ready
        const pending = f.state[handler](...args)
        assert.equal(f.state[busy].value, pendingValue)
        if (change === 'device') props.embedded = { ...props.embedded, deviceId: 'B', deviceDetail: { id: 'B' } }
        if (change === 'project') f.route.project = 'Q'
        if (change === 'refresh') await f.refresh()
        if (change === 'dispose') f.dispose()
        await new Promise(resolve => setImmediate(resolve))
        const before = f.calls.slice()
        request.resolve({ ok: true, data: { id: 'A' } })
        await pending
        assert.deepEqual(f.calls, before)
        assert.equal(f.state.commandExecution.value, null)
        assert.equal(f.state[busy].value, idle)
      })
    }

    test(method + ' unlocks on error and accepts a retry', async t => {
      const f = createDetail(t)
      await f.state.ready
      f.service[method] = async () => { throw Error('rejected') }
      await assert.rejects(f.state[handler](...args), /rejected/)
      assert.equal(f.state[busy].value, idle)
      f.calls.length = 0
      f.service[method] = async () => ({ ok: true, data: { id: 'accepted' } })
      await f.state[handler](...args)
      assert.deepEqual(f.calls, command ? [] : ['workbench'])
      assert.equal(f.state.commandExecution.value?.id, command ? 'accepted' : undefined)
      assert.equal(f.state[busy].value, idle)
    })

    test(method + ' blocks duplicate submission and an older failure cannot unlock a new operation', async t => {
      const requests = []
      const f = createDetail(t, { service: { [method]() {
        const request = Promise.withResolvers()
        requests.push(request)
        return request.promise
      } } })
      await f.state.ready
      const older = f.state[handler](...args)
      const duplicate = f.state[handler](...args)
      assert.equal(requests.length, 1)
      await duplicate
      await f.refresh()
      const newer = f.state[handler](...args)
      assert.equal(requests.length, 2)
      requests[0].reject(Error('old failure'))
      await assert.rejects(older, /old failure/)
      assert.equal(f.state[busy].value, pendingValue)
      requests[1].resolve({ ok: true, data: { id: 'new' } })
      await newer
      assert.equal(f.state[busy].value, idle)
      if (command) assert.equal(f.state.commandExecution.value.id, 'new')
    })
  }

  test('complete and snooze share a per-todo lock and out-of-order refreshes keep the newer workbench', async t => {
    const f = createDetail(t)
    await f.state.ready
    const first = Promise.withResolvers(), second = Promise.withResolvers()
    const snapshots = [], actions = []
    f.service.completeTodo = (_project, id) => { actions.push(id); return first.promise }
    f.service.snoozeTodo = (_project, id) => { actions.push(id); return second.promise }
    f.service.getWorkbench = () => {
      const snapshot = Promise.withResolvers()
      snapshots.push(snapshot)
      return snapshot.promise
    }
    const older = f.state.onCompleteTodo('first')
    const duplicate = f.state.onSnoozeTodo('first')
    const newer = f.state.onSnoozeTodo('second')
    assert.deepEqual(actions, ['first', 'second'])
    await duplicate
    assert.equal(f.state.todoBusyId.value, 'second')
    first.resolve({ ok: true })
    await vue.nextTick()
    second.resolve({ ok: true })
    await vue.nextTick()
    assert.equal(snapshots.length, 2)
    snapshots[1].resolve({ ok: true, data: { todos: ['new'] } })
    await newer
    assert.equal(f.state.todoBusyId.value, 'first')
    snapshots[0].resolve({ ok: true, data: { todos: ['old'] } })
    await older
    assert.equal(f.state.todoBusyId.value, '')
    assert.deepEqual(f.state.workbench.value.todos, ['new'])
  })

  test('a failed workbench refresh releases the todo lock', async t => {
    const f = createDetail(t)
    await f.state.ready
    f.service.completeTodo = async () => ({ ok: true })
    f.service.getWorkbench = async () => { throw Error('refresh failed') }
    await assert.rejects(f.state.onCompleteTodo('todo'), /refresh failed/)
    assert.equal(f.state.todoBusyId.value, '')
  })

  test('shared service isolates interleaved A and B responses before the page validates identity', async () => {
    const pending = { A: Promise.withResolvers(), B: Promise.withResolvers() }
    const adapter = { getDevice: (_project, id) => pending[id].promise }
    const { iotDeviceService: service } = runtimeModules({
      './adapters/iotDeviceApiAdapter': { createIotDeviceApiAdapter: () => adapter },
    }).load(servicePath)
    const shared = service.subscribeCurrentDevice?.()
    const first = service.getDevice('P', 'A'), second = service.getDevice('Q', 'B')
    pending.B.resolve({ ok: true, data: { id: 'B' } })
    const b = await second
    const writes = [shared?.value?.id]
    pending.A.resolve({ ok: true, data: { id: 'A' } })
    const a = await first
    writes.push(shared?.value?.id)
    assert.deepEqual([a.data.id, b.data.id], ['A', 'B'])
    assert.deepEqual(writes, [undefined, undefined], 'no shared current device may be written')
  })

  test('all service actions preserve adapter context, inputs, results and rejections without subscriptions', async () => {
    const inputs = {
      getWorkbench: [{ projectId: 'P' }], getGroups: ['P', 'area'], getGroupDetail: ['P', 'G'],
      notifyGroupOwners: ['P', 'G'], notifyDeviceOwners: ['P', ['A', 'B']], getHealthList: ['P'],
      getDeviceHealthDiagnosis: ['P', 'A'], copyHealthAdvice: ['P', 'A'], notifyOwner: ['P', 'A'],
      createDevice: [{ projectId: 'P', name: 'A' }], getDevice: ['P', 'A'], listDeviceCommands: ['P', 'A'],
      executeDeviceCommand: [{ projectId: 'P', deviceId: 'A', commandId: 'read', params: { zero: 0 } }],
      setDeviceEnabled: ['P', 'A', false], deleteDevice: ['P', 'A'], runNaturalLanguageFilter: ['P', 'text'],
      diagnoseDevice: ['P', 'A'], acceptTodo: ['P', 'T'], completeTodo: ['P', 'T', 'done'],
      snoozeTodo: ['P', 'T', 'later'], dismissTodo: ['P', 'T'], resetProjectData: ['P'],
    }
    let result
    const adapter = Object.fromEntries(Object.entries(inputs).map(([name, args]) => [name, async function (...actual) {
      assert.equal(this, adapter)
      assert.deepEqual(actual, args)
      if (result instanceof Error) throw result
      return result
    }]))
    const { createIotDeviceService } = runtimeModules({
      './adapters/iotDeviceApiAdapter': { createIotDeviceApiAdapter: () => adapter },
    }).load(servicePath)
    const service = createIotDeviceService(adapter)
    for (const [name, args] of Object.entries(inputs)) {
      const call = service[name]
      for (result of [{ ok: true, data: { devices: [] } }, { ok: false, error: 'denied' }]) {
        assert.equal(await call(...args), result, name)
      }
      result = Error(name)
      await assert.rejects(call(...args), error => error === result)
    }
    assert.deepEqual(Object.keys(service).sort(), Object.keys(inputs).sort())
  })
}
