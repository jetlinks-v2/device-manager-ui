import test from 'node:test'
import assert from 'node:assert/strict'
import { h, reactive, ref, effectScope } from 'vue'
import { flush, textContent } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailComponents, shell } from './helpers/detailComponents.mjs'

const root = 'views/device/Instance/Detail/Parsing/'
const ok = result => ({ status: 200, result })
const empty = () => ok({ provider: 'modbus', configuration: { mapping: { properties: [] } } })

// 实际挂载映射、点位、编解码和各自的 Hook，外部控件只暴露用户可操作的值与事件。
function workspace(t, api = {}, options = {}) {
  const saves = [], encodes = [], confirms = [], notices = []
  const store = reactive({ current: { id: 'A', productId: 'P', metadata: { properties: [{ id: 'temp', name: '温度' }] } } })
  const f = detailComponents(t, {
    '@device-manager-ui/store/instance': { useInstanceStore: () => store },
    '@device-manager-ui/store/product': { useProductStore: () => store },
    '@device-manager-ui/api/instance': {
      deviceCode: async () => empty(), productCode: async () => empty(),
      saveDeviceCode: async (...args) => { saves.push(args); return ok() },
      encodeTest: async request => { encodes.push(request); return ok({ success: true, frames: ['01 03 00 00 00 02'] }) },
      testCode: async () => ok({ success: true, outputs: [] }), ...api,
    },
    'ant-design-vue': {
      message: { success: key => notices.push(key), warning() {}, error() {} },
      Modal: { confirm(data) { confirms.push(data); return { update() {}, destroy() {} } } },
    },
    '@jetlinks-web-core/components/InlineEditSurface': {
      useEditorDismiss() {}, useEditorPopover: () => ({ open: ref(false), trigger: ref(), close() {} }),
      InlineEditSurface: { props: ['open'], setup: (props, { slots }) => () => h('surface',
        props.open ? slots.default() : slots.display({ contentId: 'surface' })) },
    },
    '@jetlinks-web-core/components/Editable/index.vue': shell('edit'),
    ...options.deps,
  }, ['ModbusMapping', 'MappingPointCard', 'MappingCell', 'DecodePanel', 'DecodeInput',
    'FillMappingModal', 'EncodePanel', 'MappedPayload', 'ByteCell'])
  const props = reactive(options.props ?? { productId: 'P', thingId: 'A' })
  f.mount(options.component ?? root + 'ModbusMapping.vue', props, options.visible)
  const edit = (name, value) => {
    const control = f.all('edit').find(n => n.props['component-props']['aria-label'].endsWith('.' + name))
    assert.ok(control, 'missing edit control ' + name)
    control.props['onUpdate:value'](value)
  }
  const action = name => f.all('a-button').find(n => textContent(n).endsWith('.' + name) || n.props['aria-label']?.endsWith('.' + name))
  return { ...f, saves, encodes, notices, confirms, props, edit, action }
}

test('点位真实编辑保留零值、掩码联动、数值转换、复制删除与保存快照', async t => {
  const f = workspace(t)
  await flush()
  const vm = f.instance.value
  assert.equal(vm.isDirty, false)
  f.action('addPoint').props.onClick()
  await flush()
  assert.equal(f.all('edit').find(n => n.props['allow-custom']).props.value, 'temp')
  f.edit('property', 'custom')
  f.edit('registerAddress', '3_0_2')
  await flush()
  const check = (index, value) => f.all('a-checkbox')[index].props['onUpdate:checked'](value)
  check(0, true)
  check(1, false)
  check(2, false)
  assert.equal(await vm.saveConfig(), true)
  const first = f.saves[0][2].configuration.mapping.properties[0]
  assert.equal(first.property, 'custom')
  assert.equal(first.register.codec, 'bool')
  assert.deepEqual([first.bitIndex, first.useMaskWrite, first.readable, first.writable], [2, true, false, false])
  f.edit('registerAddress', 'invalid')
  await flush()
  assert.ok(f.text().includes('ModbusMapping.ui.invalidAddress'))
  f.edit('registerAddress', '3_0')
  await flush()
  f.edit('dataType', 'int16')
  await flush()
  f.edit('byteOrder', 'LITTLE_ENDIAN')
  f.edit('scaleFactor', '0')
  f.edit('decimalPlaces', 1.6)
  f.action('copy').props.onClick()
  await flush()
  assert.equal(f.all('surface').length, 2)
  f.all('a-popconfirm')[1].props.onConfirm()
  await flush()
  assert.equal(f.all('surface').length, 1)
  assert.equal(vm.isDirty, true)
  assert.equal(await vm.saveConfig(), true)
  const saved = f.saves[1][2].configuration.mapping.properties[0]
  assert.deepEqual(f.saves[1].slice(0, 2), ['P', 'A'])
  assert.equal(saved.useMaskWrite, undefined)
  assert.equal(saved.register.scaleFactor, 0)
  assert.equal(saved.register.scale, 2)
  assert.equal(saved.register.layout, 'BA')
  assert.equal(vm.isDirty, false)
  f.edit('property', null)
  assert.equal(vm.isDirty, true)
  const leave = vm.confirmLeave()
  f.confirms[0].onCancel()
  assert.equal(await leave, true)
  assert.equal(vm.isDirty, false)
  await flush()
  assert.ok(f.text().includes('custom'))
})

