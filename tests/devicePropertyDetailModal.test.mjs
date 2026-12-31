import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'
import * as vue from 'vue'
import dayjs from 'dayjs'
import { createComponentRenderer, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const dir = 'views/device/list/components/device-detail/'
const property = (type = 'double') => ({ id: type, identifier: type, name: type, dataType: type, valueType: { type } })
const range = (minutes = 30) => [dayjs(10000), dayjs(10000).add(minutes, 'minute')]
const settle = async () => { for (let i = 0; i < 6; i++) await vue.nextTick() }
const page = (...values) => ({ result: { total: 50, data: values.map((value, id) => ({ id, timestamp: 10001, value })) } })
const filter = { filter: { terms: [{ column: 'numberValue', termType: 'gte', value: 0 }] } }

// 真实编译弹窗、行预览及只读值组件。只在外部控件和 HTTP 边界替身，保留 Vue 的停用、恢复和销毁时序。
function mount(t, kind = 'DetailModal', initial = {}) {
  const calls = [], visible = vue.ref(true), { renderer, root } = createComponentRenderer()
  const props = vue.reactive({ open: true, deviceId: 'A', property: property(), tone: 'normal', timeRange: range(),
    properties: [], filteredProperties: [], keyword: '', accessFilter: 'all', ...initial })
  const api = {}
  for (const method of ['queryPropertyData', 'queryPropertyNoPaging', 'queryPropertyAggregation']) {
    api[method] = (...args) => new Promise((resolve, reject) => calls.push({ method, args, resolve, reject }))
  }
  const boundaries = {
    vue,
    '@jetlinks-web-core/services/file-address': { getFileReadUrl: url => url },
    '@jetlinks-web/utils': { randomString: () => 'condition' },
    '@device-manager-ui/api/deviceDetail': { iotDeviceDetailRealApi: api },
    '@jetlinks-web-core/components/JlDrawerShell/index.vue': { __esModule: true, default: {
      props: ['open'], setup: (p, { slots }) => () => p.open ? vue.h('drawer', null, slots.default?.()) : null,
    } },
  }
  const modules = runtimeModules(boundaries)
  boundaries['@jetlinks-web-core/components/ConditionFilter'] = {
    ...modules.load('../../jetlinks-web-core/src/components/ConditionFilter/utils.ts'),
    __esModule: true, default: () => vue.h('filter'),
  }
  let view
  const hook = 'useIotDeviceProperty' + kind
  const production = kind !== 'Preview' && modules.load((kind === 'Cards' ? 'views/device/list/hooks/' : dir) + hook + '.ts')[hook]
  const pagination = '../../../jetlinks-web-core/src/components/CorePagination/'
  function compile(name, sourcePath = '../' + dir + name) {
    const filename = fileURLToPath(new URL(sourcePath, import.meta.url))
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename })
    const source = compileScript(descriptor, { id: name, inlineTemplate: true }).content
    const module = { exports: {} }
    new Function('require', 'module', 'exports', transformSync(source, { format: 'cjs', loader: 'ts' }).code)(id => {
      if (id === './' + hook || id === '../../hooks/' + hook) return { [hook]: (...args) => (view = production(...args)) }
      if (id === 'vue-i18n') return { useI18n: () => ({ t: key => key }) }
      if (id === 'vue3-json-viewer') return { JsonViewer: () => vue.h('json') }
      if (id in boundaries) return boundaries[id]
      if (id === '@jetlinks-web-core/components/CorePagination') {
        return { __esModule: true, default: compile('CorePagination', pagination + 'index.vue') }
      }
      if (name === 'CorePagination') {
        if (id === './defaults') return modules.load('../../jetlinks-web-core/src/components/CorePagination/defaults.ts')
        if (id === '../base/ProTable/Pagination.vue') {
          return { __esModule: true, default: { setup: (_, { attrs }) => () => vue.h('pager', attrs) } }
        }
      }
      if (id.endsWith('.vue')) {
        const component = /HistoryChart|Trajectory|PropertyTimeFilter|PropertyCard/.test(id) ? () => vue.h('plot') : compile(id.slice(2))
        return { __esModule: true, default: component }
      }
      return modules.load(dir + id + '.ts')
    }, module, module.exports)
    return module.exports.default
  }
  const component = kind === 'DetailModal' ? compile('IotDevicePropertyDetailModal.vue')
    : kind === 'Cards' ? compile('IotDevicePropertyCardsTab.vue')
    : kind === 'Preview' ? compile('IotDevicePropertyValuePreview.vue') : {
    setup() {
      view = kind === 'Trajectory' ? production(vue.toRefs(props)) : production(props, { visibleKeysChange() {} })
      return () => vue.h('main')
    },
  }
  const app = renderer.createApp({ render: () => vue.h(vue.KeepAlive, { max: 1 }, {
    default: () => visible.value ? vue.h(component, kind === 'DetailModal' ? {
      key: props.routeKey, open: props.open, deviceId: props.deviceId, property: props.property, tone: props.tone,
      initialMode: props.initialMode,
      'onUpdate:open': value => { props.open = value },
    } : kind === 'Cards' ? {
      deviceId: props.deviceId, properties: [], filteredProperties: [], keyword: '', accessFilter: 'all',
    } : kind === 'Preview' ? { value: props.property.value, valueType: props.property.valueType } : {}) : null,
  }) })
  for (const tag of ['a-button', 'a-spin', 'a-tooltip', 'a-tabs', 'a-tab-pane', 'a-segmented', 'a-range-picker',
    'a-form', 'a-form-item', 'a-select', 'a-switch', 'a-input-number', 'j-pro-table',
    'a-input', 'a-textarea', 'a-image', 'a-alert', 'j-ellipsis', 'CloudEmpty', 'AIcon']) {
    app.component(tag, { setup: (_, { slots }) => () => vue.h(tag, null, slots.default?.()) })
  }
  app.component('a-modal', { props: ['open'], setup: (p, { slots }) =>
    () => p.open ? vue.h('dialog', null, [slots.default?.(), slots.footer?.()]) : null })
  app.mount(root)
  let stopped = false
  function unmount() { if (!stopped) app.unmount(); stopped = true }
  t.after(unmount)
  const find = name => walk(root, n => n.type === name || n.props.class?.split(' ').includes(name))
  return { calls, props, visible, get view() { return view }, find, unmount }
}

