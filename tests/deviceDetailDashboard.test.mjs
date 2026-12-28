import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const vue = require('vue'), { build } = require('esbuild')
const root = fileURLToPath(new URL('../', import.meta.url))
const group = path.join(root, 'visDashboard/DeviceDetail')
const core = path.resolve(root, '../../jetlinks-web-core/src')
const kinds = ['ActiveDuration', 'Upstream', 'Downstream', 'Traffic', 'MessageTrend', 'Properties', 'RecentAlarms']
const widgetKinds = [...kinds, 'Metrics']
const tick = async () => { await vue.nextTick(); await new Promise(setImmediate) }
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b }); return { promise, resolve, reject } }
let code
async function bundle() {
  if (code) return code
  const imports = widgetKinds.map(kind => `import * as ${kind} from ${JSON.stringify(path.join(group, kind, 'index.ts'))}`).join('\n')
  const result = await build({ stdin: { contents: `
    export * from ${JSON.stringify(path.join(group, 'shared.ts'))}
    export * from ${JSON.stringify(path.join(group, 'hooks/resourcePool.ts'))}
    export * from ${JSON.stringify(path.join(group, 'hooks/context.ts'))}
    export * from ${JSON.stringify(path.join(group, 'hooks/useDeviceDetailWidget.ts'))}
    export * from ${JSON.stringify(path.join(group, 'hooks/deviceDetailLayout.ts'))}
    export * from ${JSON.stringify(path.join(group, 'hooks/deviceDetailSources.ts'))}
    export * from ${JSON.stringify(path.join(group, 'services/summary.ts'))}
    export * from ${JSON.stringify(path.join(group, 'services/alarms.ts'))}
    export * from ${JSON.stringify(path.join(group, 'services/properties.ts'))}
    export { provideDashboardObject } from ${JSON.stringify(path.join(core, 'components/DashBoardCanvas/object-context.ts'))}
    export { loadDashboardCatalog } from ${JSON.stringify(path.join(core, 'components/DashBoardCanvas/discovery/catalog.ts'))}
    export { normalizeGridItem } from ${JSON.stringify(path.join(core, 'components/DashBoardCanvas/utils/layout.ts'))}
    ${imports}
    export const entries = { ${widgetKinds.join(',')} }
  `, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external',
    alias: { '@jetlinks-web-core/object-capability': path.join(core, 'object-capability') },
    tsconfigRaw: { compilerOptions: {} }, plugins: [{ name: 'device-detail-boundaries', setup(api) {
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/DashBoardCanvas\/object-context$/ },
        () => ({ path: path.join(core, 'components/DashBoardCanvas/object-context.ts') }))
      api.onResolve({ filter: /^vue-router$/ }, () => ({ path: 'route', namespace: 'boundary' }))
      api.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'api', namespace: 'boundary' }))
      api.onResolve({ filter: /views\/device\/alarm\/service$/ }, () => ({ path: 'levels', namespace: 'boundary' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/(store\/user|utils\/project-runtime|utils\/request-context)$/ }, args => ({ path: args.path, namespace: 'boundary' }))
      api.onLoad({ filter: /.*/, namespace: 'boundary' }, args => ({ contents: args.path === 'route' ? 'export const useRoute=()=>context.route' : args.path === 'api'
        ? `export const iotDeviceDetailRealApi=context.api;export const formatApiTime=value=>value===undefined?'--':String(value);export const subscribeDeviceProperties=(...args)=>context.subscribe(...args)`
        : args.path === 'levels' ? 'export const queryDefaultAlarmLevels=()=>context.levels()'
          : args.path.endsWith('/user') ? 'export const useUserStore=()=>context.user'
            : args.path.endsWith('/project-runtime') ? 'export const getProjectCodeFromLocation=()=>context.project.value'
              : 'export const getBaseApi=()=>context.baseApi.value', loader: 'js' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/locales$/ }, () => ({ path: 'locale', namespace: 'boundary-locale' }))
      api.onLoad({ filter: /.*/, namespace: 'boundary-locale' }, () => ({ contents: `export default {global:{t:key=>key,locale:{value:'zh'}}}`, loader: 'js' }))
      api.onResolve({ filter: /Metrics\/thumbnail\.svg\?url$/ }, () => ({ path: 'metrics-thumbnail', namespace: 'thumbnail' }))
      api.onLoad({ filter: /.*/, namespace: 'thumbnail' }, () => ({ contents: `export default '/metrics.svg'`, loader: 'js' }))
      api.onResolve({ filter: /\.vue$/ }, args => ({ path: args.path, namespace: 'sfc' }))
      api.onLoad({ filter: /.*/, namespace: 'sfc' }, () => ({ contents: 'export default {}', loader: 'js' }))
    } }] })
  code = result.outputFiles[0].text
  return code
}
const zero = () => ({ activeDuration: { total: 0, buckets: [] }, upstream: { total: 0, buckets: [] }, downstream: { total: 0, buckets: [] }, traffic: { total: 0, upstreamBytes: 0, downstreamBytes: 0, buckets: [] } })
async function fixture() {
  const calls = [], subscriptions = []
  const context = {
    calls, subscriptions, deviceId: vue.ref('A'), properties: vue.ref([]),
    user: vue.reactive({ userInfo: { id: 'user-a' } }), route: vue.reactive({ fullPath: '/', params: {}, query: {} }), project: vue.ref('project-a'), baseApi: vue.ref('/api'),
    api: {
      queryOverviewSummary: async data => { calls.push(['summary', data]); return { success: true, result: zero() } },
      queryAlarmByDevice: async data => { calls.push(['alarms', data]); return { result: { data: [] } } },
      getDeviceDetail: async id => { calls.push(['detail', id]); return { result: { productId: 'P', metadata: { properties: [] } } } },
      queryDashboard: async data => { calls.push(['properties', data]); return { result: [] } },
    },
    levels: async () => { calls.push(['levels']); return [{ value: 1, label: 'High' }] },
    subscribe: (...args) => { const entry = { args, disposed: false }; subscriptions.push(entry); return { unsubscribe() { entry.disposed = true } } },
  }
  const module = { exports: {} }
  Function('module', 'exports', 'require', 'context', await bundle())(module, module.exports, require, context)
  return Object.assign(context, { lib: module.exports })
}
const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [] }), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text }, patchProp() {},
  parentNode: node => node.parent,
  nextSibling: node => node?.parent?.children?.[node.parent.children.indexOf(node) + 1] ?? null,
  remove(node) { const siblings = node?.parent?.children; if (siblings) { const index = siblings.indexOf(node); if (index >= 0) siblings.splice(index, 1) } },
  insert(node, parent, anchor) { parent.children ??= []; const previous = node.parent?.children; if (previous) { const i = previous.indexOf(node); if (i >= 0) previous.splice(i, 1) } node.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at >= 0) parent.children.splice(at, 0, node); else parent.children.push(node) },
})
function mount(context, consumers, { host = true, object, deviceId = 'standalone', range } = {}) {
  const states = {}, edits = {}, infos = {}, ranges = {}
  const children = consumers.map((kind, index) => ({ setup() {
    edits[index] = vue.ref(false)
    infos[index] = vue.ref({ componentProps: { [context.lib.typeOf(kind)]: { deviceId, refreshSeconds: 0 } } })
    ranges[index] = vue.ref(range)
    states[index] = context.lib.useDeviceDetailWidget(kind, infos[index], edits[index], ranges[index])
    return () => null
  } }))
  const app = renderer.createApp({ setup() {
    if (host) context.lib.provideDeviceDetailContext(context.deviceId, context.properties)
    if (object) context.lib.provideDashboardObject(object)
    return () => children.map(child => vue.h(child))
  } })
  app.mount({ children: [] })
  return { states, edits, infos, ranges, stop: () => app.unmount() }
}