test('继承的产品映射须实际修改才能保存为设备覆盖', async t => {
  const register = { key: { slaveId: 1, type: 'HoldingRegisters', address: 0 }, registerCount: 1, codec: 'int16' }
  const mapping = { properties: [{ property: 'temp', register }] }
  const f = workspace(t, { deviceCode: async () => ok({ provider: 'modbus', configuration: { mapping } }) })
  await flush()
  const vm = f.instance.value
  assert.equal(await vm.saveConfig(), false)
  assert.equal(f.saves.length, 0)
  assert.equal(vm.saveDisabled, true)
  f.byClass('mm-point-card')[0].props.onClick()
  await flush()
  f.edit('registerAddress', '3_1')
  assert.equal(vm.saveDisabled, false)
  assert.equal(await vm.saveConfig(), true)
  assert.deepEqual(f.saves[0].slice(0, 2), ['P', 'A'])
})

test('读取失败允许重试，解码输入展示原始字节和异常分支，读写编码使用当前映射', async t => {
  let reads = 0
  const f = workspace(t, { deviceCode: async () => ++reads === 1 ? { status: 500 } : empty() })
  await flush()
  const vm = f.instance.value
  assert.equal(vm.failed, true)
  await vm.loadConfig()
  await flush()
  assert.equal(vm.failed, false)
  vm.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  const input = f.all('a-textarea')[0].props['onUpdate:value']
  input('01 03 02 00 19')
  await flush()
  assert.deepEqual(f.byClass('dvm-byte-hex').map(textContent), ['00', '19'])
  f.action('fillMapping').props.onClick()
  await flush()
  let scrolled
  globalThis.document = { querySelector: key => ({ scrollIntoView: () => { scrolled = key } }) }
  t.after(() => { delete globalThis.document })
  f.all('a-modal')[0].props.onOk()
  await flush()
  assert.equal(f.all('surface').length, 2)
  assert.equal(scrolled, '.mm-points')
  input('01 83 02')
  await flush()
  assert.equal(f.byClass('mp-pdu-fusion').length, 0)
  input('invalid?')
  await flush()
  assert.equal(f.byClass('decode-input-meta--error').length, 1)
  f.byClass('encode-property')[0].props['onUpdate:value']('temp')
  f.byClass('encode-value')[0].props['onUpdate:value']('0')
  await f.action('generateFrame').props.onClick()
  assert.deepEqual(f.encodes[0].message, { messageType: 'WRITE_PROPERTY', properties: { temp: 0 } })
  f.all('a-radio-group')[0].props['onUpdate:value']('read')
  await flush()
  f.byClass('encode-read-properties')[0].props['onUpdate:value'](['temp'])
  await f.action('generateFrame').props.onClick()
  assert.deepEqual(f.encodes[1].message, { messageType: 'READ_PROPERTY', properties: ['temp'] })
})

test('产品映射以父页为唯一离开确认方，拒绝重复提交，保存期间保留后续编辑', async t => {
  const pending = Promise.withResolvers()
  const f = workspace(t, { saveProductCode: () => pending.promise }, { props: { target: 'product', productId: 'A' } })
  await flush()
  const vm = f.instance.value
  vm.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  const saving = vm.saveConfig()
  assert.equal(await vm.saveConfig(), false)
  f.edit('property', 'newer')
  pending.resolve(ok())
  assert.equal(await saving, true)
  assert.equal(vm.acceptedCodec.configuration.mapping.properties[0].property, 'temp')
  assert.equal(vm.isDirty, true)
  assert.equal(await vm.confirmLeave(), true)
  assert.equal(f.confirms.length, 0)
  vm.discardChanges()
  assert.equal(vm.isDirty, false)
})

