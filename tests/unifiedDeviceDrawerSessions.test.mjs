import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { transformSync } from 'esbuild'
import * as vue from 'vue'
import { cloneDeep } from 'lodash-es'

const settle = () => new Promise(resolve => setImmediate(resolve))
function mount(t, kind, api) {
  const props = vue.reactive({ open: true, projectId: 'p', productFilter: { productOnly: true },
    device: kind === 'Edit' ? { id: 'A', name: 'A', groupId: 'one' } : null })
  const events = []
  const deps = {
    vue, 'lodash-es': { cloneDeep }, 'vue-i18n': { useI18n: () => ({ t: (key, args) => [key, args?.deviceId].join(' ') }) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({ siderMenus: api.menus ?? [] }) },
    '@jetlinks-web-core/utils': { onlyMessage: (message, type) => events.push([type, message]) },
    '@device-manager-ui/api/device': {
      queryDeviceProductCategoryTree_api: async () => ({ categories: [] }),
      queryDeviceProductPage_api: async () => ({ data: [{ id: 'meter', name: 'Meter' }], total: 1, pageIndex: 0, pageSize: 4 }),
      ...api,
    },
    '@device-manager-ui/api/device-library': {}, '@device-manager-ui/api/instance': {},
    '@device-manager-ui/api/deviceGroup': { queryDeviceGroupDetailList_api: api.groups || (async () => []) },
    '@device-manager-ui/api/spaceArea': { existsDeviceSpaceAreaSupport_api: async () => false },
    '@device-manager-ui/utils/deviceCreationSources': {},
    './iotAreaTreeOptions': {}, './iotDeviceGroupTreeOptions': {}, './iotAddDeviceProductOptions': {},
    './useIotDeviceImageUpload': { useIotDeviceImageUpload: () => ({ clearImage() {}, setExistingImage() {} }) },
    './iotDeviceAreaGroupBindings': { saveIotDeviceAreaGroupBindings: api.bind },
    '../services/shared/requestError': { isForbiddenRequest: () => false },
  }
  const name = 'useIot' + kind + 'DeviceDrawer'
  const source = readFileSync(new URL('../views/device/list/hooks/' + name + '.ts', import.meta.url), 'utf8')
  const module = { exports: {} }
  new Function('module', 'require', 'window', transformSync(source, { loader: 'ts', format: 'cjs' }).code)(
    module, id => deps[id], { setTimeout: api.schedule ?? setImmediate },
  )
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  if (api.dialog) {
    const dialog = { exports: {} }
    const file = new URL('../views/device/list/components/useIotDeviceCreationDialog.ts', import.meta.url)
    deps['../hooks/useIotAddDeviceDrawer'] = module.exports
    deps['../hooks/useIotEditDeviceDrawer'] = { useIotEditDeviceDrawer: () => ({}) }
    deps['@jetlinks-web-core/utils/module-registry'] = { moduleRegistry: { getAllModuleIds: () => [] } }
    new Function('module', 'require', 'setTimeout', transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'cjs' }).code)(
      dialog, id => deps[id], api.schedule,
    )
    const state = scope.run(() => dialog.exports.useIotDeviceCreationDialog(props, (...args) => events.push(args)))
    return { props, state, events }
  }
  const state = scope.run(() => module.exports[name](props, {
    updateOpen: open => events.push(['open', open]),
    saved: id => events.push(['saved', id]), created: payload => events.push(['created', payload.deviceId]),
  }))
  return { props, state, events }
}

test('编辑在校验前加锁，切换设备后旧保存只绑定原快照且不能关闭新窗口', async t => {
  const writes = [], bindings = []
  const validation = Promise.withResolvers(), saving = Promise.withResolvers()
  const { props, state, events } = mount(t, 'Edit', {
    updateDeviceBasicInfo_api: input => { writes.push(input); return saving.promise },
    bind: async input => bindings.push(input),
  })
  await settle()
  state.form.groupId = ['chosen']
  state.formRef.value = { validate: () => validation.promise }
  const pending = state.onSubmit()
  state.onUpdateOpen(false)
  await state.onSubmit()
  assert.equal(state.busy.value, true)
  validation.resolve()
  await settle()
  assert.deepEqual(writes.map(input => input.id), ['A'])
  props.device = { id: 'B', name: 'B', groupId: 'two' }
  await settle()
  saving.resolve({ productName: 'P' })
  await pending
  assert.deepEqual(bindings.map(input => [input.deviceId, input.groupIds]), [['A', ['chosen']]])
  assert.equal(state.form.name, 'B')
  assert.deepEqual(state.form.groupId, ['two'])
  assert.deepEqual(events, [])
})

test('过期选项不能覆盖新会话，重试失败选项保留已输入的名称', async t => {
  const slow = Promise.withResolvers()
  let requests = 0
  const { props, state } = mount(t, 'Edit', { groups: async () => {
    if (++requests === 1) return slow.promise
    if (requests === 2) throw Error('temporary')
    return [{ id: 'b', name: 'B' }]
  } })
  await settle()
  props.device = { id: 'B', name: 'B', groupName: 'B' }
  await settle()
  assert.equal(state.optionsFailed.value, true)
  state.form.name = 'draft'
  await state.loadOptions()
  slow.resolve([{ id: 'wrong', name: 'B' }])
  await settle()
  assert.equal(state.optionsFailed.value, false)
  assert.equal(state.form.name, 'draft')
  assert.deepEqual(state.form.groupId, ['b'])
})