test('eight independent entries satisfy the real core discovery export contract', async () => {
  const { lib } = await fixture()
  const entries = Object.fromEntries(widgetKinds.map(kind => [`device-manager-ui/visDashboard/DeviceDetail/${kind}`, async () => lib.entries[kind]]))
  const result = await lib.loadDashboardCatalog(new Map([['device-manager-ui', { 'visDashboard/DeviceDetail': { name: 'Device detail', directory: 'visDashboard', sort: 1, entries } }]]), { modules: ['device-manager-ui'], groups: ['device-manager-ui/visDashboard/DeviceDetail'] })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(Object.keys(result.catalog.components).sort(), widgetKinds.map(lib.typeOf).sort())
  assert.equal(result.catalog.components.deviceDetailMetrics.defaultConfig.componentProps.deviceDetailMetrics.refreshSeconds, 0)
  for (const definition of Object.values(result.catalog.components)) {
    assert.equal(definition.configs.length, 1)
    assert.ok(definition.defaultConfig.componentProps[definition.defaultConfig.type])
  }
})

test('personal dashboard resolves its default metrics widget when the host still serves the old glob catalog', async () => {
  const { lib } = await fixture()
  const module = 'device-manager-ui', group = 'visDashboard/DeviceDetail'
  const metricsEntry = `${module}/${group}/Metrics`
  const entries = Object.fromEntries(kinds.map(kind => [`${module}/${group}/${kind}`, async () => lib.entries[kind]]))
  const source = { name: 'Device detail', directory: 'visDashboard', sort: 1, entries }
  const scope = { modules: [module], groups: [lib.deviceDetailGroupId] }
  const original = new Map([[module, { [group]: source }]])
  assert.equal((await lib.loadDashboardCatalog(original, scope)).catalog.components.deviceDetailMetrics, undefined)
  for (const hostEntries of [entries, { ...entries, [metricsEntry]: async () => lib.entries.Metrics }]) {
    const supplied = new Map([[module, { [group]: { ...source, entries: hostEntries } }]])
    const result = await lib.loadDashboardCatalog(lib.deviceDetailSources(supplied), scope)
    assert.deepEqual(result.errors, [])
    assert.deepEqual(Object.keys(result.catalog.components).sort(), widgetKinds.map(lib.typeOf).sort())
    assert.equal(result.catalog.components.deviceDetailMetrics.thumbnail, '/metrics.svg')
    assert.equal(supplied.get(module)[group].entries, hostEntries, 'the shared source is not mutated')
  }
})

