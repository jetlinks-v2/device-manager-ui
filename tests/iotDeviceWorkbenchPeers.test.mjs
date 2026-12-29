import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate as flush } from 'node:timers/promises'
import test from 'node:test'
import { transformSync } from 'esbuild'
import ts from 'typescript'
import * as vue from 'vue'
import { parse } from 'vue/compiler-sfc'
import { createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { detailComponents } from './helpers/detailComponents.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const src = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
const series = value => [
  { key: 'uplink', points: [{ label: 'a', value }, { label: 'b', value: 0 }] },
  { key: 'onlineRate', points: [{ label: 'a', value: value + 1 }] },
]

function metrics(t) {
  const calls = [], counts = [], summaries = []
  const collect = list => input => new Promise((resolve, reject) => list.push({ input, resolve, reject }))
  const modules = runtimeModules({
    '../api/device': { countDevice_api: collect(counts) },
    '../api/deviceGroup': { getDeviceSummary_api: collect(summaries), queryAllDeviceTrend_api: collect(calls) },
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const view = scope.run(modules.load('components/useIotDeviceOverviewMetrics.ts').useIotDeviceOverviewMetrics)
  function summary(index, value) {
    counts[index * 2].resolve(value)
    counts[index * 2 + 1].resolve(value / 2)
    summaries[index].resolve({ online: value / 2, offline: 0, onlineRate: 0 })
  }
  return { view, scope, calls, counts, summaries, summary }
}

test('作用域释放后合并读取、局部趋势、统计和 loading 均不得迟写或发起新请求', async t => {
  const { view, scope, calls, counts, summary } = metrics(t)
  const jobs = [view.load(), view.loadMessageTrend('7d'), view.loadOnlineRateTrend('30d')]
  scope.stop()
  const loading = view.loading.value
  summary(0, 6)
  calls.forEach(c => c.resolve(series(7)))
  await Promise.all(jobs)
  assert.deepEqual([view.totalCount.value, view.onlineCount.value, view.disabledCount.value, view.messageTrend.value,
    view.onlineRateTrend.value, view.loading.value], [0, 0, 0, [], [], loading])
  void view.load()
  void view.loadMessageTrend('7d')
  void view.loadOnlineRateTrend('30d')
  assert.deepEqual([calls.length, counts.length], [3, 2])
})

test('同范围只读一次，各曲线独立认领，全量刷新优先于同范围的旧局部请求', async t => {
  const { view, calls, counts, summary } = metrics(t)
  const first = view.load()
  const message = view.loadMessageTrend('7d')
  assert.deepEqual(calls.map(c => c.input), ['24h', '7d'])
  assert.deepEqual(counts.map(c => c.input), [undefined, { terms: [{ column: 'state', termType: 'eq', value: 'notActive' }] }])
  calls[1].resolve(series(7))
  calls[0].resolve(series(24))
  summary(0, 8)
  await Promise.all([first, message])
  assert.deepEqual([view.messageTotal.value, view.messagePeak.value, view.messageAverage.value,
    view.onlineRateTrend.value[0].value, view.onlineRate.value], [7, 7, 4, 25, 50])
  const local = view.loadOnlineRateTrend('30d')
  const full = view.load('7d', '30d')
  assert.deepEqual(calls.slice(2).map(c => c.input), ['30d', '7d', '30d'])
  calls[3].resolve(series(3))
  calls[4].resolve(series(4))
  summary(1, 10)
  await full
  calls[2].resolve(series(9))
  await local
  assert.deepEqual([view.messageTotal.value, view.onlineRateTrend.value[0].value], [3, 5])
})

test('旧批失败不关闭新 loading，局部失败清空对应范围，不污染另一条趋势或摘要', async t => {
  const { view, calls, counts, summaries, summary } = metrics(t)
  const a = view.load()
  const b = view.load('7d', '30d')
  summary(0, 2)
  calls[0].reject(Error('late'))
  await a
  assert.equal(view.loading.value, true)
  counts[2].resolve(42)
  counts[3].reject(Error('disabled'))
  summaries[1].resolve({ online: 17, onlineRate: 40.476 })
  calls[1].resolve(series(3))
  calls[2].resolve(series(4))
  await b
  assert.deepEqual([view.loading.value, view.totalCount.value, view.disabledCount.value, view.onlineRate.value], [false, 42, 0, 40.5])
  const failed = view.loadMessageTrend('24h')
  calls[3].reject(Error('offline'))
  await failed
  assert.deepEqual([view.messageTrend.value, view.onlineRateTrend.value], [[], series(4)[1].points])
  const rate = view.loadOnlineRateTrend('7d')
  calls[4].reject(Error('offline'))
  await rate
  assert.deepEqual(view.onlineRateTrend.value, [])
})

// 工厂家族只允许类型导入。直接在没有模块依赖、DOM、翻译单例的环境调用。
function pure(path) {
  const module = { exports: {} }
  const { code } = transformSync(src(path), { loader: 'ts', format: 'cjs' })
  new Function('module', 'exports', 'require', code)(module, module.exports, name => assert.fail('运行时依赖 ' + name))
  return module.exports
}

test('纯工厂保留零值、空数组七点形状、单点与百分比坐标、格式化和占位', () => {
  const { trendChart, connectionMetrics, statusDistribution, formatStatValue, trendIcon } = pure('utils/iotDeviceWorkbenchMetrics.ts')
  const empty = trendChart([])
  assert.deepEqual(empty.values, Array(7).fill(0))
  assert.deepEqual([empty.points[0], empty.points[6]], [{ label: '', x: 34, y: 148 }, { label: '', x: 494, y: 148 }])
  empty.values[0] = 7
  assert.equal(trendChart([]).values[0], 0)
  assert.deepEqual(trendChart([{ label: 'now', value: 25 }], 100).points, [{ label: 'now', x: 34, y: 118 }])
  assert.deepEqual(trendChart(series(7)[0].points).points.map(p => p.y), [28, 148])
  assert.deepEqual(connectionMetrics(k => k).map(m => m.value), ['0', '0', '0', '0'])
  assert.deepEqual(statusDistribution(k => k, { total: 0, online: 0, offline: 0, disabled: 0 }).map(r => r.percent), [0, 0, 0])
  assert.deepEqual([formatStatValue(0), formatStatValue(2345)], ['0', '2,345'])
  assert.deepEqual(['up', 'down', 'flat'].map(trendIcon), ['RiseOutlined', 'FallOutlined', 'StockOutlined'])
})

test('配置按实例生成，模板筛选与抽屉只写本地草稿，保存反馈不跨实例', () => {
  const { createWorkbenchConfig } = pure('utils/iotDeviceWorkbench.ts')
  const config = createWorkbenchConfig(k => k)
  assert.equal(config.availableWidgetTemplates.length, 9)
  assert.deepEqual(config.dashboardViews.map(v => v.key), ['ops', 'realtime'])
  const { useIotDeviceWorkbenchLayout } = runtimeModules().load('components/useIotDeviceWorkbenchLayout.ts')
  const one = useIotDeviceWorkbenchLayout(k => k), two = useIotDeviceWorkbenchLayout(k => k)
  assert.deepEqual(one.activeDashboardWidgets.value.map(w => w.kind), ['alarm-trend', 'alert-top', 'alert-rank'])
  one.activeDashboardView.value = 'realtime'
  one.openComponentPanel()
  one.addWidget('command-success')
  const id = one.selectedWidgetId.value
  one.selectWidget(id)
  one.updateWidget(id, { title: '测试', size: 'compact', config: { metric: 'custom' } })
  assert.deepEqual([one.selectedWidget.value.title, one.selectedWidget.value.config.chart, one.activeDashboardWidgets.value.length],
    ['测试', 'gauge', 2])
  one.removeWidget(id)
  assert.equal(one.activeDashboardWidgets.value.length, 1)
  one.openPageSettings()
  one.updatePageSettings({ name: '新页面', scope: 'team' })
  assert.equal(one.componentPanelTitle.value, '新页面')
  for (const scope of ['team', 'personal']) {
    one.saveLayout(scope)
    assert.equal(one.layoutFeedback.value, 'IotWorkbench.feedback.' + scope + 'Saved')
  }
  assert.equal(two.layoutFeedback.value, '')
  assert.equal(two.activeDashboardView.value, 'ops')
  assert.equal(two.pageSettings.scope, 'personal')
})

test('真实 View 仅收到解构的 71 键，切换视图和消息范围均经真实绑定，浮动工具未挂载', async t => {
  const calls = [], mock = [], visible = vue.ref(true)
  const api = {
    vue,
    '@jetlinks-web-core/hooks': { useProjectRouter: () => ({ projectId: vue.ref('A') }) },
    '@jetlinks-web-core/store': { useMenuStore: () => ({}) },
    '../services/iotDevice.service': { iotDeviceService: { getWorkbench: data => { mock.push(data); return new Promise(() => {}) } } },
    '../api/device': { countDevice_api: async input => input ? 1 : 18 },
    '../api/deviceGroup': {
      getDeviceSummary_api: async () => ({ online: 12 }),
      queryAllDeviceTrend_api: async range => { calls.push(range); return series(range === '24h' ? 12 : 50) },
    },
    '../views/device/alarm/service': { queryDefaultAlarmLevels: async () => [], queryDeviceAlarmPage: async () => ({ data: [] }) },
    '../views/device/alarm/utils': {},
    '../services/iotDeviceAlarmOverview.service': {
      queryActiveDeviceAlarmStats: async () => [{ deviceId: 'd', count: 3 }],
      queryDeviceAlarmTrend: async () => series(4)[0].points,
      queryDeviceAlarmRank: async () => [],
      queryDeviceAlarmRecordPage: async () => ({ pageIndex: 0, data: [], total: 0 }),
    },
  }
  const { useIotDeviceWorkbench } = runtimeModules(api).load('components/useIotDeviceWorkbench.ts')
  let view
  const host = detailComponents(t, {
    './IotDeviceWorkbenchView.css': {},
    './useIotDeviceWorkbench': { useIotDeviceWorkbench() {
      view = useIotDeviceWorkbench()
      return view
    } },
  })
  const path = 'components/IotDeviceWorkbenchView.vue'
  host.mount(path, {}, visible)
  await flush()
  // 从 SFC 语法树核对解构键，格式变化、注释或局部别名不应导致契约测试失效。
  const setup = parse(src(path)).descriptor.scriptSetup.content
  const ast = ts.createSourceFile(path, setup, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const binding = ast.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(({ initializer }) => initializer && ts.isCallExpression(initializer)
      && initializer.expression.getText() === 'useIotDeviceWorkbench')
  assert.ok(binding && ts.isObjectBindingPattern(binding.name))
  const keys = binding.name.elements.map(item => (item.propertyName ?? item.name).getText())
  assert.equal(keys.length, 71)
  assert.deepEqual(Object.keys(view).sort(), keys.sort())
  assert.equal(host.all('IotFloatTools').length, 0)
  assert.deepEqual(host.all('IotDeviceStatPanel')[0].props.items.map(c => c.value), [18, 66.7, 1, 0, 0])
  const widgets = () => host.all('IotDashboardWorkspace')[0].props.widgets.map(w => w.kind)
  assert.deepEqual(widgets(), ['alarm-trend', 'alert-top', 'alert-rank'])
  host.all('IotDashboardTabs')[0].props['onUpdate:modelValue']('realtime')
  host.all('IotActivityPanel')[0].props.onUpdateTrendRange('7d')
  await flush()
  assert.deepEqual(widgets(), ['command-success'])
  assert.deepEqual(calls, ['24h', '7d'])
  assert.equal(view.activityMetrics.value[0].value, 50)
  assert.deepEqual(mock, [])
})

test('健康页仍经根服务按项目回退，告警与事件沿用适配器的 occurredAt', async t => {
  const route = vue.reactive({ params: { projectId: 'A' } })
  const calls = []
  const device = { id: 'device', status: 'online', telemetry: [], alarms: [
    { id: 'warning', occurredAt: '2026-12-22 10:00', payload: { summary: 'warning', level: '重要' } },
  ] }
  const modules = runtimeModules({
    'vue-router': { useRoute: () => route },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' },
    './adapters/iotDeviceMockAdapter': { createIotDeviceMockAdapter: () => ({
      async getWorkbench(input) {
        calls.push(input)
        return { ok: true, data: { devices: input.projectId === 'A' ? [] : [device] } }
      },
    }) },
  })
  const { renderer, root } = createComponentRenderer()
  let health
  const app = renderer.createApp({ setup() {
    health = modules.load('views/device/health/hooks/useIotDeviceHealthPage.ts').useIotDeviceHealthPage()
    return () => null
  } })
  app.mount(root)
  t.after(() => app.unmount())
  await flush()
  assert.equal(health.selectedDeviceId.value, device.id)
  assert.equal(health.hasDevices.value, true)
  route.params.projectId = 'B'
  await flush()
  assert.deepEqual(calls, ['A', 'doraemon', 'B'].map(projectId => ({ projectId })))
  assert.equal(health.error.value, '')
  assert.deepEqual([health.events.value[0].time, health.alarms.value[0].time], Array(2).fill(device.alarms[0].occurredAt))
})

test('告警传输保持查询体、分页解包、聚合字段回退、排序与 HTTP 拒绝降级', async () => {
  const calls = [], replies = []
  const service = runtimeModules({ '@jetlinks-web/core': { request: {
    async post(path, body) {
      calls.push([path, body])
      if (!replies.length) throw Error('offline')
      return replies.shift()
    },
  } } }).load('services/iotDeviceAlarmOverview.service.ts')
  const rows = [{ id: 'a', alarmTime: 1 }]
  replies.push(rows, { result: { data: rows } }, { records: rows })
  for (let i = 0; i < 3; i++) assert.deepEqual(await service.queryDeviceAlarmRecords(), rows)
  replies.push({ result: { records: rows, total: 29, pageIndex: 1, pageSize: 10 } }, { data: rows })
  assert.deepEqual(await service.queryDeviceAlarmRecordPage(1, 10), { data: rows, total: 29, pageIndex: 1, pageSize: 10 })
  assert.deepEqual(calls[3], ['/alarm/record/device/_query', {
    paging: true, pageIndex: 1, pageSize: 10, sorts: [{ name: 'alarmTime', order: 'desc' }],
    terms: [{ column: 'targetType', termType: 'eq', value: 'device' }],
  }])
  assert.equal((await service.queryDeviceAlarmRecordPage(2, 10)).total, 21)
  replies.push({ result: [{ targetId: ' a ', alarmCount: '4' }, { deviceId: 'b', count: 5 }, null, {}] })
  assert.deepEqual(await service.queryActiveDeviceAlarmStats(), [{ deviceId: 'a', count: 4 }, { deviceId: 'b', count: 5 }])
  assert.deepEqual(calls.at(-1), ['/alarm/record/device/_aggregation', {
    columns: [{ column: 'id', alias: 'alarmCount', aggregation: 'COUNT' }],
    groupBy: [{ column: 'targetId', alias: 'targetId' }],
    filter: { terms: [{ column: 'state', termType: 'eq', value: 'warning' }] },
  }])
  replies.push({ result: [
    { targetId: ' a ', targetName: '甲', count: '3' }, { deviceId: 'b', count: 5 }, { targetId: 'c', count: 0 }, {},
  ].map(value => ({ group: 'alarmRank', data: { value } })) })
  assert.deepEqual(await service.queryDeviceAlarmRank('7d', 15), [
    { id: 'b', deviceId: 'b', name: 'b', count: 5 }, { id: 'a', deviceId: 'a', name: '甲', count: 3 },
  ])
  const [url, [query]] = calls.at(-1)
  assert.deepEqual([url, query.measurement, query.params.time, query.params.limit], ['/dashboard/_multi', 'rank', '1d', 15])
  replies.push({ result: [2, 1].map(value => ({ group: 'alarmTrend', data: { timeString: '12-22 11:00:00', value } })) })
  assert.deepEqual(await service.queryDeviceAlarmTrend('30d'), [1, 2].map(value => ({ label: '12-22', value })))
  assert.deepEqual(await service.queryDeviceAlarmRecordPage(2, 10), { data: [], total: 0, pageIndex: 2, pageSize: 10 })
  assert.deepEqual(await service.queryActiveDeviceAlarmStats(), [])
  assert.deepEqual(await service.queryDeviceAlarmRank('24h'), [])
  assert.deepEqual(await service.queryDeviceAlarmTrend('24h'), [])
  assert.deepEqual(await service.queryDeviceAlarmRecords(), [])
})
