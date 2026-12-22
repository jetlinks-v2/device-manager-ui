import { createComponentRenderer } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import test from 'node:test'
import * as vue from 'vue'
import { effectScope, ref, h, KeepAlive, nextTick } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

// 保留每次调用收到的原始参数引用，按测试指定的顺序完成请求。
function requests() {
  const calls = []
  function query(input) {
    return new Promise((resolve, reject) => calls.push({ input, resolve, reject }))
  }
  return { calls, query }
}

const page = (pageIndex, id, total = 35) => ({ pageIndex, data: [{ id }], total })
const trend = value => [{ label: 'trend', value }]
const rank = id => Array.from({ length: 6 }, (_, index) => ({ id: String(id) + '-' + index, count: 6 - index }))

function alarmModules(service) {
  return {
    '../views/device/alarm/service': {
      queryDefaultAlarmLevels: async () => [],
      queryDeviceAlarmPage: async () => ({ data: [{ level: 2 }] }),
    },
    '../views/device/alarm/utils': { toDeviceAlarmPageRow: row => row },
    '../services/iotDeviceAlarmOverview.service': {
      queryActiveDeviceAlarmStats: async () => [{ deviceId: 'device', count: 3 }],
      queryDeviceAlarmTrend: async () => trend(24),
      queryDeviceAlarmRank: async () => rank('initial'),
      queryDeviceAlarmRecordPage: async () => page(0, 'initial'),
      ...service,
    },
  }
}

function overview(t) {
  const trends = requests(), ranks = requests(), pages = requests()
  const modules = runtimeModules(alarmModules({
    queryDeviceAlarmTrend: trends.query,
    queryDeviceAlarmRank: ranks.query,
    queryDeviceAlarmRecordPage: pages.query,
  }))
  const scope = effectScope()
  t.after(() => scope.stop())
  const view = scope.run(modules.load('components/useIotDeviceAlarmOverview.ts').useIotDeviceAlarmOverview)
  function respond(index, value) {
    trends.calls[index].resolve(trend(value))
    ranks.calls[index].resolve(rank(value))
    pages.calls[index].resolve(page(pages.calls[index].input, String(value)))
  }
  return { view, scope, trends: trends.calls, ranks: ranks.calls, pages: pages.calls, respond }
}

for (const [name, update, rows, data] of [
  ['趋势', 'updateTrendRange', 'trendRows', trend],
  ['排行', 'updateRankRange', 'rankRows', rank],
]) {
  test(name + '从 7d 切到 30d 后忽略晚到的 7d', async t => {
    const { view, trends, ranks } = overview(t)
    const calls = rows === 'trendRows' ? trends : ranks
    const first = view[update]('7d')
    const last = view[update]('30d')
    assert.deepEqual(calls.map(call => call.input), ['7d', '30d'])
    calls[1].resolve(data(30))
    await last
    calls[0].resolve(data(7))
    await first
    assert.deepEqual(view[rows].value, data(30))
  })
}

test('连续下一页按待请求页累加，晚到的旧页不能修改页码、记录和总数', async t => {
  const { view, pages } = overview(t)
  view.latestRecordTotal.value = 35
  const first = view.changeLatestPage(1)
  const last = view.changeLatestPage(1)
  pages[1].resolve(page(2, 'new', 37))
  await last
  pages[0].resolve(page(1, 'old', 32))
  await first
  assert.deepEqual({
    requested: pages.map(call => call.input), index: view.latestPageIndex.value,
    rows: view.latestRecordRows.value, total: view.latestRecordTotal.value,
  }, { requested: [1, 2], index: 2, rows: [{ id: 'new' }], total: 37 })
})

test('翻页失败后从已显示页重试，上一页仍可循环到末页', async t => {
  const { view, pages } = overview(t)
  view.latestRecordTotal.value = 35
  const failed = view.changeLatestPage(1)
  pages[0].reject(new Error('page unavailable'))
  await assert.rejects(failed, /page unavailable/)
  const retry = view.changeLatestPage(-1)
  assert.equal(pages[1].input, 3)
  pages[1].resolve(page(3, 'last'))
  await retry
  assert.equal(view.latestPageIndex.value, 3)
})