for (const [name, change] of Object.entries({
  range: f => f.view.onRangeShortcutChange('week'),
  device: f => { f.props.deviceId = 'B' },
  id: f => { f.props.property = { ...f.props.property, id: 'other' } },
  identifier: f => { f.props.property = { ...f.props.property, identifier: 'other' } },
  invalid: f => { f.props.property = null },
  clear: f => f.view.onTimeRangeChange(null),
  custom: f => f.view.onTimeRangeChange(range()),
  chart: f => { f.view.detailMode.value = 'chart' },
  page: f => f.view.onPageChange(2, 12),
  size: f => f.view.onPageChange(1, 24),
  filter: f => f.view.searchListRows(filter),
  close: f => { f.props.open = false },
  confirm: f => f.find('a-button').at(-1).props.onClick(),
  deactivate: f => { f.visible.value = false },
  unmount: f => f.unmount(),
})) {
  test('selected history is cleared on ' + name, async t => {
    const f = mount(t)
    await settle()
    f.calls[0].resolve(page(0, 1))
    await settle()
    f.find('detail-list__action')[0].props.onClick()
    await settle()
    assert.equal(f.view.selectedDetailRow.value, f.view.detailRows.value[0])
    change(f)
    await settle()
    assert.equal(f.view.selectedDetailRow.value, null)
    assert.deepEqual(f.view.detailRows.value, [])
    assert.equal(f.find('history-detail').length, 0)
  })
}