test('只读卡片把地址、编码、字节序和权限作为编辑意图交给 Hook', async t => {
  const changes = []
  const record = new Proxy(Object.freeze({ property: 'temp', registerStr: '3_0', codec: 'int16', layout: 'BIG_ENDIAN', readable: true, writable: true }), {
    set(_, key) { assert.fail('组件越权写入 ' + String(key)) },
  })
  const model = {
    editingCell: { record }, propertyOptions: [], getPropNameById: String, getPropertyUiMeta: () => null,
    getRegisterHintData: () => null, isPropertyNotInThingModel: () => false, isHoldingWordBitSlice: () => true,
    getCodecFilterHint() {}, getCodecOptionsForCount: () => [], getLayoutOptions: () => [{ value: 'BIG_ENDIAN' }],
    layoutShortLabel: () => 'AB', isNumericCodec: () => true, doParseRegisterStr: () => ({}),
    shortCodecLabel: String, bindCell() {},
    updateField(row, change) { assert.equal(row, record); changes.push(change) },
  }
  const f = workspace(t, {}, { component: root + 'modbus/mapping/MappingPointCard.vue', props: { model, record } })
  await flush()
  f.edit('registerAddress', '3_2')
  f.edit('dataType', null)
  f.edit('byteOrder', 'LITTLE_ENDIAN')
  for (const checkbox of f.all('a-checkbox')) checkbox.props['onUpdate:checked'](false)
  assert.deepEqual(changes, [
    { field: 'register', value: '3_2' }, { field: 'codec', value: '' }, { field: 'layout', value: 'LITTLE_ENDIAN' },
    { field: 'useMaskWrite', value: false }, { field: 'readable', value: false }, { field: 'writable', value: false },
  ])
})

test('切换设备立即清除旧调试输入，旧保存不能占用新锁或覆盖回切后的快照', async t => {
  const pending = Promise.withResolvers()
  const f = workspace(t, { saveDeviceCode: () => pending.promise })
  await flush()
  const vm = f.instance.value
  vm.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  f.all('a-textarea')[0].props['onUpdate:value']('01 03 02 00 19')
  const old = vm.saveConfig()
  f.props.thingId = 'B'
  await flush()
  assert.equal(vm.saving, false)
  assert.equal(f.all('a-textarea')[0].props.value, '')
  f.props.thingId = 'A'
  await flush()
  pending.resolve(ok())
  assert.equal(await old, false)
  assert.equal(vm.acceptedCodec, undefined)
  assert.equal(vm.isDirty, false)
  assert.deepEqual(f.notices, [])
})

test('调试草稿按设备写回，无缓存的新设备不能带入旧报文', async t => {
  const values = new Map()
  globalThis.localStorage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) }
  t.after(() => { delete globalThis.localStorage })
  const f = workspace(t)
  await flush()
  f.all('a-textarea')[0].props['onUpdate:value']('01 03 02 00 19')
  f.props.thingId = 'B'
  await flush()
  assert.equal(f.all('a-textarea')[0].props.value, '')
  f.props.thingId = 'A'
  await flush()
  assert.equal(f.all('a-textarea')[0].props.value, '01 03 02 00 19')
})

test('解析器快切后隔离过期配置、异步确认和卸载后的请求', async t => {
  const previous = Promise.withResolvers(), confirm = Promise.withResolvers(), requests = []
  const f = detailComponents(t, { '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: {
    getTransparentCodecSupports: async () => ok([{ id: 'modbus' }, { id: 'jsr223' }]),
    getDeviceTransparentCodec: async (product, id) => {
      requests.push([product, id])
      return id === 'A' ? previous.promise : ok({ provider: 'jsr223', configuration: { id } })
    },
  } } })
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ device: { id: 'A' }, productId: 'p-A' })
  const s = scope.run(() => f.load('views/device/list/components/device-detail/useIotDeviceParsingTab').useIotDeviceParsingTab(props))
  await flush()
  props.device = { id: 'B' }
  props.productId = 'p-B'
  await flush()
  previous.resolve(ok({ provider: 'modbus' }))
  await flush()
  assert.equal(s.ruleType.value, 'javascript')
  assert.equal(s.codecState.value.configuration.id, 'B')
  assert.deepEqual(requests, [['p-A', 'A'], ['p-B', 'B']])
  s.scriptCodecRef.value = { confirmLeave: () => confirm.promise }
  const switching = s.onRuleTypeMenuClick({ key: 'modbus' })
  props.device.id = 'C'
  await flush()
  confirm.resolve(true)
  await switching
  assert.equal(s.ruleType.value, 'javascript')
  const request = s.loadDeviceCodec()
  scope.stop()
  assert.equal(await request, false)
})