test('device overview is a reusable object page and keeps the detail tab as a thin adapter', () => {
  const page = readFileSync(path.join(root, 'objectPages.ts'), 'utf8')
  const host = readFileSync(path.join(root, 'components/DeviceOverview/DeviceOverview.vue'), 'utf8')
  const detail = readFileSync(path.join(root, 'views/device/list/components/device-detail/IotDeviceOverviewTab.vue'), 'utf8')
  assert.match(page, /'device:overview'/)
  assert.match(page, /objectTypes: \['device'\]/)
  assert.match(page, /default: true/)
  assert.match(host, /props\.active && !props\.preview \? props\.deviceId : ''/)
  assert.match(host, /scroll-mode="page"/)
  assert.match(detail, /<DeviceOverview :device-id="device\.id" :properties="properties" \/>/)
  assert.doesNotMatch(detail, /useDeviceDetailDashboard/)
})

test('property snapshots retain typed raw values beside their legacy display text', async () => {
  const { lib } = await fixture()
  const rows = [{ id: 'mode', identifier: 'mode', name: 'Mode', value: '--', dataType: 'enum', accessMode: 'none', writable: false, updatedAt: '--', groupId: '__default__', groupName: '', description: '', tone: 'stale' }]
  lib.mergeProperty(rows, { property: 'mode', value: false, formatValue: 'Closed', timestamp: 1 })
  assert.equal(rows[0].value, 'Closed')
  assert.equal(rows[0].rawValue, false)
  assert.equal(rows[0].hasValue, true)
  lib.mergeProperty(rows, { property: 'mode', formatValue: 'Unavailable', timestamp: 2 })
  assert.equal(rows[0].value, 'Unavailable')
  assert.equal(rows[0].hasValue, false)
  assert.equal(rows[0].rawValue, undefined, 'a format-only update cannot retime the previous raw sample')

  const caseSensitive = [
    { ...rows[0], id: 'A', identifier: 'A', value: '--' },
    { ...rows[0], id: 'a', identifier: 'a', value: '--' },
  ]
  lib.mergeProperty(caseSensitive, { property: 'a', value: 1, timestamp: 3 })
  assert.equal(caseSensitive[0].value, '--')
  assert.equal(caseSensitive[1].value, '1')
  const legacy = [{ ...rows[0], id: 'Temperature', identifier: 'Temperature', value: '--' }]
  lib.mergeProperty(legacy, { property: 'temperature', value: 2, timestamp: 4 })
  assert.equal(legacy[0].value, '2', 'case-insensitive fallback remains available only for one candidate')
  const ambiguous = [{ ...rows[0], id: 'Foo', value: '--' }, { ...rows[0], id: 'fOO', value: '--' }]
  lib.mergeProperty(ambiguous, { property: 'foo', value: 3, timestamp: 5 })
  assert.deepEqual(ambiguous.map(item => item.value), ['--', '--'])
})