test('整批加载晚到时仍更新配置和统计，保留新范围及两个面板的页码', async t => {
  const { view, respond } = overview(t)
  view.latestRecordTotal.value = 35
  const full = view.load()
  const local = [view.updateTrendRange('7d'), view.updateRankRange('30d'), view.changeLatestPage(1)]
  respond(1, 42)
  await Promise.all(local)
  view.changeRankPage(1)
  respond(0, 24)
  await full
  assert.equal(view.total.value, 1)
  assert.equal(view.recordTotal.value, 3)
  assert.deepEqual(view.trendRows.value, trend(42))
  assert.deepEqual(view.rankRows.value, rank(42))
  assert.equal(view.rankPageIndex.value, 1)
  assert.equal(view.latestPageIndex.value, 1)
  assert.deepEqual(view.latestRecordRows.value, [{ id: '42' }])
})

test('新整批加载读取当前范围，旧局部请求即使范围相同也不能覆盖新结果', async t => {
  const { view, trends, ranks, pages, respond } = overview(t)
  view.latestRecordTotal.value = 35
  const local = [view.updateTrendRange('7d'), view.updateRankRange('30d'), view.changeLatestPage(1)]
  const full = view.load()
  assert.deepEqual([trends[1].input, ranks[1].input, pages[1].input], ['7d', '30d', 0])
  respond(1, 42)
  await full
  respond(0, 7)
  await Promise.all(local)
  assert.deepEqual(view.trendRows.value, trend(42))
  assert.deepEqual(view.rankRows.value, rank(42))
  assert.equal(view.latestPageIndex.value, 0)
  assert.deepEqual(view.latestRecordRows.value, [{ id: '42' }])
})

test('旧整批加载完成时不能关闭新 loading，单独切趋势不影响排行和最新告警', async t => {
  const { view, trends, respond } = overview(t)
  const first = view.load()
  const last = view.load()
  const local = view.updateTrendRange('7d')
  respond(0, 1)
  await first
  assert.equal(view.loading.value, true)
  assert.equal(view.total.value, 0)
  respond(1, 2)
  await last
  assert.equal(view.loading.value, false)
  assert.deepEqual(view.rankRows.value, rank(2))
  assert.deepEqual(view.latestRecordRows.value, [{ id: '2' }])
  assert.deepEqual(view.trendRows.value, [])
  trends[2].resolve(trend(7))
  await local
  assert.deepEqual(view.trendRows.value, trend(7))
})

test('作用域停止后整批与局部响应都不能写入告警状态', async t => {
  const { view, scope, respond } = overview(t)
  view.latestRecordTotal.value = 35
  const pending = [view.load(), view.updateTrendRange('7d'), view.updateRankRange('7d'), view.changeLatestPage(1)]
  scope.stop()
  const loading = view.loading.value
  respond(0, 1)
  respond(1, 2)
  await Promise.all(pending)
  assert.deepEqual([view.total.value, view.recordTotal.value, view.trendRows.value, view.rankRows.value,
    view.latestPageIndex.value, view.latestRecordRows.value, view.loading.value], [0, 0, [], [], 0, [], loading])
})

// 真实挂载三个领域，记录请求时的项目与范围。设备数组和区域从未用于真实接口，不额外向后端传参。
const metric = value => [{ key: 'uplink', points: trend(value) }, { key: 'onlineRate', points: trend(value + 1) }]
const empty = Array(7).fill(0)

function workbench(t, { metrics = async () => metric(12), alarms, config } = {}) {
  const projectId = ref('A'), visible = ref(true)
  const mock = requests(), jumps = [], stores = []
  const deps = alarmModules(alarms)
  if (config) deps['../views/device/alarm/service'].queryDeviceAlarmPage = config
  const snapshots = []
  const modules = runtimeModules({
    ...deps, vue,
    '@jetlinks-web-core/hooks': { useProjectRouter: () => ({ projectId }) },
    '@jetlinks-web-core/store': { useMenuStore() {
      stores.push(vue.getCurrentInstance())
      return { jumpPage: (...args) => jumps.push(args) }
    } },
    '../services/iotDevice.service': { IOT_MOCK_PROJECT_ID: 'doraemon', iotDeviceService: { getWorkbench: mock.query } },
    '../api/device': { countDevice_api: async input => input ? 2 : 10 },
    '../api/deviceGroup': {
      getDeviceSummary_api: async () => ({ online: 6, offline: 2 }),
      queryAllDeviceTrend_api(...args) {
        snapshots.push([projectId.value, ...args])
        return metrics(...args)
      },
    },
  })
  const { useIotDeviceWorkbench } = modules.load('components/useIotDeviceWorkbench.ts')
  const { renderer, root } = createComponentRenderer()
  let view
  const child = { setup() { view = useIotDeviceWorkbench(); return () => h('section') } }
  const app = renderer.createApp({ render: () => h(KeepAlive, null, { default: () => visible.value ? h(child) : null }) })
  app.mount(root)
  let mounted = true
  app.onUnmount(() => { mounted = false })
  t.after(() => { if (mounted) app.unmount() })
  return { view, projectId, visible, mock: mock.calls, snapshots, jumps, stores, app }
}

