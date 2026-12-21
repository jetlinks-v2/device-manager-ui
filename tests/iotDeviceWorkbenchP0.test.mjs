import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import test from 'node:test'
import { createRenderer, effectScope, ref } from 'vue'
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

// 真实挂载工作台及两个面板 Hook，仅在接口和路由边界注入可控响应。
function workbench(t, { metrics = async () => [], alarms } = {}) {
  const projectId = ref('A')
  const mock = requests()
  const modules = runtimeModules({
    ...alarmModules(alarms),
    '@jetlinks-web-core/hooks': { useProjectRouter: () => ({ projectId }) },
    '@jetlinks-web-core/store': {},
    '../hooks/useIotDeviceStatus': {},
    '../services/iotDevice.service': { IOT_MOCK_PROJECT_ID: 'mock', iotDeviceService: { getWorkbench: mock.query } },
    '../api/device': { countDevice_api: async () => 0 },
    '../api/deviceGroup': { getDeviceSummary_api: async () => ({}), queryAllDeviceTrend_api: metrics },
  })
  const { useIotDeviceWorkbench } = modules.load('components/useIotDeviceWorkbench.ts')
  const renderer = createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {} })
  let view
  const app = renderer.createApp({
    setup() {
      view = useIotDeviceWorkbench()
      return () => null
    },
  })
  app.mount({})
  let mounted = true
  app.onUnmount(() => { mounted = false })
  t.after(() => { if (mounted) app.unmount() })
  function resolve(index, id) {
    mock.calls[index].resolve({ ok: true, data: { devices: [{ id }], todos: [] } })
  }
  return { view, projectId, calls: mock.calls, resolve, app }
}

test('挂载和筛选请求保留各自的项目、区域和设备数组快照', async t => {
  const { view, projectId, calls, resolve } = workbench(t)
  projectId.value = 'B'
  const deviceIds = ['first']
  view.applyMetricTarget({ area: 'east', deviceIds })
  deviceIds.push('later')
  view.focusArea('west')
  calls.forEach((_, index) => resolve(index, String(index)))
  await flush()
  assert.deepEqual(calls.map(({ input }) => [input.projectId, input.area, input.deviceIds]), [
    ['A', 'all', undefined], ['B', 'east', ['first']], ['B', 'west', undefined],
  ])
})

test('跨项目和同项目筛选乱序完成时只接受最后一次工作台请求', async t => {
  const { view, projectId, resolve } = workbench(t)
  projectId.value = 'B'
  view.focusArea('east')
  view.focusArea('west')
  resolve(2, 'west')
  await flush()
  resolve(1, 'east')
  resolve(0, 'previous project')
  await flush()
  assert.deepEqual(view.devices.value, [{ id: 'west' }])
})

test('项目已切换但尚未新建请求时丢弃旧工作台结果', async t => {
  const { view, projectId, resolve } = workbench(t)
  projectId.value = 'B'
  resolve(0, 'old')
  await flush()
  assert.equal(view.workbench.value, null)
})

test('真实面板未完成时先显示已返回的工作台', async t => {
  const metrics = requests()
  const { view, resolve } = workbench(t, { metrics: metrics.query })
  resolve(0, 'fast')
  await flush()
  assert.deepEqual(view.devices.value, [{ id: 'fast' }])
  metrics.calls[0].resolve([])
  await flush()
})

for (const panel of ['指标', '告警']) {
  test(panel + '加载失败时工作台仍可独立完成', async t => {
    const reject = async () => { throw new Error(panel + ' unavailable') }
    const { view, resolve } = workbench(t, panel === '指标'
      ? { metrics: reject }
      : { alarms: { queryDeviceAlarmTrend: reject } })
    await flush()
    resolve(0, 'available')
    await flush()
    assert.deepEqual(view.devices.value, [{ id: 'available' }])
  })
}

test('慢 Mock 不阻塞真实指标及告警面板的写入', async t => {
  const { view, resolve } = workbench(t, { metrics: async () => [{ key: 'uplink', points: trend(12) }] })
  await flush()
  assert.equal(view.workbench.value, null)
  assert.deepEqual(view.activeTrendValues.value, [12])
  assert.deepEqual(view.alarmRecordTrendValues.value, [24])
  resolve(0, 'slow')
  await flush()
  assert.deepEqual(view.devices.value, [{ id: 'slow' }])
})

test('组件卸载后不再接受工作台响应', async t => {
  const { app, view, resolve } = workbench(t)
  app.unmount()
  resolve(0, 'late')
  await flush()
  assert.equal(view.workbench.value, null)
})