test('personal layouts retain compact stats, grouped details and message trend before the new metrics widget', async () => {
  const { lib } = await fixture()
  for (const width of [360, 639, 640, 839, 840, 899, 900, 1600]) {
    const layout = lib.buildDeviceDetailLayout(width).map(({ kind, grid }) => ({ kind, ...lib.normalizeGridItem(grid, 24) }))
    assert.equal(layout.length, 8)
    assert.deepEqual(layout.map(item => item.kind), widgetKinds)
    for (const a of layout) for (const b of layout) if (a !== b) assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y))
    for (let y = 0; y < Math.max(...layout.map(i => i.y + i.h)); y++) assert.equal(layout.filter(i => i.y <= y && i.y + i.h > y).reduce((n, i) => n + i.w, 0), 24)
    const propertiesCell = layout.find(i => i.kind === 'Properties')
    const alarmsCell = layout.find(i => i.kind === 'RecentAlarms')
    const trendCell = layout.find(i => i.kind === 'MessageTrend')
    const metrics = layout.find(i => i.kind === 'Metrics')
    assert.equal(metrics.y, trendCell.y + trendCell.h)
    assert.equal(metrics.w, 24)
    assert.equal(trendCell.x, 0)
    assert.equal(trendCell.w, 24)
    assert.ok(propertiesCell.y < trendCell.y && alarmsCell.y < trendCell.y)
    assert.equal(propertiesCell.x, 0)
    if (width >= 900) {
      assert.equal(alarmsCell.x, 12)
      assert.equal(propertiesCell.y, alarmsCell.y)
    } else {
      assert.equal(alarmsCell.x, 0)
      assert.equal(alarmsCell.y, propertiesCell.y + propertiesCell.h)
    }
  }
})

test('five metrics consumers share one summary; host property data needs no second device query', async () => {
  const context = await fixture(), view = mount(context, kinds)
  await tick()
  assert.equal(context.calls.filter(([kind]) => kind === 'summary').length, 1)
  assert.equal(context.calls.filter(([kind]) => kind === 'alarms').length, 1)
  assert.equal(context.calls.filter(([kind]) => kind === 'levels').length, 1)
  assert.equal(context.calls.some(([kind]) => ['detail', 'properties'].includes(kind)), false)
  for (const state of Object.values(view.states)) assert.equal(state.error.value, false)
  context.properties.value = [{ id: 't', focused: true, value: '0' }, { id: 'hidden', focused: false }]
  assert.equal(view.states[5].properties.value.length, 2, 'host overview rows already include group fallbacks')
  view.stop()
})

test('switching devices discards late summary/alarms and keeps the new identity', async () => {
  const context = await fixture(), pending = []
  context.api.queryOverviewSummary = data => { const item = deferred(); pending.push({ ...item, id: data.filter.terms[0].value }); return item.promise }
  const view = mount(context, ['ActiveDuration', 'MessageTrend'])
  await tick(); context.deviceId.value = 'B'; await tick()
  assert.deepEqual(pending.map(i => i.id), ['A', 'B'])
  pending[1].resolve({ result: { ...zero(), upstream: { total: 8, buckets: [] } } }); await tick()
  pending[0].resolve({ result: { ...zero(), upstream: { total: 999, buckets: [] } } }); await tick()
  assert.equal(view.states[0].summary.value.upstream.total, 8)
  assert.equal(view.states[1].summary.value.upstream.total, 8)
  assert.equal(view.states[0].deviceId.value, 'B')
  view.stop()
})