test('挂载、项目、目标与区域各按当时范围刷新，设备数组后续修改不污染真实接口', async t => {
  const { view, projectId, snapshots } = workbench(t)
  projectId.value = 'B'
  await flush()
  view.updateMessageTrendRange('7d')
  const deviceIds = ['first']
  view.applyMetricTarget({ area: 'east', deviceIds })
  deviceIds.push('later')
  view.updateOnlineRateTrendRange('30d')
  view.focusArea('west')
  await flush()
  assert.deepEqual(snapshots, [
    ['A', '24h'], ['B', '24h'], ['B', '7d'], ['B', '7d'], ['B', '24h'],
    ['B', '30d'], ['B', '7d'], ['B', '30d'],
  ])
})

test('跨项目、同项目筛选乱序时指标和告警只接受最后一批', async t => {
  const m = requests(), a = requests()
  const { view, projectId } = workbench(t, { metrics: m.query, alarms: { queryDeviceAlarmTrend: a.query } })
  projectId.value = 'B'
  await flush()
  view.focusArea('east')
  view.focusArea('west')
  assert.deepEqual([m.calls.length, a.calls.length], [4, 4])
  for (const i of [3, 2, 0, 1]) {
    m.calls[i].resolve(metric(i))
    a.calls[i].resolve(trend(i + 10))
    await flush()
    assert.deepEqual([view.activeTrendValues.value, view.alarmRecordTrendValues.value], [[3], [13]])
  }
})

test('项目变化立即清空旧快照，新数据尚未返回时丢弃上一项目的局部结果', async t => {
  const m = requests(), a = requests()
  const { view, projectId } = workbench(t, { metrics: m.query, alarms: { queryDeviceAlarmTrend: a.query } })
  m.calls[0].resolve(metric(1))
  a.calls[0].resolve(trend(1))
  await flush()
  assert.deepEqual(view.activeTrendValues.value, [1])
  view.updateMessageTrendRange('7d')
  view.updateAlarmTrendRange('7d')
  projectId.value = 'B'
  assert.deepEqual(view.deviceStatCards.value.map(card => card.value), [0, 0, 0, 0, 0])
  m.calls[1].resolve(metric(7))
  a.calls[1].resolve(trend(7))
  await flush()
  assert.deepEqual([view.activeTrendValues.value, view.alarmRecordTrendValues.value], [empty, empty])
})

for (const slow of ['指标', '告警']) {
  test(slow + '未完成时另一面板先显示，挂载与重复刷新不调用或等待 Mock', async t => {
    const pending = requests()
    const { view, mock } = workbench(t, slow === '指标'
      ? { metrics: pending.query } : { alarms: { queryDeviceAlarmTrend: pending.query } })
    view.applyMetricTarget({})
    view.focusArea('west')
    await flush()
    assert.deepEqual(slow === '指标' ? view.alarmRecordTrendValues.value : view.activeTrendValues.value,
      slow === '指标' ? [24] : [12])
    assert.equal(pending.calls.length, 3)
    assert.deepEqual(mock, [])
    for (const call of pending.calls) call.resolve(slow === '指标' ? metric(5) : trend(5))
    await flush()
    assert.deepEqual(slow === '指标' ? view.activeTrendValues.value : view.alarmRecordTrendValues.value, [5])
  })
}

const reject = async () => { throw Error('unavailable') }
for (const panel of ['指标', '告警']) {
  test(panel + '失败时另一面板、摘要和告警排行独立完成', async t => {
    const { view } = workbench(t, panel === '指标' ? { metrics: reject } : { alarms: { queryDeviceAlarmTrend: reject } })
    await flush()
    assert.deepEqual(view.activeTrendValues.value, panel === '指标' ? empty : [12])
    assert.deepEqual(view.alarmRecordTrendValues.value, panel === '指标' ? [24] : empty)
    assert.equal(view.alertTopDevices.value.length, 5)
    assert.deepEqual(view.deviceStatCards.value.map(card => card.value), [10, 60, 1, 1, 0])
  })
}

