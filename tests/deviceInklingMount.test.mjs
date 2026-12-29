import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createPinia } from 'pinia'
import { createComponentRenderer, flush, textContent, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailComponents, shell } from './helpers/detailComponents.mjs'

const { h, ref, reactive, KeepAlive } = vue
const ok = result => ({ status: 200, success: true, result })
const device = id => ({ id, accessId: 'access-' + id, accessProvider: 'plugin_gateway' })
const page = (...data) => ok({ data, total: 32 })
const platformId = '2096860670194954240'
const externalId = '00900719925474099312345'

async function mount(t, mode, responses = {}) {
  const active = ref(true), calls = [], changes = [], saved = [], updates = []
  const props = reactive(mode === 'unified' ? { device: device(platformId), canUpdate: true, iconOnly: true } : {})
  const api = {
    commands: () => ok([{ id: 'QueryDevicePage' }]),
    list: query => page({ id: 'A' + query.pageIndex, extra: 'preserved' }),
    bindings: () => ok([]),
    access: () => ok({ channelId: 'channel' }),
    mapping: () => ok({ externalId: 'A0' }),
    patch: () => ok({}),
    detail: () => ok(device(platformId)),
    import: () => ok([{ result: { updated: 1 } }]),
    ...responses,
  }
  async function send(kind, url, data, options) {
    calls.push({ kind, url, data, options })
    return api[kind](data, url)
  }
  const request = {
    get: url => send(url.endsWith('/commands') ? 'commands' : url.endsWith('/access/detail') ? 'access'
      : url.endsWith('/detail') ? 'detail' : 'mapping', url),
    post: (url, data) => send(url.endsWith('/_all') ? 'bindings' : url.endsWith('/import') ? 'import' : 'list', url, data),
    patch: (url, data, options) => send('patch', url, data, options),
  }
  const deps = {
    '@jetlinks-web/core': { request }, '@jetlinks-web/utils': { onlyMessage() {} }, '@jetlinks-web/constants': {},
    '@jetlinks-web-core/utils': {}, '@jetlinks-web-core/utils/ndjson-precision': {}, '@jetlinks-web-core/utils/json': {},
    '@jetlinks-web-core/utils/comm': {}, '@jetlinks-web-core/utils/consts': {},
    './pluginInstall': { createPluginDriverUpload: () => () => {} }, './pluginListQuery': {},
    '../../../../assets': { device: {} }, '../../../../../api/product': {},
    '@jetlinks-web-core/components/ConditionFilter': shell('filter'),
    '@jetlinks-web-core/components/SkeletonText': shell('skeleton'),
    'vue-router': { useRoute: () => ({ params: { id: 'other-route-id' } }) },
  }
  const pinia = createPinia()
  const { load } = detailComponents(t, deps)
  const store = load('store/instance.ts').useInstanceStore(pinia)
  store.setCurrent(device(platformId))
  deps['../../../../../store/instance'] = { useInstanceStore: () => store }
  // 以完整路径分别编译两个 index.vue，避免弹窗和选择器被同名桩替代。
  const compile = path => detailComponents(t, deps).component('views/device/' + path)
  const selector = compile('components/InklingDevice/index.vue')
  // 插件只消费 change，另在选择器边界记录 v-model 写回次数。
  const observedSelector = { setup: (_, { attrs }) => () => h(selector, {
    ...attrs, 'onUpdate:value': value => updates.push(value),
  }), inheritAttrs: false }
  deps['../../components/InklingDevice/index.vue'] = observedSelector
  deps['../../../../../components/InklingDevice/index.vue'] = selector
  const Modal = compile('Instance/Detail/Info/components/InklingModal/index.vue')
  deps['../Info/components/InklingModal/index.vue'] = Modal
  const Entry = compile(mode === 'plugin' ? 'Instance/Import/plugin.vue' : 'Instance/Detail/components/DeviceIdMapping.vue')
  const { renderer, root } = createComponentRenderer()
  let wizard
  const Host = { setup() {
    // 直接观察弹窗的 submit，防止父组件关窗或拒收掩盖子组件自身的停用泄漏。
    if (mode === 'modal') return () => h(Modal, {
      internalId: platformId, accessId: 'access-A', id: 'A0', onSubmit: id => saved.push(id),
    })
    if (mode !== 'plugin') return () => h(Entry, {
      ...props, onSaved: mode === 'header' ? undefined : id => saved.push(id),
    })
    const { useDeviceImportWizard } = load('views/device/Instance/Import/useDeviceImportWizard.ts')
    wizard = useDeviceImportWizard({ initialProductId: '', autoAdvanceInitialProduct: false }, () => {})
    return () => wizard.steps.value === 2 && wizard.visible.value ? h(Entry, {
      accessId: wizard.productDetail.value.accessId,
      onChange(rows) { changes.push(rows); wizard.pluginChange(rows) },
    }) : null
  } }
  const app = renderer.createApp(() => h(KeepAlive, null, () => active.value ? h(Host) : null))
  app.config.globalProperties.$t = key => key
  for (const name of ['a-button', 'a-tooltip', 'a-modal', 'a-checkbox', 'a-spin', 'a-pagination',
    'a-descriptions', 'a-descriptions-item', 'AIcon', 'j-scrollbar', 'j-ellipsis', 'j-empty']) app.component(name, shell(name))
  app.component('a-alert', { setup: (_, { slots }) => () => h('alert', slots.action?.()) })
  app.mount(root)
  t.after(() => app.unmount())
  const byType = type => walk(root, node => node.type === type)
  const byClass = cls => walk(root, node => node.props.class?.split(' ').includes(cls))
  const row = id => byClass('device-list-item').find(node => textContent(node).includes('(' + id + ')'))
  const modal = () => byType('a-modal')[0]?.props
  const open = async () => { byClass('device-id-mapping__trigger')[0].props.onClick(); await flush() }
  const enter = async product => {
    wizard.productChange(product)
    wizard.next()
    wizard.typeChange('plugin')
    wizard.next()
    await flush()
  }
  const turn = async (number, size = 10) => { byType('a-pagination')[0].props.onChange(number, size); await flush() }
  if (mode === 'plugin') await enter(device('A'))
  else await flush()
  return { active, props, store, api, wizard, enter, changes, updates, saved, byType, byClass, row, modal, open, turn,
    calls: kind => calls.filter(call => call.kind === kind) }
}