test('同一设备提交中不能通过重载解除保存锁或撤销尚未确认的草稿', async t => {
  const saving = Promise.withResolvers()
  let reads = 0, writes = 0
  const f = workspace(t, {
    deviceCode: async () => { reads++; return empty() },
    saveDeviceCode: () => { writes++; return saving.promise },
  })
  await flush()
  const vm = f.instance.value
  vm.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  const pending = vm.saveConfig()
  await vm.loadConfig()
  assert.equal(vm.saving, true)
  assert.equal(await vm.saveConfig(), false)
  assert.deepEqual([reads, writes], [1, 1])
  saving.resolve(ok())
  assert.equal(await pending, true)
  assert.equal(vm.isDirty, false)
})

test('KeepAlive 停用取消自动解码，恢复只补一次未完成的调试，保留已有点位草稿', async t => {
  const visible = ref(true)
  let reads = 0, decodes = 0
  const f = workspace(t, {
    deviceCode: async () => { reads++; return empty() },
    testCode: async () => { decodes++; return ok({ success: true, outputs: [] }) },
  }, { visible })
  await flush()
  const vm = f.instance.value
  vm.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  f.all('a-textarea')[0].props['onUpdate:value']('01 03 02 00 19')
  visible.value = false
  await flush()
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(decodes, 0)
  visible.value = true
  await flush()
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(decodes, 1)
  assert.equal(reads, 1)
  assert.equal(vm.isDirty, true)
  assert.equal(f.all('a-textarea')[0].props.value, '01 03 02 00 19')
  visible.value = false
  await flush()
  visible.value = true
  await flush()
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(decodes, 1)
})

test('KeepAlive 停用隔离迟到的映射，恢复重试被打断的读取，不重复初始化已就绪会话', async t => {
  const visible = ref(true), pending = Promise.withResolvers()
  let reads = 0
  const f = workspace(t, { deviceCode: () => ++reads === 1 ? pending.promise : empty() }, { visible })
  await flush()
  const vm = f.instance.value
  assert.equal(vm.loading, true)
  visible.value = false
  await flush()
  pending.resolve({ status: 500 })
  await flush()
  assert.equal(vm.failed, false)
  visible.value = true
  await flush()
  assert.equal(vm.loading, false)
  assert.equal(reads, 2)
  visible.value = false
  await flush()
  visible.value = true
  await flush()
  assert.equal(reads, 2)
})

test('停用的存量脚本只读，主动切换才挂载可用编辑器，重载重新核对支持列表', async t => {
  let supports = [{ id: 'modbus' }]
  const f = detailComponents(t, {
    '@jetlinks-web-core/layout': { FullPage: shell('page') },
    '@jetlinks-web-core/components/CodeBlock/index.vue': shell('code-block'),
    '@ant-design/icons-vue': { SaveOutlined: shell('save'), ReloadOutlined: shell('reload') },
    '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: {
      getTransparentCodecSupports: async () => ok(supports),
      getDeviceTransparentCodec: async () => ok({ provider: 'jsr223', configuration: { script: 'return 42' } }),
    } },
    '../../hooks/useDeviceDetailPermissions': { useDeviceDetailPermissions: () => () => true },
    'ant-design-vue': { message: { success() {}, error() {} } },
  }, ['UnavailableDeviceCodec'])
  f.mount('views/device/list/components/device-detail/IotDeviceParsingTab.vue', { device: { id: 'A' }, productId: 'P' })
  await flush()
  assert.match(f.text(), /return 42/)
  assert.equal(f.all('a-alert')[0].props.type, 'warning')
  assert.equal(f.all('ModbusMapping').length, 0)
  assert.equal(f.all('IotDeviceScriptTransparentCodec').length, 0)
  assert.ok(f.all('j-permission-button').every(button => button.props.disabled))
  await f.all('a-radio-group')[0].props['onUpdate:value']('modbus')
  await flush()
  assert.equal(f.all('ModbusMapping').length, 1)
  supports = []
  await f.all('a-button').find(button => textContent(button).endsWith('.reload')).props.onClick()
  await flush()
  assert.match(f.text(), /return 42/)
  assert.equal(f.all('a-radio-button').length, 0)
  assert.equal(f.all('ModbusMapping').length, 0)
})