test('each card follows the dashboard device unless explicitly configured and ignores non-device objects', async t => {
  const context = await fixture(), object = vue.ref({ type: 'device', id: 'A' })
  const view = mount(context, kinds, { host: false, object, deviceId: '' })
  t.after(view.stop)
  const ids = () => Object.values(view.states).map(state => state.deviceId.value)
  await tick()
  assert.deepEqual(ids(), kinds.map(() => 'A'))
  assert.ok(context.calls.some(([kind, id]) => kind === 'detail' && id === 'A'))
  assert.equal(context.calls.filter(([kind]) => kind === 'summary').length, 1)

  view.infos[0].value.componentProps[context.lib.typeOf(kinds[0])].deviceId = 'explicit'
  object.value = { type: 'device', id: 'B' }
  await tick()
  assert.deepEqual(ids(), ['explicit', ...kinds.slice(1).map(() => 'B')])
  assert.ok(context.calls.some(([kind, id]) => kind === 'detail' && id === 'B'))

  object.value = { type: 'product', id: 'P' }
  await tick()
  assert.deepEqual(ids(), ['explicit', ...kinds.slice(1).map(() => '')])
  assert.equal(context.calls.some(([kind, id]) => kind === 'detail' && id === 'P'), false)
})

test('account/project changes clear old data, and zero data differs from failure and retry', async () => {
  const context = await fixture(), view = mount(context, ['Upstream'])
  await tick(); assert.equal(view.states[0].summary.value.upstream.total, 0)
  context.api.queryOverviewSummary = async () => { throw Error('HTTP 403') }
  context.project.value = 'project-b'; await tick()
  assert.equal(view.states[0].error.value, true)
  assert.equal(view.states[0].summary.value, undefined)
  context.api.queryOverviewSummary = async () => ({ result: zero() })
  await view.states[0].retry(); await tick()
  assert.equal(view.states[0].error.value, false)
  assert.equal(view.states[0].summary.value.upstream.total, 0)
  context.user.userInfo.id = 'user-b'; await tick()
  assert.equal(view.states[0].loading.value, false)
  view.stop()
})

test('preview and missing device make no requests and preview does not open property subscriptions', async () => {
  const context = await fixture(); context.deviceId.value = ''
  const view = mount(context, kinds)
  await tick(); assert.equal(context.calls.length, 0)
  for (const edit of Object.values(view.edits)) edit.value = true
  await tick(); assert.equal(context.calls.length, 0)
  assert.equal(view.states[0].summary.value.upstream.total > 0, true)
  assert.equal(view.states[5].properties.value.length >= 3, true)
  assert.equal(view.states[5].properties.value.filter(row => row.groupId === 'environment' && row.valueType?.unit === '℃').length, 2)
  assert.equal(context.subscriptions.length, 0)
  view.stop()
})

test('standalone properties load selected definitions, preserve zero and subscribe once for repeated updates', async () => {
  const context = await fixture()
  context.api.getDeviceDetail = async () => ({ result: { productId: 'P', productMetadata: { properties: [
    { id: 'temperature', name: 'Temperature', valueType: { type: 'double', unit: { symbol: '℃' } }, expands: { isKeyMetric: true } }, { id: 'hidden' },
  ] } } })
  context.api.queryDashboard = async () => ({ result: [{ data: { value: { property: 'temperature', value: 0 }, timestamp: 1 } }] })
  const view = mount(context, ['Properties'], { host: false })
  await tick(); assert.equal(view.states[0].properties.value.length, 2)
  assert.equal(view.states[0].properties.value[0].value, '0')
  assert.equal(view.states[0].properties.value[0].unit, '℃')
  assert.equal(context.subscriptions.length, 1)
  context.subscriptions[0].args[3]({ property: 'temperature', value: 12, timestamp: 2 }); await tick()
  context.subscriptions[0].args[3]({ property: 'temperature', value: 13, timestamp: 3 }); await tick()
  assert.equal(view.states[0].properties.value[0].value, '13')
  assert.equal(context.subscriptions.length, 1)
  view.stop(); assert.equal(context.subscriptions[0].disposed, true)
})

test('alarm query preserves source device and maps enum levels without duplicate initial requests', async () => {
  const context = await fixture()
  context.api.queryAlarmByDevice = async data => { context.calls.push(['alarms', data]); return { result: { data: [{ id: 'one', alarmName: 'Temperature', alarmTime: 1000, handleTime: 61000, level: { value: 1, text: 'Level one' }, state: { value: 'normal' } }] } } }
  const rows = await context.lib.loadAlarms('device-A', 4)
  assert.equal(rows[0].level, 'High'); assert.equal(rows[0].duration, '1.0 min')
  const query = context.calls.find(([kind]) => kind === 'alarms')[1]
  assert.deepEqual(query.terms[0].terms, [{ column: 'sourceId', value: 'device-A', termType: 'eq' }, { column: 'targetType', value: 'device', termType: 'eq' }])
})