test('plugin retry preserves the off-page row when A0 is deselected after selecting A0 and A1', async t => {
  const e = await mount(t, 'plugin')
  e.row('A0').props.onClick()
  await e.turn(2)
  e.row('A1').props.onClick()
  assert.deepEqual(e.changes.at(-1).map(row => row.id), ['A0', 'A1'])
  e.api.list = () => ({ success: false, message: 'offline' })
  await e.turn(3)
  e.api.list = query => page({ id: 'A' + query.pageIndex })
  e.byType('a-button')[0].props.onClick()
  await flush()
  assert.equal(e.byType('a-pagination')[0].props.current, 1)
  e.row('A0').props.onClick()
  assert.deepEqual(e.changes.at(-1), [{ id: 'A1', extra: 'preserved' }])
  await e.turn(2)
  assert.match(e.row('A1').props.class, /active/)
  assert.deepEqual(e.changes.at(-1), [{ id: 'A1' }])
})

test('retry refreshes selected full rows in selection order without writing identical IDs back', async t => {
  const e = await mount(t, 'plugin', { list: query => page({ id: 'A' + query.pageIndex, rev: 1 }) })
  e.row('A0').props.onClick()
  await e.turn(2)
  e.row('A1').props.onClick()
  e.api.list = () => ({ success: false, message: 'offline' })
  await e.turn(3)
  const latest = { id: 'A0', rev: 2, name: '新版', extra: { code: '002' } }
  e.api.list = () => page(latest)
  e.byType('a-button')[0].props.onClick()
  await flush()
  assert.match(e.row('A0').props.class, /active/)
  const expected = [latest, { id: 'A1', rev: 1 }]
  assert.deepEqual(e.updates, [['A0'], ['A0', 'A1']])
  await e.wizard.save()
  assert.deepEqual(e.calls('import')[0].data, expected)
  assert.deepEqual(e.changes.at(-1), expected)
})