for (const type of ['object', 'array']) {
  test(type + ' preview stays inside the only open dialog', async t => {
    const f = mount(t, 'DetailModal', { property: property(type) })
    await settle()
    f.calls[0].resolve(page(type === 'object' ? { a: false } : [0]))
    await settle()
    f.find('property-value-preview--object')[0].props.onClick()
    await settle()
    assert.equal(f.find('dialog').length, 1)
    assert.equal(f.find('history-detail').length, 1)
    assert.equal(f.find('json').length, 1)
  })
}

test('chart requests the new device with fixed property and time', async t => {
  const f = mount(t, 'HistoryChart')
  f.props.deviceId = 'B'
  await settle()
  assert.deepEqual(f.calls.map(c => c.args[0]), ['A', 'B'])
})

for (const boundary of ['invalid', 'deactivate', 'unmount']) {
  test('trajectory releases loading and discards late coordinates on ' + boundary, async t => {
    const f = mount(t, 'Trajectory')
    if (boundary === 'invalid') f.props.timeRange = undefined
    else if (boundary === 'deactivate') f.visible.value = false
    else f.unmount()
    await settle()
    const loading = f.view.loading.value
    f.calls[0].resolve(page([120, 30]))
    await settle()
    assert.deepEqual({ loading, trajectory: f.view.trajectory.value }, { loading: false, trajectory: [] })
  })
}

for (const boundary of ['range', 'close', 'deactivate', 'chart', 'device', 'unmount', 'late']) {
  test('legacy history drawer discards stale rows on ' + boundary, async t => {
    const f = mount(t, 'Cards')
    void f.view.onPropertyAction('history', f.props.property)
    await settle()
    if (boundary !== 'late') {
      f.calls[0].resolve(page(123))
      await settle()
      f.find('history-row__action')[0].props.onClick()
      await settle()
      assert.ok(f.view.selectedHistoryRow.value)
      assert.equal(f.find('drawer').length, 1)
      assert.equal(f.find('history-detail').length, 1)
      assert.equal(f.find('dialog').length, 0)
    }
    if (boundary === 'close') f.view.historyDrawerOpen.value = false
    else if (boundary === 'chart') f.view.historyActiveTab.value = 'chart'
    else if (boundary === 'deactivate') f.visible.value = false
    else if (boundary === 'device') f.props.deviceId = 'B'
    else if (boundary === 'unmount') f.unmount()
    else f.view.historyTimeRange.value = range()
    await settle()
    if (boundary === 'late') {
      f.calls[1].resolve(page(2))
      await settle()
      f.calls[0].resolve(page(1))
      await settle()
      assert.equal(f.view.historyRows.value[0].value, '2')
    } else {
      assert.equal(f.view.selectedHistoryRow.value, null)
      assert.deepEqual(f.view.historyRows.value, [])
    }
  })
}

test('single selection follows current rows, ignores live reports and never queries on inspection', async t => {
  const f = mount(t, 'DetailModal', { open: false })
  const { calls, view, props, find } = f
  assert.equal(calls.length, 0)
  props.open = true
  await settle()
  assert.equal(calls.length, 1)
  calls[0].resolve(page(0, false))
  await settle()
  const [first, second] = find('detail-list__action')
  first.props.onClick()
  await settle()
  assert.equal(find('a-input')[0].props.value, '0')
  assert.equal(first.props['aria-expanded'], true)
  assert.notEqual(first.props['aria-controls'], second.props['aria-controls'])
  const old = view.selectedDetailRow.value
  props.property = { ...props.property, value: 1, updatedAt: 'later' }
  await settle()
  assert.equal(view.selectedDetailRow.value, old)
  second.props.onClick()
  await settle()
  assert.equal(find('history-detail').length, 1)
  assert.equal(find('a-input')[0].props.value, 'false')
  second.props.onClick()
  await settle()
  assert.equal(find('history-detail').length, 0)
  assert.equal(calls.length, 1)
  view.onPageChange(2, 8)
  await settle()
  view.openRowDetail(old)
  assert.equal(view.selectedDetailRow.value, null)
  calls[1].resolve(page(0))
  await settle()
  view.openRowDetail(old)
  assert.equal(view.selectedDetailRow.value, null)
})