test('创建校验失败释放锁，重复点击只创建一次，绑定失败仍提示设备 ID 并刷新', async t => {
  const validation = Promise.withResolvers(), creating = Promise.withResolvers()
  const calls = []
  const { state, events } = mount(t, 'Add', {
    createDevice_api: input => { calls.push(input.name); return creating.promise },
    bind: async input => { calls.push(input.groupIds); throw Error('group failed') },
  })
  await settle()
  state.selectProduct('meter')
  state.form.groupId = ['chosen']
  state.formRef.value = { validate: async () => { throw Error('invalid') } }
  await state.onSubmit()
  assert.equal(state.busy.value, false)
  state.formRef.value = { validate: () => validation.promise }
  const pending = state.onSubmit()
  await state.onSubmit()
  validation.resolve()
  await settle()
  state.form.groupId.push('later')
  creating.resolve({ id: 'device-123', name: 'Meter' })
  await pending
  assert.deepEqual(calls, ['Meter', ['chosen']])
  assert.deepEqual(events, [['warning', 'UnifiedDeviceList.createdBindingFailed device-123'], ['created', 'device-123'], ['open', false]])
  assert.equal(state.busy.value, false)
})

for (const kind of ['Add', 'Edit']) {
  test(kind + ' 校验完成前撤销权限不发起写入', async t => {
    const validation = Promise.withResolvers()
    const calls = []
    const write = async input => { calls.push(input); return { id: 'x' } }
    const { state, props, events } = mount(t, kind, { createDevice_api: write, updateDeviceBasicInfo_api: write, bind: write })
    await settle()
    if (kind === 'Add') state.selectProduct('meter')
    props.allowed = true
    state.formRef.value = { validate: () => validation.promise }
    const pending = state.onSubmit()
    props.allowed = false
    validation.resolve()
    await pending
    assert.deepEqual(calls, [])
    assert.deepEqual(events, [])
    assert.equal(state.busy.value, false)
  })
}

test('跨页引导仅从可选产品查询预选，保留默认名称，延迟返回不覆盖手选或撤权', async t => {
  for (const mode of ['select', 'manual', 'revoked', 'unavailable']) {
    const requests = [], timers = []
    const { props, state, events } = mount(t, 'Add', {
      schedule: done => timers.push(done),
      queryDeviceProductPage_api: async query => {
        const byId = query.terms.find(term => term.column === 'id')
        if (byId) requests.push({ byId, providers: query.accessProviders })
        return {
          data: !byId ? [{ id: 'first', name: 'First' }] : mode === 'unavailable' ? [] : [{ id: 'wanted', name: 'Pump' }],
          pageIndex: 0, pageSize: 4, total: 1,
        }
      },
    })
    await settle()
    props.productFilter.accessProviders = ['gateway']
    props.initialProductId = 'wanted'
    await settle()
    assert.deepEqual(requests, [{ byId: { column: 'id', termType: 'eq', value: 'wanted' }, providers: ['gateway'] }])
    if (mode === 'revoked') props.allowed = false
    if (mode === 'manual') {
      state.selectProduct('first')
      state.form.name = 'user input'
    }
    for (const done of timers) done()
    await settle()
    assert.equal(state.selectedProduct.value?.id, mode === 'select' ? 'wanted' : mode === 'manual' ? 'first' : undefined)
    assert.equal(state.form.name, mode === 'select' ? 'Pump' : mode === 'manual' ? 'user input' : '')
    assert.deepEqual(events, [])
  }
})

test('助手预选在候选返回、选中与进入基本信息前均复核产品菜单和原范围', async t => {
  for (const mode of ['hidden', 'query', 'select', 'advance', 'changedScope', 'allowed']) {
    const timers = []
    let permitted = true
    const menus = vue.reactive([{ name: 'device/Product' }])
    const { props, state, events } = mount(t, 'Add', {
      dialog: true, menus, schedule: (done, ms) => { timers.push({ done, ms }) },
    })
    await settle()
    props.productFilter.canPreselectProduct = id => permitted && id === 'meter'
    props.initialProductId = 'meter'
    if (mode === 'hidden') menus.pop()
    if (mode === 'query') permitted = false
    await settle()
    if (mode !== 'hidden' && mode !== 'query') {
      assert.equal(timers[0].ms, 250)
      if (mode === 'select') permitted = false
      timers[0].done()
      await settle()
      if (mode !== 'select') {
        assert.equal(state.selectedProduct.value?.id, 'meter')
        assert.equal(timers[1].ms, 450)
        if (mode === 'advance') menus.pop()
        if (mode === 'changedScope') permitted = false
        timers[1].done()
        await settle()
      }
    } else {
      assert.deepEqual(state.productCandidates.value, [])
      assert.equal(timers.length, 0)
    }
    assert.equal(state.currentStep.value, mode === 'allowed' ? 1 : 0)
    assert.equal(state.selectedProduct.value?.id, mode === 'allowed' ? 'meter' : undefined)
    assert.equal(state.form.name, mode === 'allowed' ? 'Meter' : '')
    assert.deepEqual(events, [])
  }
})