test('an explicit binding failure with HTTP 200 rejects the entire page and allows a safe retry', async t => {
  const e = await mount(t, 'plugin', { bindings: () => ({ status: 200, success: false, message: 'binding rejected' }) })
  assert.equal(e.byClass('device-list-item').length, 0)
  assert.equal(e.byType('alert')[0].props.message, 'binding rejected')
  assert.equal(e.byType('a-pagination')[0].props.total, 0)
  e.api.bindings = () => ok([{ externalId: 'A0' }])
  e.byType('a-button')[0].props.onClick()
  await flush()
  assert.equal(e.byType('alert').length, 0)
  assert.match(e.row('A0').props.class, /disabled/)
  e.row('A0').props.onClick()
  await e.wizard.save()
  assert.deepEqual(e.calls('import'), [])
})

test('KeepAlive deactivation discards the pending mapping submit and closes the editor', async t => {
  const write = Promise.withResolvers()
  const e = await mount(t, 'unified', { patch: () => write.promise })
  await e.open()
  e.modal().onOk()
  assert.equal(e.calls('patch').length, 1)
  e.active.value = false
  await flush()
  write.resolve(ok({}))
  await flush()
  e.active.value = true
  await flush()
  assert.deepEqual(e.saved, [])
  assert.equal(e.modal(), undefined)
})

for (const back of [false, true]) {
  test('legacy refresh rejects a late A after ' + (back ? 'A → B → A' : 'A → B'), async t => {
    const detail = Promise.withResolvers()
    const e = await mount(t, 'info', { detail: () => detail.promise })
    await e.open()
    e.modal().onOk()
    await flush()
    assert.equal(e.calls('detail').length, 1)
    e.store.setCurrent(device('B'))
    if (back) e.store.setCurrent({ ...device(platformId), name: 'fresh' })
    await flush()
    const current = e.store.current
    detail.resolve(ok({ ...device(platformId), name: 'stale' }))
    await flush()
    assert.equal(e.store.current, current)
    assert.equal(e.store.detail, current)
    assert.deepEqual(e.saved, [])
  })
}

test('missing QueryDevicePage keeps an unpaged device list with the original access ID', async t => {
  const e = await mount(t, 'plugin', { commands: () => ({ status: 200, result: [{ id: 'Other' }] }) })
  assert.equal(e.calls('commands').length, 1)
  assert.equal(e.calls('list')[0].url, '/gateway/device/access-A/command/QueryDevicePage')
  assert.deepEqual(e.calls('bindings')[0].data, ['A0'])
  assert.equal(e.calls('bindings')[0].url, '/plugin/mapping/device/access-A/_all')
  assert.ok(e.row('A0'))
  assert.equal(e.byType('a-pagination').length, 0)
})

test('page size survives search reset and a late search cannot replace the newest page', async t => {
  const e = await mount(t, 'plugin')
  await e.turn(2, 20)
  assert.deepEqual(e.calls('list').at(-1).data, { pageIndex: 1, pageSize: 20, terms: [] })
  const first = Promise.withResolvers()
  e.api.list = query => query.terms[0].value === 'old' ? first.promise : page({ id: 'latest' })
  const search = e.byType('filter')[0].props.onSearch
  search({ terms: [{ value: 'old' }] })
  search({ terms: [{ value: 'new' }] })
  await flush()
  assert.deepEqual(e.calls('list').at(-1).data, { pageIndex: 0, pageSize: 20, terms: [{ value: 'new' }] })
  assert.ok(e.row('latest'))
  first.resolve(page({ id: 'old' }))
  await flush()
  assert.ok(e.row('latest'))
  assert.equal(e.row('old'), undefined)
  assert.equal(e.calls('commands').length, 1)
})

test('empty page skips bindings, failed bindings reject both stale and new rows, retry reads fresh state', async t => {
  const e = await mount(t, 'plugin', { bindings: () => ok([{ externalId: 'A0' }]) })
  assert.match(e.row('A0').props.class, /disabled/)
  e.api.bindings = () => ({ success: false, message: 'bindings failed' })
  await e.turn(2)
  assert.equal(e.byClass('device-list-item').length, 0)
  assert.equal(e.byType('alert')[0].props.message, 'bindings failed')
  assert.equal(e.byType('a-pagination')[0].props.total, 0)
  e.api.bindings = () => ({ status: 200, result: [] })
  e.byType('a-button')[0].props.onClick()
  await flush()
  assert.doesNotMatch(e.row('A0').props.class, /disabled/)
  assert.equal(e.byType('alert').length, 0)
  e.api.list = () => ok({ data: [], total: 0 })
  await e.turn(2)
  assert.equal(e.byType('j-empty').length, 1)
  assert.equal(e.calls('bindings').length, 3)
})