test('能力接口缺失时保留两种内置解析器，首次配置失败可重试且未确认切换不丢编辑', async t => {
  let reads = 0
  const f = detailComponents(t, { '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: {
    getTransparentCodecSupports: async () => { throw Object.assign(Error('legacy'), { response: { status: 404 } }) },
    getDeviceTransparentCodec: async () => ++reads === 1 ? { status: 503 } : ok({ provider: 'modbus' }),
  } }, 'ant-design-vue': { message: { success() {}, error() {} } } })
  const scope = effectScope()
  t.after(() => scope.stop())
  const props = reactive({ device: { id: 'A' }, productId: 'P' })
  const s = scope.run(() => f.load('views/device/list/components/device-detail/useIotDeviceParsingTab').useIotDeviceParsingTab(props))
  await flush()
  assert.equal(s.failed.value, true)
  assert.deepEqual(s.codecMenuItems.value.map(m => m.ruleKey), ['javascript', 'modbus'])
  await s.reload()
  assert.equal(s.failed.value, false)
  assert.equal(s.ruleType.value, 'modbus')
  s.modbusMappingRef.value = { confirmLeave: async () => false }
  await s.onRuleTypeMenuClick({ key: 'javascript' })
  assert.equal(s.ruleType.value, 'modbus')
})

test('离开缓存页时未完成的编码不能在恢复后回显，不自动重发写属性模拟', async t => {
  const visible = ref(true), pending = Promise.withResolvers()
  let requests = 0
  const f = workspace(t, { encodeTest: () => { requests++; return pending.promise } }, { visible })
  await flush()
  f.instance.value.addMapping()
  await flush()
  f.edit('registerAddress', '3_0')
  f.byClass('encode-property')[0].props['onUpdate:value']('temp')
  f.byClass('encode-value')[0].props['onUpdate:value']('0')
  const encoding = f.action('generateFrame').props.onClick()
  visible.value = false
  await flush()
  pending.resolve(ok({ success: true, frames: ['01 03 00 00 00 02'] }))
  await encoding
  visible.value = true
  await flush()
  assert.equal(f.byClass('encode-full-hex-code').length, 0)
  assert.equal(f.byClass('encode-value')[0].props.value, '0')
  assert.equal(requests, 1)
  assert.equal(f.action('generateFrame').props.loading, false)
})

test('统一解析入口首次进入和重载各读取一次同一设备的配置，切换编辑器后不复用旧快照', async t => {
  const reads = []
  const codec = id => ok({ provider: 'modbus', configuration: { mapping: {
    properties: [{ property: id, register: { key: { type: 'HoldingRegisters', address: 0, slaveId: 1 }, codec: 'int16' } }],
  } } })
  const f = workspace(t, {
    deviceCode: async (productId, id) => { reads.push(['editor', productId, id]); return codec('manual') },
  }, {
    component: 'views/device/list/components/device-detail/IotDeviceParsingTab.vue',
    props: { device: { id: 'A' }, productId: 'P' },
    deps: {
      '@jetlinks-web-core/layout': { FullPage: shell('page') },
      '@ant-design/icons-vue': { SaveOutlined: shell('save'), ReloadOutlined: shell('reload') },
      '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: {
        getTransparentCodecSupports: async () => ok([{ id: 'jsr223' }, { id: 'modbus' }]),
        getDeviceTransparentCodec: async (productId, id) => {
          reads.push(['tab', productId, id])
          return codec('config-' + reads.length)
        },
      } },
      '../../hooks/useDeviceDetailPermissions': { useDeviceDetailPermissions: () => () => true },
      './IotDeviceScriptTransparentCodec.vue': {
        setup(_, { expose }) { expose({ confirmLeave: async () => true }); return () => h('script-editor') },
      },
    },
  })
  await flush()
  assert.deepEqual(reads, [['tab', 'P', 'A']])
  assert.match(f.text(), /config-1/)
  await f.action('reload').props.onClick()
  await flush()
  assert.deepEqual(reads, [['tab', 'P', 'A'], ['tab', 'P', 'A']])
  assert.match(f.text(), /config-2/)
  const choose = key => f.all('a-radio-group')[0].props['onUpdate:value'](key)
  await choose('javascript')
  await flush()
  assert.equal(f.all('script-editor').length, 1)
  await choose('modbus')
  await flush()
  assert.deepEqual(reads.slice(2), [['editor', 'P', 'A']])
  assert.match(f.text(), /manual/)
  f.props.device = { id: 'B' }
  await flush()
  assert.deepEqual(reads.slice(3), [['tab', 'P', 'B']])
  assert.match(f.text(), /config-4/)
  assert.doesNotMatch(f.text(), /manual/)
})
