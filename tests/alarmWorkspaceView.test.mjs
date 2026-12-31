import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { reactive } from 'vue'
import { flush, textContent, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { alarmFixture } from './helpers/alarmWorkspaceMount.mjs'

const page = await readFile(new URL('../views/device/alarm/DeviceAlarmWorkspace.vue', import.meta.url), 'utf8')
const pageStyle = await readFile(new URL('../views/device/alarm/DeviceAlarmWorkspace.less', import.meta.url), 'utf8')
const recordCard = await readFile(new URL('../views/device/alarm/components/DeviceAlarmRecordCard.vue', import.meta.url), 'utf8')
const recordTable = await readFile(new URL('../views/device/alarm/components/DeviceAlarmRecordTable.vue', import.meta.url), 'utf8')
const editorStyle = await readFile(new URL('../views/device/alarm/components/DeviceAlarmEditorModal.less', import.meta.url), 'utf8')

test('alarm sidebar uses quiet borderless rows and pill search styling', () => {
  assert.match(pageStyle, /\.alarm-rule-heading \{[\s\S]*?min-height: var\(--visual-alarm-control-row-height\);[\s\S]*?align-items: center;/)
  assert.match(pageStyle, /\.alarm-rule-heading__content \{[\s\S]*?align-items: baseline;[\s\S]*?gap: var\(--space-2\);/)
  assert.match(pageStyle, /\.alarm-rule-heading__content strong \{[^}]*font-size: var\(--fs-14\);[^}]*font-weight: 600;/)
  assert.match(pageStyle, /\.alarm-rule-search \{[\s\S]*?height: var\(--visual-alarm-control-row-height\);[\s\S]*?flex: none;/)
  assert.match(pageStyle, /\.alarm-rule-search :deep\(\.ant-input-affix-wrapper\) \{[\s\S]*?height: 100%;[\s\S]*?border-radius: var\(--r-pill\);/)
  assert.match(pageStyle, /\.alarm-all-records \{[\s\S]*?border: 0;[\s\S]*?border-radius: var\(--r-5\);/)
  assert.match(pageStyle, /\.alarm-all-records__title \{[^}]*font-size: var\(--fs-13\);[^}]*font-weight: 500;/)
})

test('alarm editor retains the responsive grid and modal header styles', () => {
  assert.match(editorStyle, /grid-template-columns: 18\.75rem minmax\(0, 1fr\) 23\.75rem;/)
  assert.match(editorStyle, /:global\(\.device-alarm-editor-modal-wrap \.ant-modal-content\)/)
  assert.doesNotMatch(editorStyle, /\.device-alarm-editor-modal-wrap \.ant-modal-header\)[^{]*\{[^}]*border-bottom:/)
  assert.match(editorStyle, /@media \(max-width: 75rem\)/)
  assert.match(editorStyle, /@media \(max-width: 45rem\)/)
})

test('release code excludes local metric demos and preview-only branches', async () => {
  const entry = await readFile(new URL('../views/device/alarm/index.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(entry + page, /metricAlarmReview|LocalMetricAlarmActions|createLocal|#notification/)
  assert.doesNotMatch(page, /localStorage|import\.meta\.env\.DEV|LocalMetricAlarm/)
  assert.doesNotMatch(page + recordCard, /:preview|demoState|v-if="!preview"/)
})

test('record table fills the workspace scroll region beneath the toolbar', () => {
  assert.match(recordTable, /\.alarm-record-table \{[\s\S]*?flex: 1 1 0;[\s\S]*?height: 0;[\s\S]*?min-height: 0;/)
  assert.match(pageStyle, /\.alarm-record-filter \{[\s\S]*?flex: none;[\s\S]*?min-width: 0;/)
})

function notificationFixture(f) {
  const { createEmptyNotification } = f.load('alarm/utils')
  const model = reactive({
    id: 'rule-a', source: 'device', targetId: 'device-a', property: 'temperature', level: 1, name: 'High',
    autoRelieve: true, trigger: 'outside', limit: { lower: 0, upper: 42 },
    notification: { ...createEmptyNotification(), enabled: true, includeRelieve: true, channelProviders: ['email'], userIds: ['u1'] },
  })
  const methods = [{ id: 'email', providerId: 'email', label: 'Email', key: 'email', recipientKinds: ['org', 'role'] },
    { id: 'inside-mail', providerId: 'inside-mail', label: 'Inbox', key: 'inbox' }]
  return { model, methods }
}

test('default notification layout shows per-channel counts, shares hydration and invalidates closed searches', async t => {
  const f = alarmFixture(t)
  const { model, methods } = notificationFixture(f)
  const { alarmRecipientCacheKey, createAlarmRecipientCache } = f.load('alarm/hooks/alarmRecipientCache')
  const cache = createAlarmRecipientCache()
  const events = []
  f.mount('alarm/components/DeviceAlarmNotificationConfig.vue', { model, methods, onOpenChange: value => events.push(value) },
    [[alarmRecipientCacheKey, cache]])
  await flush()
  assert.equal(f.mounted.includes('DeviceAlarmSelectionSummary'), false)
  assert.equal(f.all('names').length, 0)
  assert.equal(textContent(f.byClass('notification-recipient-count')[0]), 'DeviceAlarm.notification.selectedCount:1')
  assert.equal(f.byClass('notification-chip')[0].props.title, 'Name-u1')
  assert.equal(textContent(f.byClass('notification-group__users')[0]), 'Name-u1')
  assert.equal(f.requests.length, 1)
  assert.deepEqual(f.requests[0].body.terms, [{ column: 'id', termType: 'in', value: ['u1'] }])
  assert.equal(f.requests[0].body.paging, false)
  assert.equal(f.all('options').length, 0)
  f.all('a-popover')[0].props.onOpenChange(true)
  await flush()
  const { config } = f.all('options')[0].props
  assert.equal(config.multiple, true)
  f.response.users = async () => ({ result: { data: [{ id: 'u2', name: 'Alice', username: 'a2' }] } })
  await config.loadOptions(' Alice ', { pageIndex: 2 })
  const { pageSize, pageIndex, terms } = f.requests.at(-1).body
  assert.deepEqual([pageSize, pageIndex], [20, 2])
  assert.deepEqual(terms[0].terms.map(term => [term.column, term.value]), [['name', '%Alice%'], ['username', '%Alice%']])
  assert.equal(cache.options.value.get('u2').description, 'a2')
  f.all('options')[0].props['onUpdate:value'](['u1', 'u2'])
  await flush()
  assert.deepEqual(model.notification.channelRecipients[0].userIds, ['u1', 'u2'])
  assert.equal(f.requests.length, 2, 'a cached selection needs no additional lookup')
  const late = Promise.withResolvers()
  f.response.users = () => late.promise
  const pending = config.loadOptions('late', { pageIndex: 0 })
  f.byClass('notification-recipient-panel')[0].props.onKeydown({ key: 'Escape', stopPropagation() {}, preventDefault() {} })
  await flush()
  assert.deepEqual(f.focused, ['a-button'])
  assert.deepEqual(events, [true, false])
  late.resolve({ result: { data: [{ id: 'u3', name: 'Late' }] } })
  assert.deepEqual(await pending, [])
  assert.equal(cache.options.value.has('u3'), false)
  f.button('DeviceAlarm.notification.addChannel').props.onClick()
  f.all('a-popover')[0].props.onOpenChange(true)
  await flush()
  assert.equal(f.byClass('notification-block').length, 2)
  f.byClass('notification-toggle')[0].props.onClick()
  await flush()
  assert.equal(events.at(-1), false)
  assert.equal(f.byClass('notification-block').length, 0)
  f.byClass('notification-toggle')[0].props.onClick()
  await flush()
  assert.equal(f.byClass('notification-block').length, 1, 'only persisted channel drafts survive closing')
  assert.deepEqual(model.notification.channelRecipients[0].userIds, ['u1', 'u2'])
})

test('KeepAlive drops the open directory and unsaved empty rows but keeps the chosen recipients', async t => {
  const f = alarmFixture(t, { keepAlive: true })
  const { model, methods } = notificationFixture(f)
  const events = []
  const { active } = f.mount('alarm/components/DeviceAlarmNotificationConfig.vue', {
    model, methods, onOpenChange: open => events.push(open),
  })
  await flush()
  f.button('DeviceAlarm.notification.addChannel').props.onClick()
  f.all('a-popover')[0].props.onOpenChange(true)
  await flush()
  assert.equal(f.byClass('notification-block').length, 2)
  const late = Promise.withResolvers()
  f.response.users = () => late.promise
  const pending = f.all('options')[0].props.config.loadOptions('late', { pageIndex: 1 })
  active.value = false
  await flush()
  assert.deepEqual(events, [true, false])
  late.resolve({ result: { data: [{ id: 'late', name: 'Discarded' }] } })
  assert.deepEqual(await pending, [])
  f.response.users = async () => ({ result: { data: [{ id: 'u1', name: 'Restored' }] } })
  active.value = true
  await flush()
  assert.equal(f.mounted.filter(name => name === 'DeviceAlarmNotificationConfig').length, 1)
  assert.equal(f.byClass('notification-block').length, 1)
  assert.equal(f.all('options').length, 0)
  assert.equal(f.byClass('notification-chip')[0].props.title, 'Restored')
  assert.deepEqual(model.notification.userIds, ['u1'])
})

test('shared alarm editor mounts four sections, trigger/recovery and the form recipient selector with template permissions', async t => {
  const f = alarmFixture(t)
  const { model, methods } = notificationFixture(f)
  const props = reactive({ open: true, model, notifyMethods: methods, propertyOptions: [{ id: 'temperature', valueType: { type: 'double' } }] })
  f.mount('alarm/components/DeviceAlarmEditorModal.vue', props)
  await flush()
  assert.equal(f.mounted.includes('DeviceAlarmSelectionSummary'), false)
  assert.equal(f.all('a-modal')[0].props.width, 'min(1200px, calc(100vw - 48px))')
  assert.equal(f.byClass('device-alarm-editor__section').length, 4)
  assert.equal(f.byClass('device-alarm-editor__setting').length, 4)
  f.button('DeviceAlarm.editor.trigger').props.onClick()
  await flush()
  assert.equal(f.byClass('device-alarm-editor__main')[0].props['data-panel'], 'trigger')
  assert.equal(f.byClass('property-alarm-recovery').length, 1)
  assert.equal(f.byClass('condition-operator')[0].props.value, model.trigger)
  assert.equal(f.byClass('device-alarm-editor__summary').length, 1)
  assert.equal(f.byClass('alarm-condition-preview').length, 2)
  assert.equal(f.all('RegistryComponent')[0].props.code, 'alarm-editor')
  assert.equal(f.all('RegistryComponent')[0].props['page-code'], 'device/alarm')
  assert.equal(f.byClass('notification-toggle').length, 0)
  assert.deepEqual(f.all('names')[0].props.names, ['Name-u1'])
  assert.equal(f.byClass('notification-recipient-count').length, 0)
  f.button('DeviceAlarm.notification.configureTemplate').props.onClick()
  f.button('DeviceAlarm.notification.configureRelieveTemplate').props.onClick()
  assert.deepEqual(f.configured, [['alarm-device', 'email', {}], ['alarm-device-relieve', 'email', {}]])
  f.canConfigure.value = false
  model.autoRelieve = false
  await flush()
  assert.equal(f.byClass('notification-block__template-action').length, 0)
  assert.equal(f.byClass('alarm-condition-preview').length, 1)
  assert.equal(f.byClass('notification-include-relieve')[0].props.disabled, true)
  f.canConfigure.value = true
  f.all('a-select').find(node => node.props.value === 'email').props['onUpdate:value']('inside-mail')
  await flush()
  assert.equal(f.byClass('notification-block__template-action').length, 0)
  assert.deepEqual(model.notification.channelProviders, ['inside-mail'])
})

test('alarm summary hides edit shortcuts only for the locked target and property', async t => {
  const f = alarmFixture(t)
  const { model, methods } = notificationFixture(f)
  model.targetId = 'device-1'
  const props = reactive({ open: true, model, notifyMethods: methods, readonlyScope: true,
    propertyOptions: [{ id: 'temperature', name: 'Temperature' }] })
  f.mount('alarm/components/DeviceAlarmEditorModal.vue', props)
  await flush()
  const summary = () => f.byClass('device-alarm-editor__summary')[0]
  const card = key => walk(summary(), node => node.type === 'a-card').find(node => textContent(node).includes(key))
  const actions = node => walk(node, item => item.type === 'a-button' && item.props.type === 'link')
  assert.equal(actions(card('DeviceAlarm.editor.target')).length, 0)
  assert.equal(actions(card('DeviceAlarm.form.property')).length, 0)
  for (const key of ['DeviceAlarm.editor.level', 'DeviceAlarm.column.trigger', 'DeviceAlarm.editor.relieve', 'DeviceAlarm.editor.notification']) {
    assert.ok(actions(card(key)).some(item => typeof item.props.onClick === 'function'))
  }
  f.button('DeviceAlarm.editor.target').props.onClick()
  await flush()
  assert.equal(f.byClass('device-alarm-editor__main')[0].props['data-panel'], 'target', 'readonly target is still inspectable')
  assert.equal(f.all('a-select').find(node => node.props.options?.some(option => option.value === 'temperature')).props.disabled, true)
  props.readonlyScope = false
  await flush()
  assert.equal(actions(card('DeviceAlarm.editor.target')).length, 1)
  assert.equal(actions(card('DeviceAlarm.form.property')).length, 1)
})

test('alarm property search matches display names and IDs without enabling configured options', async t => {
  const f = alarmFixture(t)
  const { model } = notificationFixture(f)
  f.mount('alarm/components/editor/DeviceAlarmTargetForm.vue', {
    model, fixedProductScope: true, readonlyScope: false, productReloadKey: 0,
    productRequest: async () => ({ data: [] }), deviceRequest: async () => ({ data: [] }),
    propertyOptions: [
      { id: 'sysMemoryUsed', name: '系统内存使用率', alarmConfigured: true },
      { id: 'liquidlevel', name: 'Liquid level' },
      { id: 'sysCpuUsage', name: '系统 CPU 使用率' },
    ],
  })
  await flush()
  const select = f.all('a-select')[0]
  const matching = keyword => select.props.options.filter(option => select.props['filter-option'](keyword, option)).map(option => option.value)
  assert.deepEqual(matching(' 内存 '), ['sysMemoryUsed'])
  assert.deepEqual(matching(' LIQUID LEVEL '), ['liquidlevel'])
  assert.deepEqual(matching('sys'), ['sysMemoryUsed', 'sysCpuUsage'])
  assert.deepEqual(matching('unknown'), [])
  assert.equal(select.props.options[0].disabled, true)
})

test('unified detail forwards the device permission, model and identity and remounts alarm records by device', async t => {
  const f = alarmFixture(t)
  const state = reactive({ $t: key => key, activeTab: 'property-rules', deviceUpdatePermission: false,
    device: { id: 'd1', productId: 42, productKey: 'p1', name: 'Device', thingModelMetadata: { properties: [{ id: 'temp' }] } },
    thingModelDefinition: { properties: [] }, healthConnectionRules: [], healthDeviationProperties: [] })
  f.mountDetail(state)
  await flush()
  const panel = () => f.all('PropertyRulesPanel')[0].props
  assert.deepEqual(panel().scope, { productId: '42', deviceId: 'd1', name: 'Device', canUpdate: false })
  assert.equal(panel().presentation, 'detail')
  assert.deepEqual(panel().properties, [{ id: 'temp' }])
  state.deviceUpdatePermission = true
  state.device = { id: 'd2', productKey: 'p2' }
  await flush()
  assert.deepEqual(panel().scope, { productId: '', deviceId: 'd2', name: undefined, canUpdate: true })
  assert.deepEqual(panel().properties, [])
  state.activeTab = 'alarm'
  await flush()
  assert.equal(f.all('PropertyRulesPanel').length, 0)
  assert.equal(f.all('DeviceAlarmHandleModal').length, 0)
  assert.equal(f.button('DeviceAlarm.workspace.handle')?.props['has-permission'], 'iot-user/device/alarm:handle')
  f.canHandle.value = true
  state.device = { id: 'd3', productKey: 'p3' }
  await flush()
  assert.equal(f.mounted.filter(name => name === 'IotDeviceAlarmWorkspace').length, 2)
  assert.equal(f.all('DeviceAlarmHandleModal').length, 1)
  assert.equal(f.byClass('device-alarm-workspace__record-filter')[0].children[0].type, 'filter')
  assert.equal(f.byClass('device-alarm-workspace__record-table')[0].props.mode, 'CARD')
  assert.equal(f.byClass('alarm-record-device-link').length, 0)
  assert.ok(f.button('DeviceAlarm.workspace.handle'))
  f.canHandle.value = false
  await flush()
  assert.equal(f.button('DeviceAlarm.workspace.handle')?.props['has-permission'], 'iot-user/device/alarm:handle')
  assert.equal(f.all('DeviceAlarmHandleModal').length, 0)
})

test('product configuration binds current product metadata and leaves product grants to the shared panel', async t => {
  const f = alarmFixture(t)
  f.product.current = { id: 12, name: 'First', metadata: JSON.stringify({ properties: [{ id: 'temp' }] }) }
  f.mount('Product/Detail/components/ProductAlarmConfigTab.vue')
  const panel = () => f.all('PropertyRulesPanel')[0].props
  assert.deepEqual(panel().scope, { productId: '12', name: 'First' })
  assert.equal(panel().presentation, 'detail')
  assert.deepEqual(panel().properties, [{ id: 'temp' }])
  f.product.current = { id: 'p2', name: 'Next' }
  await flush()
  assert.deepEqual(panel().scope, { productId: 'p2', name: 'Next' })
  assert.deepEqual(panel().properties, [])
})

test('sidebar keeps loaded rules and counts during search, including a confirmed zero', async t => {
  const f = alarmFixture(t)
  let query = Promise.withResolvers()
  f.response.route = url => url.endsWith('/device-alarm/_query') ? query.promise : undefined
  f.mount('alarm/index.vue')
  await flush()
  const heading = () => f.byClass('alarm-rule-heading__content')[0]
  assert.equal(heading().children[0].type, 'strong')
  assert.equal(f.byClass('alarm-total-placeholder').length, 1)
  assert.equal(f.byClass('alarm-rule-skeleton').length, 6)
  const { buildPreprocessPayload } = f.load('alarm/utils')
  const { model } = notificationFixture(f)
  const rule = { ...buildPreprocessPayload(model), id: 'a1', property: 'temperature', thingId: 'd1', templateId: 'p1' }
  query.resolve({ result: { data: [rule], total: 1 } })
  await flush()
  const search = f.all('a-input').find(node => node.props.placeholder === 'DeviceAlarm.workspace.keywordSearch')
  for (const [keyword, count] of [['empty', 1], ['next', 0]]) {
    query = Promise.withResolvers()
    search.props['onUpdate:value'](keyword)
    search.props.onPressEnter()
    await flush()
    assert.equal(textContent(heading().children[1]), String(count))
    assert.equal(f.byClass('alarm-rule').length, count)
    assert.equal(f.byClass('alarm-rule-skeleton').length, count ? 0 : 6)
    query.resolve({ result: { data: [], total: 0 } })
    await flush()
    assert.equal(textContent(heading().children[1]), '0')
    assert.equal(f.byClass('alarm-rule-skeleton').length, 0)
  }
})

test('first rule query failure keeps total unknown until retry succeeds', async t => {
  const f = alarmFixture(t)
  let failed = true
  f.response.route = url => {
    if (url.endsWith('/device-alarm/_query') && failed) return Promise.reject(new Error('offline'))
  }
  f.mount('alarm/index.vue')
  await flush()
  const heading = () => f.byClass('alarm-rule-heading__content')[0]
  assert.equal(f.byClass('alarm-total-placeholder').length, 1)
  assert.doesNotMatch(textContent(heading()), /0/)
  failed = false
  f.button('DeviceAlarm.workspace.retry').props.onClick()
  await flush()
  assert.equal(f.byClass('alarm-total-placeholder').length, 0)
  assert.equal(textContent(heading().children[1]), '0')
})

test('failed metric search keeps the last total and blocks paging until the new first page succeeds', async t => {
  const f = alarmFixture(t, { metricCapability: true })
  const pages = []
  const { buildPreprocessPayload } = f.load('alarm/utils')
  const { model } = notificationFixture(f)
  const property = { ...buildPreprocessPayload(model), id: 'a1', property: 'temperature', thingId: 'd1', templateId: 'p1' }
  let activeKeyword
  let failed = true
  f.response.route = (url, body) => {
    if (url === '/metric/alarms/capabilities') return { result: { available: true, writable: false } }
    if (url.endsWith('/device-alarm/_query') && activeKeyword === 'A') {
      return { result: { data: [property], total: 1 } }
    }
    if (url !== '/metric/alarms/_query') return
    const keyword = body.terms.find(term => term.column === 'name')?.value
    if (!keyword) return
    pages.push([keyword, body.pageIndex])
    if (keyword === '%B%' && failed) return Promise.reject(new Error('offline'))
    const id = keyword + body.pageIndex
    return { result: { data: [{ id, name: id }], total: 2 } }
  }
  f.mount('alarm/index.vue')
  await flush()
  const search = f.all('a-input').find(node => node.props.placeholder === 'DeviceAlarm.workspace.keywordSearch')
  const count = () => textContent(f.byClass('alarm-rule-heading__content')[0].children[1])
  const scroll = () => f.byClass('alarm-scroll')[0].props.onScrollPassive({
    currentTarget: { scrollHeight: 100, scrollTop: 60, clientHeight: 40 },
  })
  for (const keyword of ['A', 'B']) {
    activeKeyword = keyword
    search.props['onUpdate:value'](keyword)
    search.props.onPressEnter()
    await flush()
    assert.equal(count(), '3')
  }
  scroll()
  await flush()
  assert.deepEqual(pages, [['%A%', 0], ['%B%', 0]])
  assert.equal(f.byClass('alarm-rule').length, 1)
  failed = false
  f.button('DeviceAlarm.workspace.retry').props.onClick()
  await flush()
  assert.equal(count(), '2')
  scroll()
  await flush()
  assert.deepEqual(pages.slice(2), [['%B%', 0], ['%B%', 1]])
  assert.equal(f.byClass('alarm-rule').length, 2)
})

test('global route opens the shared editor, drills into device records, and forwards live handle permission', async t => {
  const f = alarmFixture(t)
  f.mount('alarm/index.vue')
  await flush()
  assert.equal(f.byClass('alarm-rule-create').length, 1)
  assert.ok(f.mounted.includes('DeviceAlarmWorkspace'))
  assert.ok(f.mounted.includes('DeviceAlarmRecordTable'))
  assert.ok(f.mounted.includes('DeviceAlarmEditorModal'))
  assert.ok(f.mounted.includes('DeviceAlarmNotificationConfig'))
  assert.equal(f.all('a-radio-group').some(group => group.props['aria-label'] === 'DeviceAlarm.metric.source'), false)
  assert.equal(f.byClass('alarm-rule-heading__content')[0].children[0].type, 'strong')
  assert.equal(f.byClass('alarm-all-records__title').length, 1)
  assert.equal(f.all('ResponsiveToolbar').length, 1)
  assert.equal(f.all('filter').length, 1)
  assert.equal(f.all('filter')[0].props.fields.some(field => field.dataIndex === 'state'), false)
  assert.equal(f.all('a-segmented')[0].props.value, 'all')
  assert.equal(f.byClass('alarm-record-table')[0].props.mode, 'TABLE')
  assert.equal(f.byClass('alarm-record-table__device-link').length, 1)
  assert.equal(f.byClass('alarm-record-table__device-link')[0].children[0].type, 'j-ellipsis')
  assert.equal(f.all('DeviceAlarmHandleModal').length, 0)
  assert.equal(f.button('DeviceAlarm.record.handle')?.props['has-permission'], 'iot-user/device/alarm:handle')
  const page = await f.byClass('alarm-record-table')[0].props.request({ pageIndex: 0, pageSize: 12 })
  assert.equal(page.success, true)
  assert.equal(f.requests.at(-1).url, 'records/_query')
  assert.equal(f.requests.at(-1).body.pageSize, 12)
  f.all('a-segmented')[0].props.onChange('warning')
  await flush()
  await f.byClass('alarm-record-table')[0].props.request({ pageIndex: 0, pageSize: 12 })
  const statusRequestTerms = f.requests.at(-1).body.terms
  assert.ok(statusRequestTerms.slice(0, -1).some(term => term.column === 'state' && term.value === 'warning'))
  assert.equal(statusRequestTerms.at(-1).terms.some(term => term.column === 'state'), false)
  f.all('a-segmented')[0].props.onChange('all')
  await flush()
  for (const tab of ['logs', 'handles']) {
    f.button('DeviceAlarm.workspace.' + tab).props.onClick()
    await flush()
    assert.equal(f.all('DeviceAlarmHistory')[0].props.state.tab, tab)
    assert.equal(f.requests.at(-1).url, tab + '/r1/_query')
    f.all('a-modal')[0].props.onCancel()
  }
  for (const id of ['d1', 'd2']) {
    f.byClass('alarm-record-table__device-link')[0].props.onClick()
    assert.deepEqual(f.navigation.at(-1), ['p', id, { tab: 'alarm' }, f.route])
    Object.assign(f.record, { sourceType: 'product', targetType: 'device', targetId: 'd2' })
    await flush()
  }
  f.record.targetType = 'product'
  f.canHandle.value = true
  await flush()
  assert.equal(f.byClass('alarm-record-table__device-link').length, 0)
  assert.ok(textContent(f.tree).includes('Sensor'))
  assert.equal(f.all('DeviceAlarmHandleModal').length, 1)
  f.button('DeviceAlarm.record.handle').props.onClick()
  await flush()
  assert.equal(f.all('DeviceAlarmHandleModal')[0].props.state.record.id, 'r1')
  f.byClass('alarm-rule-create')[0].props.onClick()
  await flush()
  assert.equal(f.all('a-modal').find(node => node.props['wrap-class-name'] === 'device-alarm-editor-modal-wrap').props.open, true)
  assert.equal(f.byClass('device-alarm-editor__workspace').length, 1)
  assert.equal(f.byClass('notification-block').length, 1)
  assert.ok(f.requests.some(item => item.url === '/notify/channel/all'))
  assert.ok(f.all('a-select').some(item => item.props.options?.some(option => option.value === 'inside-mail')))
  assert.ok(!f.requests.some(item => item.url.startsWith('/metric/')))
})

test('metric entry stays unavailable in both dimensions while real target menus render config and output options', t => {
  const f = alarmFixture(t)
  const { device, product } = f.load('../../metricDimensions').default
  assert.equal(f.load('alarm/metricAlarm').metricAlarmEnabled, false)
  assert.equal(device.configurationAction, undefined)
  assert.equal(product.configurationAction, undefined)
  const alarm = { form: { source: 'product', productId: 'p1', targetId: 'p1' }, config: { id: 'c' },
    configOptions: [{ id: 'c', name: 'Meter' }], outputOptions: [{ id: 'w', name: 'Power', valueType: { type: 'int' } }] }
  f.mount('alarm/components/metric/MetricAlarmTargetForm.vue', { alarm })
  assert.deepEqual(f.all('SelectOption').map(item => item.props.label), ['Meter', 'Power'])
})

test('a writable metric source uses the same create flow, notification draft and editor in both directions', async t => {
  const f = alarmFixture(t, { metricCapability: true })
  f.response.route = url => {
    if (url === '/metric/alarms/capabilities') return { result: { available: true, writable: true } }
  }
  f.mount('alarm/index.vue')
  await flush()
  f.byClass('alarm-rule-create')[0].props.onClick()
  await flush()
  const source = () => f.all('a-radio-group').find(group => group.props['aria-label'] === 'DeviceAlarm.metric.source')
  const name = () => f.all('a-input').find(node => node.props.placeholder === 'DeviceAlarm.placeholder.name')
  assert.equal(source().props.value, 'property')
  name().props['onUpdate:value']('Shared alarm')
  const channel = () => f.all('a-select').find(node => node.props.options?.some(option => option.value === 'inside-mail'))
  channel().props['onUpdate:value']('inside-mail')
  await flush()
  for (const kind of ['metric', 'property']) {
    source().props['onUpdate:value'](kind)
    await flush()
    assert.equal(source().props.value, kind)
    assert.equal(name().props.value, 'Shared alarm')
    assert.equal(channel().props.value, 'inside-mail')
    assert.equal(f.byClass('alarm-rule-create').length, 1)
    assert.equal(f.byClass('device-alarm-editor__workspace').length, 1)
    assert.equal(f.byClass('alarm-target-form').length, kind === 'property' ? 1 : 0)
  }
  assert.ok(f.mounted.includes('MetricAlarmTargetForm'))
  assert.equal(f.requests.filter(item => item.url === '/notify/channel/all').length, 1)
})

test('switching notification scope discards late names without clearing the new selection', async t => {
  const f = alarmFixture(t)
  const props = reactive(notificationFixture(f))
  const slow = Promise.withResolvers()
  f.response.users = () => slow.promise
  f.mount('alarm/components/DeviceAlarmNotificationConfig.vue', props)
  await flush()
  f.response.users = async () => ({ result: { data: [{ id: 'u1', name: 'Current' }] } })
  props.model = { ...props.model, targetId: 'device-b' }
  await flush()
  slow.resolve({ result: { data: [{ id: 'u1', name: 'Stale' }] } })
  await flush()
  assert.equal(f.byClass('notification-chip')[0].props.title, 'Current')
  assert.equal(textContent(f.byClass('notification-group__users')[0]), 'Current')
})

test('SaaS metadata utilities retain independent defaults, translated sources and the historical updata keys', t => {
  const f = alarmFixture(t)
  const { limitsMap, getMetadataItemByType, getSourceMap } = f.load('components/Metadata/Base/utils')
  assert.deepEqual([...limitsMap], [['events-add', 'eventNotInsertable'], ['events-updata', 'eventNotModifiable'],
    ['properties-add', 'propertyNotInsertable'], ['properties-updata', 'propertyNotModifiable']])
  assert.deepEqual(Object.keys(getSourceMap()), ['device', 'manual', 'rule'])
  const property = getMetadataItemByType('properties')
  property.expands.type.push('write')
  assert.deepEqual(getMetadataItemByType('properties').expands.type, ['report'])
  assert.equal(getMetadataItemByType('functions').async, false)
})

test('mounted numeric condition follows dictionary refresh without rounding or changing its draft', async t => {
  const f = alarmFixture(t)
  const { loadPropertyUnits } = f.load('alarm/hooks/usePropertyUnits')
  const model = reactive({ trigger: 'outside', limit: { lower: 0, upper: 0.123456789 } })
  const property = reactive({ valueType: { type: 'double', unit: 'celsius' } })
  f.mount('alarm/components/PropertyAlarmCondition.vue', { model, property })
  assert.equal(textContent(f.byClass('condition-unit')[0]), 'celsius')
  f.response.route = url => url === '/protocol/units' ? { success: true, result: [{ id: 'celsius', symbol: '℃' }] } : undefined
  await loadPropertyUnits()
  await flush()
  assert.equal(textContent(f.byClass('condition-unit')[0]), '℃')
  property.valueType.unitText = 'degrees'
  await flush()
  assert.equal(textContent(f.byClass('condition-unit')[0]), 'degrees')
  assert.deepEqual(model.limit, { lower: 0, upper: 0.123456789 })
})

test('metric alarm drawer exposes open only for matching owner and ignores an obsolete capability response', async t => {
  const f = alarmFixture(t)
  const owner = reactive({ ownerId: 'd1' })
  const old = Promise.withResolvers()
  f.response.route = url => url === '/metric/alarms/capabilities' ? old.promise : undefined
  const { instance } = f.mount('alarm/components/metric/MetricAlarmSettings.vue', owner)
  const config = { id: 'c1', ownerType: 'device', ownerId: 'd1', targetType: 'device', targetId: 'd1', state: 'enabled' }
  instance.value.open({ ...config, ownerId: 'other' })
  await flush()
  assert.equal(f.all('a-drawer').length, 0)
  instance.value.open(config)
  await flush()
  assert.equal(f.all('a-drawer').length, 1)
  owner.ownerId = 'd2'
  await flush()
  old.resolve({ result: { available: true, writable: true } })
  await flush()
  assert.equal(f.all('a-drawer').length, 0)
  assert.equal(f.requests.some(item => item.url.includes('/config/c1/')), false)
  f.response.route = url => url === '/metric/alarms/capabilities' ? { result: { available: true, writable: false } } : undefined
  instance.value.open({ ...config, id: 'c/2', ownerId: 'd2', targetId: 'd2' })
  await flush()
  assert.equal(f.requests.at(-1).url, '/metric/alarms/config/c%2F2/_query')
  assert.equal(f.all('CloudEmpty').length, 1)
  assert.equal(f.button('DeviceAlarm.action.create'), undefined)
})

test('device library restore only reattaches saved notifications to visible matching product properties', async t => {
  const f = alarmFixture(t)
  const { restoreDeviceLibraryAlarms } = f.load('alarm/service')
  const { buildPreprocessPayload, toDeviceAlarmRow } = f.load('alarm/utils')
  const { model } = notificationFixture(f)
  const raw = (productId, thingId, property, notify) => ({
    ...buildPreprocessPayload({ ...model, source: 'product', notification: { ...model.notification, enabled: notify } }),
    id: productId + property, templateId: productId, thingId, property,
  })
  let restored = false
  const writeUrl = '/message/preprocessor/product/p1/property/temperature'
  f.response.route = url => {
    if (url === 'restore-library') { restored = true; return { productId: 'p1' } }
    if (url.endsWith('/device-alarm/_query')) return { result: { data: restored
      ? [raw('p1', '@all', 'temperature', false), raw('p2', '@all', 'temperature', false)]
      : [raw('p1', '@all', 'temperature', true), raw('p2', '@all', 'temperature', true),
        raw('p1', 'd1', 'temperature', true), raw('p1', '@all', 'hidden', true)] } }
  }
  await restoreDeviceLibraryAlarms({ id: 'lib', version: 'v1' }, [{ property: 'temperature' }, { property: 'hidden' }], true)
  assert.deepEqual(f.requests.map(item => item.url), ['/message/preprocessor/device-alarm/_query', 'restore-library',
    '/message/preprocessor/device-alarm/_query', writeUrl])
  assert.deepEqual(f.requests[1].body, { templateId: 'lib', version: 'v1', properties: ['temperature', 'hidden'], clearDeviceConfig: true })
  assert.deepEqual(toDeviceAlarmRow(f.requests.at(-1).body, 'product', '').notification.userIds, ['u1'])
})

test('the global edit action retries a failed PUT with the same draft and closes only after success', async t => {
  const f = alarmFixture(t)
  const { buildPreprocessPayload, toDeviceAlarmRow } = f.load('alarm/utils')
  const { model } = notificationFixture(f)
  const raw = { ...buildPreprocessPayload({ ...model, source: 'product', notification: { ...model.notification, enabled: false } }),
    id: 'a1', property: 'temperature', thingId: '@all', templateId: 'p1', productName: 'Product' }
  const written = []
  f.response.route = (url, body) => {
    if (url.endsWith('/device-alarm/_query')) return { result: { data: [raw], total: 1 } }
    if (url === '/device-product/p1') return { result: { metadata: { properties: [{ id: 'temperature', valueType: { type: 'double' } }] } } }
    if (url.endsWith('/property/_list')) return { result: [raw] }
    if (url.endsWith('/p1/property/temperature')) {
      written.push(body)
      if (written.length === 1) return Promise.reject(new Error('403'))
      return { success: true }
    }
  }
  f.mount('alarm/index.vue')
  await flush()
  const modal = () => f.all('a-modal').find(node => node.props['wrap-class-name'] === 'device-alarm-editor-modal-wrap')
  const nameInput = () => f.all('a-input').find(node => node.props.placeholder === 'DeviceAlarm.placeholder.name')
  f.button('DeviceAlarm.action.edit').props.onClick()
  await flush()
  assert.equal(modal().props.open, true)
  assert.equal(nameInput().props.value, 'High')
  nameInput().props['onUpdate:value']('Edited')
  await flush()
  for (const open of [true, false]) {
    f.button('DeviceAlarm.action.save').props.onClick()
    await flush()
    assert.equal(modal().props.open, open)
    assert.equal(modal().props.closable, true)
    assert.equal(nameInput().props.value, 'Edited')
    assert.equal(toDeviceAlarmRow(written.at(-1), 'product', '').name, 'Edited')
  }
  assert.equal(written.length, 2)
  assert.deepEqual(written[0], written[1])
})

test('switching libraries or cancelling restore invalidates the previous request and its loading flag', async t => {
  const f = alarmFixture(t)
  const a = Promise.withResolvers(), b = Promise.withResolvers()
  f.response.route = url => {
    if (url.includes('resource/detail')) return { result: [{ id: 'a' }, { id: 'b' }] }
    if (url.includes('/a/installed')) return a.promise
    if (url.includes('/b/installed')) return b.promise
  }
  f.mount('alarm/components/DeviceAlarmRestoreButton.vue')
  const modal = () => f.all('DeviceAlarmLibraryRestoreModal')[0].props
  f.button('DeviceAlarm.action.restore').props.onClick()
  await flush()
  assert.deepEqual(modal().libraries.map(item => item.id), ['a', 'b'])
  modal()['onUpdate:libraryId']('a')
  await flush()
  modal()['onUpdate:libraryId']('b')
  await flush()
  a.resolve({ result: [] })
  await flush()
  assert.equal(modal().loading, true)
  modal()['onUpdate:open'](false)
  await flush()
  b.resolve({ result: [] })
  await flush()
  assert.equal(modal().loading, false)
  assert.deepEqual(modal().configs, [])
})

test('an open recipient panel releases exactly once when the channel resource becomes unavailable', async t => {
  const f = alarmFixture(t)
  const events = []
  const props = reactive({ ...notificationFixture(f), failed: false, onOpenChange: value => events.push(value) })
  f.mount('alarm/components/DeviceAlarmNotificationConfig.vue', props)
  await flush()
  f.all('a-popover')[0].props.onOpenChange(true)
  await flush()
  props.failed = true
  await flush()
  assert.deepEqual(events, [true, false])
  assert.equal(f.all('options').length, 0)
  props.failed = false
  await flush()
  f.all('a-popover')[0].props.onOpenChange(true)
  await flush()
  assert.deepEqual(events, [true, false, true])
  assert.deepEqual(props.model.notification.userIds, ['u1'])
})