test('page-local check all excludes both disabled kinds, preserves other pages and prunes newly bound rows', async t => {
  const e = await mount(t, 'plugin', {
    list: query => query.pageIndex ? page({ id: 'A1' }, { id: 'A2' })
      : page({ id: 'A0', name: 'Name' }, { id: 'blocked', disabled: true }, { id: 'bound' }),
    bindings: ids => ok(ids.includes('bound') ? [{ externalId: 'bound' }] : []),
  })
  const check = async checked => { e.byType('a-checkbox')[0].props.onChange({ target: { checked } }); await flush() }
  assert.equal(e.byClass('title-name').length, 3)
  assert.equal(e.byClass('title-id').length, 3)
  assert.equal(e.byType('j-ellipsis').length, 6)
  for (const id of ['blocked', 'bound']) {
    const item = e.row(id)
    assert.match(item.props.class, /disabled/)
    assert.equal(item.parent.props.title, id === 'bound' ? 'InklingDevice.index.743184-1' : undefined)
    item.props.onClick()
  }
  assert.deepEqual(e.changes, [])
  await check(true)
  assert.deepEqual(e.changes.at(-1), [{ id: 'A0', name: 'Name' }])
  assert.equal(e.byType('a-checkbox')[0].props.checked, true)
  await e.turn(2)
  await check(true)
  assert.deepEqual(e.changes.at(-1).map(item => item.id), ['A0', 'A1', 'A2'])
  await check(false)
  assert.deepEqual(e.changes.at(-1).map(item => item.id), ['A0'])
  e.api.bindings = () => ok([{ externalId: 'A0' }, { externalId: 'bound' }])
  await e.turn(1)
  assert.deepEqual(e.changes.at(-1), [])
  assert.doesNotMatch(e.row('A0').props.class, /active/)
  assert.equal(e.byType('a-checkbox')[0].props.checked, false)
  await e.wizard.save()
  assert.equal(e.calls('import').length, 0)
})

test('KeepAlive resumes plugin selection, remount and product switches isolate wizard payloads', async t => {
  const e = await mount(t, 'plugin')
  e.row('A0').props.onClick()
  await e.turn(2)
  e.row('A1').props.onClick()
  e.active.value = false
  await flush()
  e.active.value = true
  await flush()
  assert.equal(e.calls('commands').length, 2)
  e.row('A0').props.onClick()
  assert.deepEqual(e.changes.at(-1), [{ id: 'A1', extra: 'preserved' }])
  for (const product of [device('A'), { ...device('B'), accessId: 'access-A' }, device('B')]) {
    e.wizard.prev()
    await flush()
    e.wizard.prev()
    await e.enter(product)
    assert.doesNotMatch(e.row('A0').props.class, /active/)
    await e.wizard.save()
    assert.equal(e.calls('import').length, 0)
    e.row('A0').props.onClick()
  }
  assert.equal(e.calls('commands').at(-1).url, '/gateway/device/access-B/commands')
  await e.wizard.save()
  await flush()
  assert.equal(e.calls('import')[0].url, '/device/instance/plugin/B/import')
  assert.deepEqual(e.calls('import')[0].data, [{ id: 'A0', extra: 'preserved' }])
  assert.equal(e.wizard.count.value, 1)
  assert.equal(e.byClass('inkling-device').length, 0)
})

test('leaving the plugin step or deactivating during metadata prevents a late list request', async t => {
  const first = Promise.withResolvers(), second = Promise.withResolvers()
  const e = await mount(t, 'plugin', { commands: () => first.promise })
  e.active.value = false
  await flush()
  first.resolve(ok([]))
  await flush()
  assert.equal(e.calls('list').length, 0)
  e.api.commands = () => second.promise
  e.active.value = true
  await flush()
  e.wizard.prev()
  await flush()
  second.resolve(ok([]))
  await flush()
  assert.equal(e.calls('list').length, 0)
  assert.equal(e.calls('commands').length, 2)
})