test('alarm overview makes only the warning query and keeps the total, empty result and failure distinct', async () => {
  const context = await fixture()
  context.api.queryAlarmByDevice = async query => {
    context.calls.push(['alarms', query])
    return { result: { total: 9, data: [{ id: 'current', alarmName: 'CPU', alarmTime: 1000, state: { value: 'warning' }, level: 1 }] } }
  }
  const overview = await context.lib.loadAlarmOverview('device-A', 4)
  assert.equal(overview.currentTotal, 9, 'pagination total must not be inferred from the limited current rows')
  assert.deepEqual(overview.current.map(item => item.id), ['current'])
  const queries = context.calls.filter(([kind]) => kind === 'alarms').map(([, query]) => query)
  assert.equal(queries.length, 1, 'the overview never loads a second page of all alarm states')
  assert.equal(queries[0].pageSize, 4)
  assert.deepEqual(queries[0].sorts, [{ name: 'alarmTime', order: 'desc' }])
  assert.deepEqual(queries[0].terms[0].terms, [
    { column: 'sourceId', value: 'device-A', termType: 'eq' },
    { column: 'targetType', value: 'device', termType: 'eq' },
    { column: 'state', value: 'warning', termType: 'eq' },
  ])

  context.api.queryAlarmByDevice = async () => ({ result: { total: 0, data: [] } })
  assert.deepEqual(await context.lib.loadAlarmOverview('device-A', 4), { currentTotal: 0, current: [] })

  const currentPage = Array.from({ length: 4 }, (_, index) => ({ id: `current-${index}`, alarmName: 'CPU', alarmTime: 1000, state: { value: 'warning' }, level: 1 }))
  context.api.queryAlarmByDevice = async () => ({ result: { data: currentPage } })
  const unknownTotal = await context.lib.loadAlarmOverview('device-A', 4)
  assert.equal(unknownTotal.current.length, 4)
  assert.equal(unknownTotal.currentTotal, undefined, 'the current page size is not a total')
  context.api.queryAlarmByDevice = async () => ({ result: { total: null, data: currentPage } })
  assert.equal((await context.lib.loadAlarmOverview('device-A', 4)).currentTotal, undefined, 'null total is unknown, not zero')

  context.api.queryAlarmByDevice = async () => ({ success: false, message: 'forbidden' })
  await assert.rejects(() => context.lib.loadAlarmOverview('device-A', 4), /Device detail query failed/)
})

test('summary request keeps natural day, device filter, zero and existing duration data', async () => {
  const { lib } = await fixture()
  const query = lib.buildSummaryParams('device-A', require('dayjs')('2026-10-22T12:00:00'))
  assert.equal(query.limit, 24); assert.equal(query.groupByTime.interval, '1h')
  assert.equal(query.filter.terms[0].value, 'device-A')
  assert.equal(Number(query.groupByTime.to.split('.')[0]) - Number(query.groupByTime.from.split('.')[0]), 86400000 - 1)
  assert.equal(lib.normalizeSummary({ result: { ...zero(), activeDuration: { total: 9425400000 } } }).activeDuration.total, 9425400000)
  assert.throws(() => lib.normalizeSummary({ success: false, result: zero() }))
  assert.throws(() => lib.normalizeSummary({ result: {} }))
})

test('communication summary ranges use rolling windows and preserve the legacy natural-day request', async () => {
  const context = await fixture(), { lib } = context
  const now = require('dayjs')('2026-10-22T12:34:56.789')
  const numericRange = range => {
    const query = lib.buildSummaryParams('device-A', now, range)
    return { ...query, from: Number(query.groupByTime.from.split('.')[0]), to: Number(query.groupByTime.to.split('.')[0]) }
  }
  const hour = numericRange('1h')
  assert.equal(hour.groupByTime.interval, '1m'); assert.equal(hour.limit, 60)
  assert.equal(require('dayjs')(hour.from).second(), 0)
  assert(hour.to >= hour.from + 59 * 60 * 1000 && hour.to < hour.from + 60 * 60 * 1000)
  const day = numericRange('24h')
  assert.equal(day.groupByTime.interval, '1h'); assert.equal(day.limit, 24)
  assert.equal(require('dayjs')(day.from).minute(), 0)
  assert.equal(require('dayjs')(day.from).second(), 0)
  assert(day.to >= day.from + 23 * 60 * 60 * 1000 && day.to < day.from + 24 * 60 * 60 * 1000)
  const week = numericRange('7d')
  assert.equal(week.groupByTime.interval, '1d'); assert.equal(week.limit, 7)
  assert.equal(require('dayjs')(week.from).hour(), 0)
  assert.equal(require('dayjs')(week.from).minute(), 0)
  assert(week.to >= week.from + 6 * 24 * 60 * 60 * 1000 && week.to < week.from + 7 * 24 * 60 * 60 * 1000)
  const legacy = lib.buildSummaryParams('device-A', now)
  assert.equal(legacy.groupByTime.interval, '1h'); assert.equal(legacy.limit, 24)
  assert.equal(Number(legacy.groupByTime.to.split('.')[0]) - Number(legacy.groupByTime.from.split('.')[0]), 86400000 - 1)

  await lib.loadSummary('device-A', '7d')
  const [, request] = context.calls.find(([kind]) => kind === 'summary')
  assert.equal(request.limit, 7)
})