test('shared property pagination preserves page sizes and requests the first page once when resizing', async t => {
  const { calls, find, view } = mount(t)
  const pager = () => find('pager')[0]?.props
  const queries = () => calls.map(({ args: [, , query] }) => [query.pageIndex, query.pageSize])
  assert.equal(pager(), undefined)
  assert.equal(view.pageSize.value, 12)
  calls[0].resolve(page(0))
  await settle()
  assert.deepEqual(pager()['page-size-options'], ['12', '24', '48', '96'])
  assert.deepEqual(queries(), [[0, 12]])
  pager().onChange(2, 12)
  await settle()
  assert.deepEqual(queries(), [[0, 12], [1, 12]])
  assert.equal(pager()['page-index'], 1)
  pager().onChange(2, 24)
  await settle()
  assert.deepEqual(queries(), [[0, 12], [1, 12], [0, 24]])
  assert.equal(pager()['page-index'], 0)
  calls.at(-1).resolve({ result: { total: 0, data: [] } })
  await settle()
  assert.equal(pager(), undefined)
})

test('query snapshots survive pagination and reset once on reopen or replacement', async t => {
  const { calls, props, view } = mount(t)
  view.onTimeRangeChange(range())
  await settle()
  assert.deepEqual(calls.at(-1).args[2].terms[0].terms[0].value, range().map(d => d.valueOf()))
  view.filterTerms.value = [{ column: 'value', termType: 'gte', value: 0 }]
  view.searchListRows(filter)
  await settle()
  view.filterTerms.value[0].value = 9
  view.onPageChange(2, 24)
  view.onPageChange(2, 24)
  await settle()
  assert.equal(calls.length, 4)
  const query = calls.at(-1).args[2]
  assert.equal(query.pageSize, 24)
  assert.equal(query.pageIndex, 1)
  assert.deepEqual(query.sorts, [{ name: 'timestamp', order: 'desc' }])
  assert.deepEqual(query.terms[1], { type: 'and', terms: filter.filter.terms })
  calls.at(-1).reject(new Error('offline'))
  await settle()
  assert.equal(view.error.value, 'offline')
  props.open = false
  await settle()
  assert.equal(view.error.value, '')
  props.open = true
  await settle()
  assert.equal(calls.length, 5)
  assert.deepEqual(view.filterTerms.value, [])
  assert.equal(view.pageSize.value, 12)
  assert.equal(view.detailRange.value, 'today')
  assert.equal(calls[4].args[2].terms.length, 1)
  assert.equal(calls[4].args[2].pageIndex, 0)
  assert.equal(calls[4].args[2].pageSize, 12)
  view.onTimeRangeChange(null)
  await settle()
  assert.ok(calls[5].args[2].terms[0].terms[0].value.every(Number.isFinite))
  props.deviceId = 'B'
  props.property = property('string')
  await settle()
  assert.equal(calls.length, 7)
  assert.deepEqual(calls.at(-1).args.slice(0, 2), ['B', 'string'])
})

test('chart and geo modes are exclusive, legal modes survive reopening and geo exits on a scalar', async t => {
  const { calls, view, props, find } = mount(t, 'DetailModal', { property: property('geoPoint') })
  calls[0].resolve(page('{"lon":0,"lat":1}'))
  await settle()
  find('detail-list__action')[0].props.onClick()
  await settle()
  assert.equal(find('json').length, 1)
  view.detailMode.value = 'trajectory'
  assert.equal(view.selectedDetailRow.value, null)
  await settle()
  assert.equal(find('plot').length, 1)
  props.open = false
  await settle()
  assert.equal(find('plot').length, 0)
  props.open = true
  await settle()
  assert.equal(view.detailMode.value, 'trajectory')
  assert.equal(calls.length, 1)
  props.property = property()
  await settle()
  assert.equal(view.detailMode.value, 'list')
  assert.equal(calls.length, 2)
  view.detailMode.value = 'chart'
  await settle()
  props.deviceId = 'B'
  await settle()
  assert.equal(view.detailMode.value, 'chart')
  assert.equal(calls.length, 2)
  view.detailMode.value = 'list'
  await settle()
  assert.equal(calls.length, 3)
})

