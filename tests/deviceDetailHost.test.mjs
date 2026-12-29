import test from 'node:test'
import assert from 'node:assert/strict'
import { h, markRaw, reactive, ref, toValue } from 'vue'
import { flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailComponents, detailHostDependencies, shell, translate } from './helpers/detailComponents.mjs'
import { createDetail } from './iotDeviceDetailP0.test.mjs'

function host(t, options = {}) {
  const agents = [], guards = [], changes = []
  let notify, session
  const pending = Promise.withResolvers()
  const state = reactive({
    $t: translate, device: { id: 'first', name: 'first', productId: 'P' },
    get detailStatus() { return this.device ? 'ready' : 'error' },
    detailContent: undefined, detailContentRef: undefined, primaryActiveTab: 'overview', activeTab: 'overview', deviceUpdatePermission: false,
    thingModelTags: [], tabOptions: [{ key: 'overview', label: 'Overview' }], subTabOptions: [], processingSections: [], overviewRealtimeProperties: [{ id: 'picked' }],
    realtimeProperties: [{ id: 'all' }], activeRuleRows: [], canDeviceAction: () => false,
    todoHandlerOpen: true, handlingTodo: { id: 'todo' }, todoBusyId: 'todo',
    tagEditorOpen: true, savingTags: false, tagsListRef: undefined, tagsExpanded: false,
    ruleInfoOpen: true, activeRuleTodo: { id: 'rule', detail: 'active' },
    ready: options.wait ? pending.promise : Promise.resolve(),
    onDetailContentChanged: id => changes.push(id),
    setPrimaryTab: key => { state.activeTab = key },
  })
  const router = {
    onBeforeRouteLeave: fn => guards.push(fn), onBeforeRouteUpdate: fn => guards.push(fn),
  }
  const f = detailComponents(t, {
    ...detailHostDependencies((props, changed) => {
      notify = changed
      if (options.hook) {
        session = createDetail(t, { ...options.hook, props })
        return session.state
      }
      return state
    }, agent => agents.push(agent), router),
    'vue-router': router,
    '@jetlinks-web-core/components/JlDrawerShell/index.vue': shell('rules'),
    '@jetlinks-web-core/entity-form/ObjectExtensionFields.vue': {
      setup(_, { expose }) { expose({ beforeLeave: () => { changes.push('leave'); return false } }); return () => h('extensions') },
    },
    '@jetlinks-web-core/components/DetailHeader/index.vue': {
      setup(_, { slots, attrs }) {
        return () => h('header', { ...attrs }, ['identifier', 'status', 'meta', 'actions', 'auxiliary']
          .flatMap(k => slots[k]?.({ expanded: true, inline: true }) ?? []))
      },
    },
    '@jetlinks-web-core/components/DetailHeader': { DetailIdentifier: {
      setup(_, { slots, attrs }) { return () => h('identifier', { ...attrs }, slots.after?.()) },
    } },
    '@jetlinks-web-core/components/DetailMetaItem': shell('meta'),
    '@jetlinks-web-core/components/InlineEditSurface': shell('surface'),
    '../../../../../deviceDetailConnection': { useDeviceConnectionHeader: () => ({}) },
    '../../hooks/useIotDeviceMeta': { useIotDeviceMeta: () => ({ statusMeta: () => ({}) }), getIotDeviceTypeIcon: () => '' },
  }, ['IotDeviceDetailHeader'])
  f.mount('views/device/list/components/IotDeviceDetailView.vue', {
    embedded: options.embedded, onMetadataChanged: () => changes.push('metadata'),
  })
  return { ...f, state, guards, agents, changes, pending, notify, session }
}

test('独立宿主在异步等待前绑定唯一助手，切页按需创建接入并保留概览预览和扩展守卫', async t => {
  const f = host(t, { wait: true })
  assert.equal(f.agents.length, 1)
  assert.equal(toValue(f.agents[0].enabled), true)
  assert.equal(f.all('header').length, 0)
  f.pending.resolve()
  await flush()
  assert.equal(f.all('header').length, 1)
  assert.deepEqual(f.all('IotDeviceOverviewTab')[0].props.properties, [{ id: 'picked' }])
  const extension = f.all('extensions')[0]
  let parent = extension.parent
  while (parent && parent.type !== 'header') parent = parent.parent
  assert.equal(parent, f.all('header')[0])
  assert.equal(f.all('IotDeviceAccessDetailTab').length, 0)
  f.all('Tabs')[0].props.onChange('access')
  await flush()
  const access = f.all('IotDeviceAccessDetailTab')[0]
  assert.equal(f.all('extensions')[0], extension)
  assert.deepEqual(access.props.properties, [{ id: 'all' }])
  access.props.onConfigSaved('first')
  assert.equal(f.guards.length, 2)
  assert.equal(await f.guards[0](), false)
  assert.equal(await f.guards[1]({ path: '/1' }, { path: '/1' }), true)
  assert.equal(await f.guards[1]({ path: '/2' }, { path: '/1' }), false)
  assert.deepEqual(f.changes, ['first', 'leave', 'leave'])
  f.state.device = { id: 'second' }
  f.state.activeTab = 'overview'
  await flush()
  assert.equal(f.all('IotDeviceAccessDetailTab').length, 0)
  assert.equal(f.agents.length, 1)
  assert.equal(toValue(f.agents[0].deviceId), 'second')
})