test('组件卸载后不再接受真实响应或执行缓存回调', async t => {
  const m = requests(), a = requests()
  const { app, view, jumps } = workbench(t, { metrics: m.query, alarms: { queryDeviceAlarmTrend: a.query } })
  app.unmount()
  m.calls[0].resolve(metric(1))
  a.calls[0].resolve(trend(1))
  view.focusArea('east')
  view.updateOnlineRateTrendRange('30d')
  view.goDeviceAlarmRecord('late')
  await flush()
  assert.deepEqual([view.activeTrendValues.value, view.alarmRecordTrendValues.value], [empty, empty])
  assert.deepEqual([m.calls.length, a.calls.length, jumps.length], [1, 1, 0])
})

test('整批中的告警配置失败不阻断独立的统计、趋势、排行和记录', async t => {
  const { view } = workbench(t, { config: reject, alarms: {
    queryDeviceAlarmRecordPage: async () => ({ data: [{ id: 'event', targetId: 'd' }], total: 11, pageIndex: 0 }),
  } })
  await flush()
  assert.deepEqual(view.deviceStatCards.value.map(card => card.value), [10, 60, 1, 0, 0])
  assert.deepEqual(view.alarmRecordTrendValues.value, [24])
  assert.equal(view.realtimeMessages.value[0].deviceId, 'd')
  assert.equal(view.alarmRankPageTotal.value, 2)
})

test('KeepAlive 首次不重载，停用使局部请求失效，恢复只按当前项目和范围加载一次', async t => {
  const m = requests(), a = requests(), p = requests()
  const { visible, projectId, view, snapshots, jumps } = workbench(t, {
    metrics: m.query, alarms: { queryDeviceAlarmTrend: a.query, queryDeviceAlarmRecordPage: p.query },
  })
  view.activeDashboardView.value = 'realtime'
  view.updateMessageTrendRange('7d')
  view.updateAlarmTrendRange('30d')
  visible.value = false
  await nextTick()
  view.applyMetricTarget({})
  view.goDeviceAlarmRecord('inactive')
  for (const c of m.calls) c.resolve(metric(9))
  for (const c of a.calls) c.resolve(trend(9))
  p.calls[0].resolve(page(0, 'old'))
  await flush()
  assert.deepEqual([view.activeTrendValues.value, view.alarmRecordTrendValues.value], [empty, empty])
  projectId.value = 'B'
  projectId.value = 'C'
  await flush()
  assert.deepEqual([m.calls.length, a.calls.length, p.calls.length, jumps.length], [2, 2, 1, 0])
  visible.value = true
  await nextTick()
  assert.deepEqual(snapshots, [['A', '24h'], ['A', '7d'], ['C', '7d'], ['C', '24h']])
  assert.deepEqual(a.calls.map(c => c.input), ['24h', '30d', '30d'])
  assert.equal(view.activeDashboardView.value, 'realtime')
  m.calls[2].resolve(metric(7))
  m.calls[3].resolve(metric(24))
  a.calls[2].resolve(trend(30))
  p.calls[1].resolve(page(0, 'new'))
  await flush()
  assert.deepEqual([view.activeTrendValues.value, view.onlineRateTrendValues.value, view.alarmRecordTrendValues.value],
    [[7], [25], [30]])
})

test('setup 获取菜单，跳转使用最新项目，拒绝空 ID，路径段只编码一次', async t => {
  const { view, jumps, stores, projectId } = workbench(t)
  assert.equal(stores.length, 1)
  assert.ok(stores[0])
  for (const id of [undefined, '', '  ']) view.goDeviceAlarmRecord(id)
  projectId.value = 'project-2'
  const id = '中文/a +?b#%2F'
  view.goDeviceAlarmRecord(id)
  assert.deepEqual(jumps, [['iot-user/device/list', {
    params: { id: encodeURIComponent(id) }, query: { projectId: 'project-2', tab: 'alarm' },
  }]])
  projectId.value = ''
  view.goDeviceAlarmRecord('0')
  assert.equal(jumps[1][1].query.projectId, 'doraemon')
  assert.equal(stores.length, 1)
  await flush()
})