test('history candidates preserve zero, units, fallback text, JSON and opaque protocol fields', () => {
  const { selectPropertyHistoryValue: select } = runtimeModules().load(dir + 'iotDevicePropertyDisplay.ts')
  for (const formatValue of [0, false, '', '40.53%', 'X'.repeat(300000), 'https://host/x.png']) {
    assert.equal(select({ raw: { formatValue, value: 1 }, value: 'fallback' }), formatValue)
  }
  assert.equal(select({ raw: { formatValue: null, value: false }, value: 3 }), false)
  assert.equal(select({ raw: { value: null }, value: null }), '')
  assert.equal(select({ raw: { formatValue: 'bad{' }, value: 'text' }, { type: 'object' }), 'bad{')
  const raw = { formatValue: '--', value: '{"extra":0}' }
  assert.equal(select({ raw, value: {} }, { type: 'object' }), raw.value)
  assert.equal(select({ raw, value: {} }, { type: 'string' }, 'array'), raw.value)
  assert.equal(select({ raw: { formatValue: '[]', value: [1] }, value: 2 }, {}, 'array'), '[]')
  assert.equal(select({ raw: { formatValue: 'coordinates', value: [1, 2] }, value: 2 }, { type: 'geoPoint' }), 'coordinates')
  const source = Object.freeze({ extra: false })
  assert.equal(select({ value: source }, { type: 'object' }), source)
})

test('standalone cards still preview JSON, while inline icon and row action retain distinct candidates', async t => {
  const standalone = mount(t, 'Preview', { property: { ...property('object'), value: { a: 1 } } })
  standalone.find('property-value-preview--object')[0].props.onClick()
  await settle()
  assert.equal(standalone.find('dialog').length, 1)
  const f = mount(t, 'DetailModal', { property: property('object') })
  f.calls[0].resolve({ result: { data: [{ formatValue: { formatted: 1 }, value: { value: { inner: 2 } } }] } })
  await settle()
  f.find('property-value-preview--object')[0].props.onClick()
  await settle()
  assert.deepEqual(f.view.detailValue.value, { inner: 2 })
  f.find('detail-list__action')[0].props.onClick()
  await settle()
  assert.equal(f.find('history-detail').length, 0)
  f.find('detail-list__action')[0].props.onClick()
  await settle()
  assert.deepEqual(f.view.detailValue.value, { formatted: 1 })
})

test('only the formatted file column renders a thumbnail and full history stays text', async t => {
  const f = mount(t, 'DetailModal', { property: property('file') })
  const url = 'https://example.invalid/photo.png?' + 'a'.repeat(120)
  f.calls[0].resolve(page(url))
  await settle()
  assert.equal(f.find('a-image').length, 1)
  assert.equal(f.find('a-image')[0].props.width, 40)
  assert.equal(f.find('j-ellipsis').length, 1)
  f.find('detail-list__action')[0].props.onClick()
  await settle()
  assert.equal(f.find('a-textarea')[0].props.value, url)
  assert.equal(f.find('a-textarea')[0].props.rows, 4)
  f.props.open = false
  await settle()
  assert.equal(f.find('a-image').length, 0)
})