test('网关嵌入复用宿主权限与元数据事件，不接管助手、页面头、抽屉或路由守卫', async t => {
  const f = host(t, { embedded: { deviceId: 'first', panel: 'thing-model', updatePermission: false } })
  f.state.activeTab = 'thing-model'
  await flush()
  assert.deepEqual(f.guards, [])
  assert.equal(toValue(f.agents[0].enabled), false)
  for (const name of ['header', 'Tabs', 'IotTodoHandlerDrawer', 'extensions']) assert.equal(f.all(name).length, 0)
  assert.equal(f.all('index')[0].props['update-permission'], false)
  f.notify()
  assert.deepEqual(f.changes, ['metadata'])
  f.state.device = null
  await flush()
  assert.equal(f.all('a-alert')[0].props.message, 'UnifiedDeviceList.loadFailed')
})

test('自定义详情沿用设备键和刷新事件，默认内容与扩展表单保持卸载', async t => {
  const f = host(t)
  f.state.detailContent = { component: markRaw(shell('custom')), props: device => ({ extra: device.name }) }
  await flush()
  assert.equal(f.all('custom')[0].props.extra, 'first')
  f.all('custom')[0].props.onChanged('first')
  assert.deepEqual(f.changes, ['first'])
  assert.equal(f.all('Tabs').length, 0)
  assert.equal(f.all('extensions').length, 0)
  assert.equal(f.all('IotDeviceOverviewTab').length, 0)
  const first = f.all('custom')[0]
  f.state.device = { id: 'second' }
  await flush()
  assert.notEqual(f.all('custom')[0], first)
  assert.equal(f.all('custom')[0].props['device-id'], 'second')
})

test('头部字段独立编辑，复制真实 ID，产品权限与父设备跳转、完整提示和网关映射刷新均生效', async t => {
  const permission = ref(false), events = []
  const f = host(t, { hook: {
    device: { productId: 'PID', productName: 'Full product', accessProvider: 'plugin_gateway', lastReportAt: 123 },
    parent: { parentDeviceId: ref('parent'), parentDeviceName: ref('Full parent'), openParentDevice: () => events.push('parent') },
    menu: { jumpPage: (...args) => events.push(args) },
    auth: { hasPermission: key => key === 'device/Product:view' && permission.value },
    clipboard: { toClipboard: async id => events.push(id) },
  } })
  await flush()
  const meta = kind => f.all('meta').find(node => node.props.kind === kind)
  assert.ok(meta('description'))
  assert.equal(f.all('DeviceDetailDescription').length, 1)
  assert.equal(f.all('header')[0].props.onEditMeta, undefined)
  assert.equal(f.all('header')[0].props['meta-editable'], undefined)
  for (const [kind, tooltip] of [['product', 'Full product'], ['category', 'Full parent']]) {
    assert.equal(meta(kind).props.tooltip, tooltip)
    assert.ok('merged-tooltip' in meta(kind).props)
  }
  assert.ok(!('merged-tooltip' in meta('id').props))
  assert.equal(meta('report'), undefined)
  assert.equal(f.all('DeviceConnectionStatus')[0].props['last-report-at'], 123)
  await f.all('identifier')[0].props.onCopy()
  const product = f.all('a-button')[0]
  assert.equal(product.props.disabled, true)
  product.props.onClick()
  assert.deepEqual(events, ['A'])
  permission.value = true
  await flush()
  assert.equal(product.props.disabled, false)
  product.props.onClick()
  f.all('a-button')[1].props.onClick()
  assert.deepEqual(events, ['A', ['device/Product/Detail', { params: { id: 'PID' } }], 'parent'])
  const count = f.session.calls.length
  await f.all('DeviceIdMapping')[0].props.onSaved('A')
  assert.equal(f.session.calls[count], 'device')
})

test('标签插槽只接收标签契约，弹层回写原会话且关闭规则时清空当前待办', async t => {
  const f = host(t)
  await flush()
  assert.equal(f.all('DeviceDetailTags').length, 0)
  f.state.thingModelTags = [{ id: 'tag' }]
  await flush()
  const tags = f.all('DeviceDetailTags')[0]
  assert.equal(tags.props.trigger, false)
  assert.equal(tags.props.state.thingModelTags, f.state.thingModelTags)
  assert.equal('device' in tags.props.state, false)
  assert.equal('ruleInfoOpen' in tags.props.state, false)
  tags.props.state.tagsListRef = 'measured'
  assert.equal(f.state.tagsListRef, 'measured')
  f.state.savingTags = true
  await flush()
  assert.equal(tags.props.state.savingTags, true)
  const todo = f.all('IotTodoHandlerDrawer')[0], editor = f.all('IotDeviceTagEditorModal')[0]
  assert.equal(todo.props.busy, true)
  assert.equal(editor.props.saving, true)
  todo.props['onUpdate:open'](false)
  editor.props['onUpdate:open'](false)
  f.all('rules')[0].props['onUpdate:open'](false)
  assert.deepEqual([f.state.todoHandlerOpen, f.state.tagEditorOpen, f.state.ruleInfoOpen, f.state.activeRuleTodo],
    [false, false, false, null])
  f.state.device = { id: 'second' }
  await flush()
  assert.notEqual(f.all('DeviceDetailTags')[0], tags)
})