test('告警切换失败降级为空，后来的范围写入后不受旧拒绝影响，最新页失败保留已显示页', async t => {
  const a = requests(), r = requests(), p = requests()
  const { view } = workbench(t, { alarms: {
    queryDeviceAlarmTrend: a.query, queryDeviceAlarmRank: r.query, queryDeviceAlarmRecordPage: p.query,
  } })
  a.calls[0].resolve(trend(24))
  r.calls[0].resolve(rank(24))
  p.calls[0].resolve(page(0, 'a'))
  await flush()
  view.updateAlarmTrendRange('7d')
  view.updateAlarmRankRange('7d')
  view.changeLatestAlarmPage(1)
  view.updateAlarmTrendRange('30d')
  a.calls[2].resolve(trend(30))
  await flush()
  a.calls[1].reject(Error('late'))
  r.calls[1].reject(Error('rank'))
  p.calls[1].reject(Error('page'))
  await flush()
  assert.deepEqual(view.alarmRecordTrendValues.value, [30])
  assert.deepEqual(view.alertTopDevices.value, [])
  assert.equal(view.latestAlarmPageIndex.value, 0)
  view.changeLatestAlarmPage(-1)
  assert.equal(p.calls[2].input, 3)
  p.calls[2].resolve(page(3, 'z'))
  await flush()
  assert.equal(view.latestAlarmPageIndex.value, 3)
})

test('切换范围后等待期间不把旧消息总量或在线率曲线标成新范围', async t => {
  const m = requests()
  const { view } = workbench(t, { metrics: m.query })
  m.calls[0].resolve(metric(24))
  await flush()
  view.updateMessageTrendRange('7d')
  assert.equal(view.activityMetrics.value[0].value, 0)
  assert.deepEqual(view.activeTrendValues.value, empty)
  assert.deepEqual(view.onlineRateTrendValues.value, [25])
  assert.deepEqual(view.deviceStatCards.value[1].sparkline, [25])
  view.updateOnlineRateTrendRange('30d')
  assert.deepEqual(view.onlineRateTrendValues.value, empty)
  assert.deepEqual(view.deviceStatCards.value[1].sparkline, [])
  m.calls[1].resolve(metric(7))
  m.calls[2].resolve(metric(30))
  await flush()
  assert.deepEqual([view.activeTrendValues.value, view.onlineRateTrendValues.value], [[7], [31]])
})

test('恢复时记录减少只补读一次有效末页，页码、总数和记录同时发布', async t => {
  const p = requests(), m = requests()
  const { view, visible } = workbench(t, { metrics: m.query, alarms: { queryDeviceAlarmRecordPage: p.query } })
  m.calls[0].resolve(metric(1))
  p.calls[0].resolve(page(0, 'a'))
  await flush()
  view.changeLatestAlarmPage(-1)
  p.calls[1].resolve(page(3, 'old'))
  await flush()
  view.updateMessageTrendRange('7d')
  visible.value = false
  await nextTick()
  m.calls[1].resolve(metric(9))
  visible.value = true
  await nextTick()
  assert.equal(p.calls[2].input, 3)
  p.calls[2].resolve({ pageIndex: 3, data: [], total: 15 })
  await flush()
  assert.deepEqual(p.calls.map(c => c.input), [0, 3, 3, 1])
  assert.deepEqual([view.latestAlarmPageIndex.value, view.latestAlarmPageTotal.value], [3, 4])
  p.calls[3].resolve({ pageIndex: 1, total: 15, data: [{ id: 'last', targetId: 'd' }] })
  m.calls[2].resolve(metric(7))
  m.calls[3].resolve(metric(24))
  await flush()
  assert.deepEqual([view.latestAlarmPageIndex.value, view.latestAlarmPageTotal.value, view.realtimeMessages.value[0].id],
    [1, 2, 'last'])
  view.changeLatestAlarmPage(-1)
  assert.equal(p.calls[4].input, 0)
  p.calls[4].resolve(page(0, 'first', 15))
  await flush()
})

test('分页收缩补读中再次翻页，旧补读不得覆盖新结果，空结果不发起补读', async t => {
  const { view, pages } = overview(t)
  view.latestRecordTotal.value = 38
  const old = view.changeLatestPage(-1)
  pages[0].resolve({ pageIndex: 3, data: [], total: 15 })
  await flush()
  assert.equal(pages[1].input, 1)
  const latest = view.changeLatestPage(1)
  assert.equal(pages[2].input, 0)
  pages[2].resolve(page(0, 'new', 15))
  await latest
  pages[1].resolve(page(1, 'obsolete', 14))
  await old
  assert.deepEqual([view.latestPageIndex.value, view.latestRecordTotal.value, view.latestRecordRows.value], [0, 15, [{ id: 'new' }]])
  const nothing = view.changeLatestPage(1)
  pages[3].resolve({ pageIndex: 1, data: [], total: 0 })
  await nothing
  assert.deepEqual([pages.length, view.latestPageIndex.value, view.latestPageTotal.value], [4, 0, 1])
})