for (const kind of ['DetailModal', 'HistoryChart', 'Trajectory', 'Cards']) {
  test(kind + ' rejects stale success, failure and finally, restores once and drops results after disposal', async t => {
    const { props, calls, view, visible, unmount } = mount(t, kind)
    const rows = view.detailRows ?? view.chartsList ?? view.trajectory ?? view.historyRows
    const loading = view.loading ?? view.historyLoading
    const error = view.error ?? view.historyError
    const response = value => page(kind === 'Trajectory' ? [value, 30] : value)
    if (kind === 'Cards') await view.onPropertyAction('history', props.property)
    await settle()
    const change = async value => {
      if (kind === 'Cards') view.historyTimeRange.value = range(value)
      else if (kind === 'DetailModal') view.onTimeRangeChange(range(value))
      else props.timeRange = range(value)
      await settle()
    }
    assert.equal(calls.length, 1)
    await change(2)
    calls[0].reject(new Error('stale'))
    await settle()
    assert.equal(loading.value, true)
    assert.equal(error.value, '')
    await change(3)
    calls[2].resolve(response(3))
    await settle()
    assert.ok(rows.value.length)
    const accepted = rows.value
    calls[1].resolve(response(2))
    await settle()
    assert.equal(rows.value, accepted)
    await change(4)
    assert.deepEqual(rows.value, [])
    calls[3].reject(new Error('offline'))
    await settle()
    assert.equal(error.value, 'offline')
    assert.equal(loading.value, false)
    await change(5)
    visible.value = false
    await settle()
    assert.equal(loading.value, false)
    await change(6)
    assert.equal(calls.length, 5)
    visible.value = true
    await settle()
    assert.equal(calls.length, 6)
    calls[4].resolve(response(5))
    await settle()
    assert.deepEqual(rows.value, [])
    assert.equal(loading.value, true)
    unmount()
    calls[5].resolve(response(6))
    await settle()
    assert.deepEqual(rows.value, [])
    assert.equal(loading.value, false)
  })
}

test('overview can open the chart without loading the list first', async t => {
  const { view, calls } = mount(t, 'DetailModal', { initialMode: 'chart' })
  await settle()
  assert.equal(view.detailMode.value, 'chart')
  assert.equal(calls.length, 0)
  view.detailMode.value = 'list'
  await settle()
  assert.deepEqual(calls.map(call => call.method), ['queryPropertyData'])
})

test('continuous lines hide markers while isolated readings stay visible', async t => {
  const { view, calls } = mount(t, 'HistoryChart')
  calls[0].resolve(page(0, 1))
  await settle()
  assert.equal(view.chartOption.value.series[0].showSymbol, false)
})

test('chart preserves numeric boundaries, aggregates and non-numeric count without phantom empty points', async t => {
  const { view, calls, props } = mount(t, 'HistoryChart')
  assert.equal(calls[0].method, 'queryPropertyNoPaging')
  assert.deepEqual(calls[0].args[2].terms[0].value, range().map(d => d.valueOf()))
  calls[0].resolve(page(0))
  await settle()
  assert.deepEqual(view.chartOption.value.series[0].data, [null, 0, null])
  const series = view.chartOption.value.series[0]
  assert.equal(series.showSymbol, true)
  assert.ok(series.symbolSize(0, { dataIndex: 1 }) > 0)
  assert.equal(series.symbolSize(null, { dataIndex: 0 }), 0)
  for (const [minutes, cycle] of [[60, '*'], [1440, '1h'], [43200, '1d']]) {
    props.timeRange = range(minutes)
    await settle()
    assert.equal(view.cycle.value, cycle)
    calls.at(-1).resolve(page())
    await settle()
    assert.deepEqual(view.chartsList.value, [])
  }
  for (const agg of ['AVG', 'MAX', 'MIN', 'COUNT']) {
    view.agg.value = agg
    void view.queryCharts()
    const { method, args } = calls.at(-1)
    assert.equal(method, 'queryPropertyAggregation')
    assert.equal(args[1].columns[0].agg, agg)
    assert.deepEqual(args[1].query, { interval: '1d', format: 'yyyy-MM-dd', from: 10000, to: range(43200)[1].valueOf() })
    calls.at(-1).resolve({ result: [{ time: 10001, double: 2 }] })
    await settle()
    assert.ok(view.chartsList.value.some(row => row.value === 2))
  }
  view.agg.value = 'AVG'
  props.property = property('string')
  props.timeRange = range()
  await settle()
  assert.equal(view.cycle.value, '1m')
  assert.equal(calls.at(-1).args[1].columns[0].agg, 'COUNT')
})

