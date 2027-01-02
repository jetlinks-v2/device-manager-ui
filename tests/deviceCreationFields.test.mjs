import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

function creation(t, code) {
  const route = vue.reactive({ path: '/devices', fullPath: '/devices', params: {}, query: {} })
  const context = { currentRoute: { ...route }, menus: [{ code }], findCurrentMenu: id => context.menus.find(item => item.code === id) }
  const state = vue.reactive({ open: true, visible: true, allowed: true, product: undefined, mode: 'local' })
  const form = vue.reactive({ name: '', i18nMessages: {}, id: 'manual-id', describe: 'manual-description' })
  const providers = new Map()
  const target = { isConnected: true }
  const { load } = runtimeModules({
    vue,
    'vue-router': { useRoute: () => route },
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh') }) },
    '@jetlinks-web-core/store': {
      useUserStore: () => ({ userInfo: { id: 'user' }, isCurrentSession: () => true }),
      useOrganizationScopeStore: () => ({ revision: 1 }),
    },
    '@jetlinks-web-core/utils/project-runtime': { getProjectCodeFromLocation: () => 'project' },
    '@jetlinks-web-core/store/auth': { useAuthStore: () => ({
      hasPermission: permission => state.allowed && permission === code + ':add',
    }) },
    './homeAgentRegistry': { homeAgentCapabilityRegistry: { register(value, scope) {
      providers.set(scope, value)
      return () => providers.delete(scope)
    } } },
    // Only stub wire compilation. Run the shared scope watcher and confirmation callbacks.
    './clientToolApi': {
      defineClientTool: spec => spec,
      clientToolOutput: { stateChange: options => options },
      clientToolResult: { failure: value => ({ ...value, success: false }), success: data => ({ data, success: true }) },
    },
  })
  const { useDeviceCreationFields } = load('agentCapabilities/deviceGuidance/useDeviceCreationFields.ts')
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp({ setup() {
    useDeviceCreationFields(code, {
      open: () => state.open, visible: () => state.visible,
      product: () => state.product, mode: () => state.mode, form,
      confirmationTarget: () => target,
    })
    return () => vue.h('div')
  } })
  app.mount(root)
  t.after(() => app.unmount())
  return {
    state, route, context, form, target,
    fields: () => providers.get('page')?.getPageFields(context) ?? [],
    tool: () => providers.get('home')?.getClientTools(context)[0],
  }
}

test('legacy device creation exposes only the two visible field definitions and rechecks add permission', t => {
  const { state, fields, route, context } = creation(t, 'device/Instance')
  assert.deepEqual(fields(), [
    { section: 'Save.index.902471-1', name: 'Save.index.902471-6', required: true, description: 'Save.index.902471-3' },
    { section: 'Save.index.902471-1', name: 'Save.index.902471-9', required: true, description: 'Save.index.902471-10' },
  ])
  state.allowed = false
  assert.deepEqual(fields(), [])
  state.allowed = true
  context.findCurrentMenu = () => undefined
  assert.deepEqual(fields(), [])
  context.findCurrentMenu = () => context.menus[0]
  route.path = '/other'
  assert.deepEqual(fields(), [])
})

test('unified creation omits controls outside the active product form and never registers other menus', t => {
  for (const menu of ['iot-user-device-list', 'iot-user/device/list']) {
    const { state, fields } = creation(t, menu)
    assert.deepEqual(fields().map(item => item.name), ['IotDeviceList.basicFields.label.name'])
    state.visible = false
    assert.deepEqual(fields(), [])
  }
  assert.deepEqual(creation(t, 'iot-user-edge-node-list').fields(), [])
})

const product = { id: 'p1', name: 'Pump' }
const proposal = { name: 'West pump' }

test('a selected product allows one confirmed local name change without saving or changing other fields', t => {
  const { state, tool, context, form } = creation(t, 'device/Instance')
  assert.equal(tool(), undefined)
  state.product = product
  const action = tool()
  const call = { id: 'first' }
  const prepared = action.prepare(proposal, context, call)
  assert.match(prepared.confirmation.content, /Pump/)
  assert.doesNotMatch(prepared.confirmation.content, /manual-id|manual-description/)
  assert.equal(form.name, '')
  assert.deepEqual(action.execute(prepared.arguments, context, call).data, { status: 'prefilled', fields: ['name'], saved: false })
  assert.equal(form.name, proposal.name)
  assert.equal(form.id, 'manual-id')
  assert.equal(form.describe, 'manual-description')
  assert.deepEqual(form.i18nMessages, {})
  assert.equal(action.execute(proposal, context, call).success, false)
})