test('unified single selection retains mapped IDs across pages and retries one raw text PATCH per confirmation', async t => {
  const write = Promise.withResolvers()
  const e = await mount(t, 'unified', {
    mapping: () => ok({ externalId: 'bound' }),
    list: query => query.pageIndex ? page({ id: 'bound' }) : page({ id: externalId }),
    bindings: ids => ok(ids.includes('bound') ? [{ externalId: 'bound' }] : []),
    patch: () => write.promise,
  })
  await e.open()
  assert.equal(e.calls('access').at(-1).url, '/device/instance/' + platformId + '/access/detail')
  const identity = () => e.byClass('device-mapping-identity__value').map(textContent)
  assert.deepEqual(identity(), [platformId, 'bound'])
  assert.equal(e.byType('a-checkbox').length, 0)
  await e.turn(2)
  const bound = e.row('bound')
  assert.match(bound.props.class, /active/)
  assert.match(bound.props.class, /disabled/)
  assert.equal(bound.parent.props.title, 'InklingDevice.index.743184-1')
  assert.equal(walk(bound, node => node.type === 'AIcon').length, 0)
  await e.turn(1)
  e.row(externalId).props.onClick()
  await flush()
  assert.deepEqual(identity(), [platformId, externalId])
  await e.turn(2)
  e.row('bound').props.onClick()
  await flush()
  assert.deepEqual(identity(), [platformId, externalId])
  e.modal().onOk()
  e.modal().onOk()
  await flush()
  assert.equal(e.modal().confirmLoading, true)
  assert.deepEqual(e.calls('patch'), [{ kind: 'patch', url: '/plugin/mapping/device/access-' + platformId + '/' + platformId,
    data: externalId, options: { headers: { 'Content-Type': 'text/plain' } } }])
  write.resolve({ success: false })
  await flush()
  assert.deepEqual(identity(), [platformId, externalId])
  assert.equal(e.modal().confirmLoading, false)
  assert.equal(e.byType('alert')[0].props.message, 'ThingModelEditor.saveFailed')
  assert.deepEqual(e.saved, [])
  e.api.patch = () => ok({})
  e.api.mapping = () => ok({ externalId: 'server' })
  e.modal().onOk()
  await flush()
  assert.equal(e.calls('patch').length, 2)
  assert.equal(e.calls('detail').length, 0)
  assert.deepEqual(e.saved, [platformId])
  assert.equal(e.modal(), undefined)
  await e.open()
  assert.deepEqual(identity(), [platformId, 'server'])
})

test('an item disabled by the provider keeps its selected check but cannot replace another choice', async t => {
  const e = await mount(t, 'unified', { list: () => page({ id: 'A0', disabled: true }, { id: 'next' }) })
  await e.open()
  const item = e.row('A0')
  assert.match(item.props.class, /disabled/)
  assert.match(item.props.class, /active/)
  assert.equal(item.parent.props.title, undefined)
  assert.equal(walk(item, node => node.props.type === 'CheckOutlined').length, 1)
  e.row('next').props.onClick()
  await flush()
  item.props.onClick()
  await flush()
  assert.equal(textContent(e.byClass('device-mapping-identity__value')[1]), 'next')
})

for (const mode of ['header', 'info']) {
  test(mode + ' uses legacy instance refresh and only Info consumes saved', async t => {
    const e = await mount(t, mode, {
      mapping: () => ok(undefined), detail: () => ok({ ...device(platformId), name: 'refreshed' }),
    })
    await e.open()
    assert.equal(e.modal()['ok-button-props'].disabled, true)
    e.row('A0').props.onClick()
    await flush()
    assert.equal(e.modal()['ok-button-props'].disabled, false)
    e.modal().onOk()
    await flush()
    assert.equal(e.calls('detail')[0].url, '/device-instance/' + platformId + '/detail')
    assert.equal(e.store.current.name, 'refreshed')
    assert.equal(e.store.detail, e.store.current)
    assert.deepEqual(e.saved, mode === 'info' ? [platformId] : [])
    assert.equal(e.calls('mapping').length, 3)
  })
}