test('communication range owns its pooled summary identity and isolates range switches', async () => {
  const context = await fixture(), pending = []
  context.api.queryOverviewSummary = query => {
    const item = deferred()
    pending.push({ query, ...item })
    return item.promise
  }
  const mounted = mount(context, ['MessageTrend'], { range: '24h' })
  await tick()
  const firstIdentity = mounted.states[0].identity.value
  assert.equal(pending[0].query.limit, 24)
  mounted.ranges[0].value = '7d'
  await tick()
  assert.notEqual(mounted.states[0].identity.value, firstIdentity)
  assert.equal(pending[1].query.limit, 7)
  pending[0].resolve({ result: zero() }); await tick()
  assert.equal(mounted.states[0].summary.value, undefined, 'late prior-range data cannot overwrite the active range')
  pending[1].resolve({ result: zero() }); await tick()
  assert.equal(mounted.states[0].summary.value?.window?.range, '7d')
  mounted.stop()
})

test('last consumer releases polling and ignores pending results after teardown', async () => {
  const { lib } = await fixture(), pool = lib.createResourcePool(), pending = deferred()
  const results = []; const stop = pool.subscribe('A', 0, () => pending.promise, value => results.push(value))
  await tick(); stop(); pending.resolve(12); await tick()
  assert.equal(results.some(item => item.data === 12), false)
  pool.dispose()
})

test('resource pool background refresh keeps existing data visible and retains stale data on refresh failure', async () => {
  const { lib } = await fixture(), pool = lib.createResourcePool()
  let attempt = 0
  const calls = []
  const stop = pool.subscribe('S', 0, () => {
    attempt += 1
    if (attempt === 1) return Promise.resolve({ total: 5 })
    return Promise.reject(new Error('network blip'))
  }, state => calls.push({ ...state }))
  await tick()
  assert.equal(calls.at(-1).loading, false)
  assert.equal(calls.at(-1).refreshing, false)
  assert.deepEqual(calls.at(-1).data, { total: 5 })
  assert.equal(typeof calls.at(-1).updatedAt, 'number')

  await pool.refresh('S')
  const duringRefresh = calls.find(item => item.refreshing)
  assert.ok(duringRefresh)
  assert.equal(duringRefresh.loading, false)
  assert.deepEqual(duringRefresh.data, { total: 5 })
  assert.equal(calls.at(-1).error, true)
  assert.deepEqual(calls.at(-1).data, { total: 5 })
  stop(); pool.dispose()
})

test('standalone properties preview two representatives per group when no key metric is marked', async () => {
  const context = await fixture()
  context.api.getDeviceDetail = async () => ({ result: { productId: 'P', productMetadata: { properties: [
    { id: 'p1', name: 'P1' }, { id: 'p2', name: 'P2' }, { id: 'p3', name: 'P3' }, { id: 'p4', name: 'P4' }, { id: 'p5', name: 'P5' },
  ] } } })
  context.api.queryDashboard = async () => ({ result: [] })
  const view = mount(context, ['Properties'], { host: false })
  await tick()
  assert.deepEqual(view.states[0].properties.value.map(item => item.id), ['p1', 'p2'])
  assert.equal(view.states[0].propertyMode.value, 'preview')
  assert.equal(view.states[0].totalPropertyCount.value, 5)
  view.stop()
})