test('trajectory separates empty, single and multiple valid points in ascending time order', async t => {
  const { props, calls, view } = mount(t, 'Trajectory')
  assert.deepEqual(calls[0].args[2].sorts, [{ name: 'timestamp', order: 'asc' }])
  calls[0].resolve(page([181, 0], 'bad', [0, -91], [false, '  '], [false, 0], [0, '  '], ['', 0], [[], 0]))
  await settle()
  assert.deepEqual(view.trajectory.value, [])
  assert.equal(view.error.value, '')
  props.deviceId = 'B'
  await settle()
  calls[1].resolve(page([false, '  '], [0, 0]))
  await settle()
  assert.deepEqual(view.trajectory.value[0].path, [[0, 0]])
  assert.equal(view.canAnimate.value, false)
  const center = []
  view.onMapInit({ setZoomAndCenter: (...args) => center.push(args) })
  assert.deepEqual(center, [[15, [0, 0]]])
  props.timeRange = range(20)
  await settle()
  calls[2].resolve(page('120,30', { coordinates: [' 121 ', 31] }))
  await settle()
  assert.deepEqual(view.trajectory.value[0].path, [[120, 30], [121, 31]])
  assert.equal(view.canAnimate.value, true)
  const commands = []
  view.trajectoryPlayer.value = { start: () => commands.push('start'), pause: () => commands.push('pause'), resume: () => commands.push('resume') }
  view.startAnimation()
  view.pauseAnimation()
  assert.equal(view.paused.value, true)
  view.resumeAnimation()
  assert.equal(view.paused.value, false)
  assert.deepEqual(commands, ['start', 'pause', 'resume'])
})

test('a keyed route replacement disposes the old modal even when its API completes last', async t => {
  const f = mount(t, 'DetailModal', { routeKey: 'A' })
  const old = f.view
  f.props.deviceId = f.props.routeKey = 'B'
  await settle()
  assert.notEqual(f.view, old)
  assert.deepEqual(f.calls.map(call => call.args[0]), ['A', 'B'])
  f.calls[1].resolve(page(2))
  await settle()
  f.calls[0].resolve(page(1))
  await settle()
  assert.deepEqual(old.detailRows.value, [])
  assert.equal(f.view.detailRows.value[0].value, '2')
})

test('changes while kept alive reload only the new device, and a closed modal stays idle', async t => {
  const f = mount(t)
  f.visible.value = false
  await settle()
  f.props.deviceId = 'B'
  f.props.property = property('long')
  await settle()
  assert.equal(f.calls.length, 1)
  f.visible.value = true
  await settle()
  assert.equal(f.calls.length, 2)
  assert.deepEqual(f.calls[1].args.slice(0, 2), ['B', 'long'])
  f.visible.value = false
  await settle()
  f.props.open = false
  f.visible.value = true
  await settle()
  assert.equal(f.calls.length, 2)
  assert.equal(f.find('dialog').length, 0)
})

test('switching drawer property discards the old selection and close blocks pending writes', async t => {
  const f = mount(t, 'Cards')
  await f.view.onPropertyAction('history', property('object'))
  f.calls[0].resolve(page({ nested: [0, false] }))
  await settle()
  f.find('history-row__action')[0].props.onClick()
  await settle()
  assert.equal(f.find('json').length, 1)
  await f.view.onPropertyAction('history', property('long'))
  assert.equal(f.view.selectedHistoryRow.value, null)
  assert.equal(f.calls[1].args[1], 'long')
  f.view.historyDrawerOpen.value = false
  assert.equal(f.view.historyLoading.value, false)
  f.calls[1].resolve(page(7))
  await settle()
  assert.deepEqual(f.view.historyRows.value, [])
})