test('new-device confirmation cannot outlive product, creation mode, form, permission or menu changes', t => {
  const { state, tool, context, form } = creation(t, 'iot-user/device/list')
  state.product = product
  for (const [key, alternate] of Object.entries({
    product: { id: 'p2', name: 'Pump' }, mode: 'cloud', visible: false, open: false, allowed: false,
  })) {
    const action = tool(), call = { id: key }, initial = state[key]
    assert.ok(action.prepare(proposal, context, call).confirmation)
    state[key] = alternate
    state[key] = initial
    assert.equal(action.execute(proposal, context, call).success, false)
  }
  const action = tool(), call = { id: 'menu' }
  assert.ok(action.prepare(proposal, context, call).confirmation)
  context.findCurrentMenu = () => undefined
  assert.equal(action.execute(proposal, context, call).success, false)
  assert.equal(form.name, '')
})

test('product defaults, clearing and translated name edits take precedence over prefill', t => {
  const { state, tool, context, form } = creation(t, 'iot-user-device-list')
  state.product = product
  state.visible = false
  form.name = product.name
  state.visible = true
  assert.equal(tool().prepare(proposal, context, { id: 'default' }).success, false)
  form.name = ''
  assert.equal(tool().prepare(proposal, context, { id: 'clear' }).success, false)
  state.open = false
  state.open = true
  const action = tool(), call = { id: 'translation' }
  assert.ok(action.prepare(proposal, context, call).confirmation)
  form.i18nMessages.name = { ja: 'ポンプ' }
  form.i18nMessages.name = {}
  assert.equal(action.execute(proposal, context, call).success, false)
  assert.equal(form.name, '')
})

test('an erased input remains a manual edit after returning to the same device form', t => {
  const { state, tool, context, form } = creation(t, 'device/Instance')
  state.product = product
  const action = tool(), call = { id: 'edit' }
  assert.ok(action.prepare(proposal, context, call).confirmation)
  form.name = 'user typed'
  form.name = ''
  assert.equal(action.execute(proposal, context, call).success, false)
  state.visible = false
  state.visible = true
  assert.equal(tool().prepare(proposal, context, { id: 'again' }).success, false)
  assert.equal(form.name, '')
})

test('name confirmation is local to a mounted blank field and disappears on manual edits', t => {
  for (const menu of ['device/Instance', 'iot-user-device-list']) {
    const { target, state, context, form, tool } = creation(t, menu)
    state.product = product
    const action = tool(), call = { id: 'inline' }
    const result = action.prepare(proposal, context, call)
    assert.equal(result.confirmation.confirmationTarget(), target)
    assert.equal(JSON.stringify(result).includes('isConnected'), false)
    target.isConnected = false
    assert.equal(result.confirmation.confirmationTarget(), undefined)
    target.isConnected = true
    form.name = 'manual'
    form.name = ''
    assert.equal(result.confirmation.confirmationTarget(), undefined)
    assert.equal(action.execute(result.arguments, context, call).success, false)
    assert.equal(form.name, '')
  }
})

test('draft navigation asks once and discards only after the destination is reached', async t => {
  const form = vue.reactive({ name: '' })
  const dialogs = []
  let leave, update, after, discarded = 0, editing = false
  const open = vue.ref(true)
  const { load } = runtimeModules({
    vue,
    'vue-router': {
      onBeforeRouteLeave: guard => { leave = guard },
      onBeforeRouteUpdate: guard => { update = guard },
      useRouter: () => ({ afterEach(fn) { after = fn; return () => { after = undefined } } }),
    },
    'ant-design-vue': { Modal: { confirm(options) {
      dialogs.push(options)
      return { destroy: () => options.afterClose() }
    } } },
  })
  const { useDeviceCreationLeave } = load('views/device/components/useDeviceCreationLeave.ts')
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const close = scope.run(() => useDeviceCreationLeave({
    open: () => open.value, editing: () => editing, form, discard: () => discarded++,
  }))
  const to = { name: 'detail', path: '/other', query: {} }
  form.name = 'product default'
  editing = true
  assert.equal(await leave(to), true)
  assert.equal(dialogs.length, 0)
  form.name = 'user input'
  const first = leave(to)
  assert.equal(await close(), false)
  assert.equal(dialogs.length, 1)
  assert.equal(dialogs[0].autoFocusButton, 'cancel')
  dialogs[0].onCancel()
  assert.equal(await first, false)
  assert.equal(form.name, 'user input')
  assert.equal(after, undefined)

  const second = leave(to)
  dialogs[0].afterClose()
  dialogs[1].onOk()
  assert.equal(await second, true)
  after(to, {}, new Error('another guard aborted'))
  assert.equal(discarded, 0)
  assert.equal(form.name, 'user input')
  form.name = ''
  assert.equal(update({ ...to, query: { sort: 'name' } }, to), undefined)
  const third = update({ ...to, query: { action: 'create' } }, to)
  assert.equal(dialogs.length, 3)
  open.value = false
  assert.equal(await third, false)
  open.value = true
  assert.equal(await close(), true)
  form.name = 'new draft'
  const fourth = leave(to)
  dialogs[3].onOk()
  assert.equal(await fourth, true)
  after(to)
  assert.equal(discarded, 1)
  assert.equal(after, undefined)
})