for (const action of ['cancel', 'deactivate', 'device', 'permission']) {
  test(action + ' invalidates old receipts without closing or unlocking a reopened editor', async t => {
    const old = Promise.withResolvers(), next = Promise.withResolvers()
    const e = await mount(t, 'unified', { patch: () => old.promise, list: () => page({ id: 'A0' }, { id: 'draft' }) })
    await e.open()
    e.row('draft').props.onClick()
    e.modal().onOk()
    if (action === 'cancel') e.modal().onCancel()
    if (action === 'deactivate') e.active.value = false
    if (action === 'device') e.props.device = device('B')
    if (action === 'permission') e.props.canUpdate = false
    await flush()
    e.active.value = true
    e.props.canUpdate = true
    e.props.device = device(platformId)
    await flush()
    assert.equal(e.modal(), undefined)
    e.api.patch = () => next.promise
    await e.open()
    assert.equal(textContent(e.byClass('device-mapping-identity__value')[1]), 'A0')
    e.modal().onOk()
    await flush()
    if (action === 'cancel') old.reject(new Error('late failure'))
    else old.resolve(ok({}))
    await flush()
    assert.deepEqual(e.saved, [])
    assert.equal(e.modal().confirmLoading, true)
    assert.equal(e.byType('alert').length, 0)
    e.modal().onOk()
    assert.equal(e.calls('patch').length, 2)
    next.resolve(ok({}))
    await flush()
    assert.deepEqual(e.saved, [platformId])
  })
}

test('permission restoration and KeepAlive cannot replay pending open intents', async t => {
  const e = await mount(t, 'unified')
  assert.equal(e.calls('mapping').length, 1)
  for (const key of ['permission', 'deactivate']) {
    const pending = Promise.withResolvers()
    e.api.mapping = () => pending.promise
    await e.open()
    if (key === 'permission') e.props.canUpdate = false
    else e.active.value = false
    await flush()
    e.api.mapping = () => ok({})
    e.props.canUpdate = true
    e.active.value = true
    await flush()
    pending.resolve(ok({ externalId: 'stale' }))
    await flush()
    assert.equal(e.modal(), undefined)
  }
  assert.equal(e.calls('mapping').length, 4)
  assert.equal(e.byClass('device-id-mapping__trigger')[0].props['data-state'], 'unmapped')
})

test('KeepAlive drops a pending legacy refresh before Store mutation, even after reactivation', async t => {
  const pending = Promise.withResolvers()
  const e = await mount(t, 'info', { detail: () => pending.promise })
  await e.open()
  e.modal().onOk()
  await flush()
  const original = e.store.current
  assert.equal(e.calls('detail').length, 1)
  e.active.value = false
  await flush()
  e.active.value = true
  await flush()
  pending.resolve(ok({ ...device(platformId), name: 'late' }))
  await flush()
  assert.equal(e.store.current, original)
  assert.equal(e.store.detail, original)
  assert.deepEqual(e.saved, [])
  assert.equal(e.modal(), undefined)
})

test('cached modal itself suppresses old submit and retains its next lock without relying on parent unmount', async t => {
  const first = Promise.withResolvers(), next = Promise.withResolvers()
  const e = await mount(t, 'modal', {
    patch: () => first.promise, list: () => page({ id: 'A0' }, { id: 'draft' }),
  })
  e.row('draft').props.onClick()
  e.modal().onOk()
  e.active.value = false
  await flush()
  e.active.value = true
  await flush()
  assert.equal(textContent(e.byClass('device-mapping-identity__value')[1]), 'A0')
  assert.equal(e.modal().confirmLoading, false)
  e.api.patch = () => next.promise
  e.modal().onOk()
  first.resolve(ok({}))
  await flush()
  assert.deepEqual(e.saved, [])
  assert.equal(e.modal().confirmLoading, true)
  next.resolve(ok({}))
  await flush()
  assert.deepEqual(e.saved, ['A0'])
})

test('legacy detail failure leaves current intact and successful mapping still notifies Info', async t => {
  const e = await mount(t, 'info', { detail: () => { throw new Error('offline') } })
  const original = e.store.current
  await e.open()
  e.modal().onOk()
  await flush()
  assert.equal(e.store.current, original)
  assert.deepEqual(e.saved, [platformId])
  assert.equal(e.calls('patch').length, 1)
  assert.equal(e.calls('mapping').length, 3)
})
