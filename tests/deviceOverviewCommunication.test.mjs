import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createComponentLoader } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const vue = require('vue')
const root = fileURLToPath(new URL('../', import.meta.url))
const coreRequire = createRequire(path.resolve(root, '../../jetlinks-web-core/package.json'))
const { parse, compileScript, compileTemplate } = coreRequire('vue/compiler-sfc')

test('totals distinguish small increments without expanding compact chart axes', () => {
  const locale = vue.ref('en-US')
  const loadChart = createComponentLoader({ '@jetlinks-web-core/locales': { global: { locale } } })
  const { formatBytes } = loadChart(path.join(root, 'views/device/list/components/device-detail/iotDeviceOverviewCharts.ts'))
  assert.equal(formatBytes(0, 2), '0B')
  assert.equal(formatBytes(51, 2), '51B')
  assert.equal(formatBytes(30906), '30.2KB')
  assert.equal(formatBytes(30906, 2), '30.18KB')
  assert.equal(formatBytes(30974, 2), '30.25KB')
  assert.equal(formatBytes(1024 ** 2, 2), '1MB')
})

async function load() {
  const result = await build({
    stdin: { contents: 'export * from ' + JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/services/summary.ts')) + '\n'
      + 'export * from ' + JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/hooks/useSummaryPresentation.ts')) + '\n'
      + 'export * from ' + JSON.stringify(path.join(root, 'components/DeviceOverview/useDeviceOverviewCommunication.ts')), resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external',
    plugins: [{ name: 'communication-fixtures', setup(api) {
      api.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'api', namespace: 'fixture' }))
      api.onResolve({ filter: /^ant-design-vue$/ }, () => ({ path: 'ant', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      api.onResolve({ filter: /iotDeviceOverviewCharts$/ }, () => ({ path: 'chart', namespace: 'fixture' }))
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({
        loader: 'js',
        contents: args.path === 'api' ? 'export const iotDeviceDetailRealApi={};export const formatApiTime=String'
          : args.path === 'ant' ? 'export const theme={useToken:()=>({token:{value:{colorPrimary:"#1",colorSuccess:"#2",colorInfo:"#3",colorTextSecondary:"#4",colorBorderSecondary:"#5",fontFamily:"sans"}}})}'
            : args.path === 'i18n' ? 'export const useI18n=()=>({t:(key,values)=>values?.value===undefined?key:key+\":\"+values.value})'
              : 'export const formatBytes=value=>"B"+value; export const formatCount=value=>"N"+value; export const formatDuration=value=>"D"+value; export const createStatCard=(key,label,value,unit,sub,tone,values,labels)=>({key,label,value,unit,sub,tone,values,labels}); export const createMessageTrendOption=(labels,series,maxValue)=>({labels,series,maxValue});',
      }))
    }}],
  })
  const module = { exports: {} }
  Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, require)
  return module.exports
}

test('communication keeps independently timed message and traffic buckets aligned without invented zeroes', async () => {
  const lib = await load()
  const summary = vue.ref(lib.normalizeSummary({
    result: {
      activeDuration: { total: 0 },
      messageTrend: [{ time: 3000, upstream: 3 }, { time: 1000, downstream: 1 }, { time: 2000, upstream: 0, downstream: 2 }],
      traffic: { total: 300, upstreamBytes: 200, downstreamBytes: 100 },
      trafficTrend: [{ time: 1000, upstreamBytes: 10 }, { time: 3000, downstreamBytes: 30 }, { time: 2000, upstreamBytes: 0, downstreamBytes: 20 }],
    },
  }))
  const view = lib.useDeviceOverviewCommunication(summary, key => key)
  const option = view.option.value
  assert.deepEqual(summary.value.traffic.upstreamBuckets, [{ time: 1000, value: 10 }, { time: 2000, value: 0 }])
  assert.deepEqual(summary.value.traffic.downstreamBuckets, [{ time: 2000, value: 20 }, { time: 3000, value: 30 }])
  assert.deepEqual(option.series[0].data, [[1000, null], [2000, 0], [3000, 3]])
  assert.deepEqual(option.series[1].data, [[1000, 1], [2000, 2], [3000, null]])
  assert.deepEqual(option.series[2].data, [[1000, 10], [2000, 0], [3000, null]])
  assert.deepEqual(option.series[3].data, [[1000, null], [2000, 20], [3000, 30]])
  assert.equal(option.series[2].connectNulls, false)
  assert.equal(option.axisPointer.snap, true)
  assert.equal(option.tooltip.formatter([]), '')
  assert.match(option.tooltip.formatter([{ axisValue: 3000 }]), /--/)
})

test('communication uses actual total traffic when directional buckets are absent and hides empty axes', async () => {
  const lib = await load()
  const summary = vue.ref(lib.normalizeSummary({ result: {
    activeDuration: { total: 0 }, upstream: { total: 0, buckets: [] }, downstream: { total: 0, buckets: [] },
    traffic: { total: 0, upstreamBytes: 0, downstreamBytes: 0, buckets: [{ time: 1000, value: 0 }, { time: 2000, value: 20 }] },
  } }))
  const view = lib.useDeviceOverviewCommunication(summary, key => key)
  assert.equal(view.hasChart.value, true)
  assert.equal(view.option.value.series.length, 3)
  assert.deepEqual(view.option.value.series[2].data, [[1000, 0], [2000, 20]])

  summary.value = lib.normalizeSummary({ result: {
    activeDuration: { total: 0 }, upstream: { total: 0, buckets: [] }, downstream: { total: 0, buckets: [] },
    traffic: { total: 0, upstreamBytes: 0, downstreamBytes: 0, buckets: [] },
  } })
  assert.equal(view.hasChart.value, false)
})

test('legacy seven-card message trend aligns sparse directions by their actual timestamps', async () => {
  const lib = await load()
  const summary = vue.ref(lib.normalizeSummary({ result: {
    activeDuration: {}, messageTrend: [{ time: 3000, upstream: 3 }, { time: 1000, downstream: 1 }, { time: 2000, upstream: 0, downstream: 2 }],
    traffic: {},
  } }))
  const view = lib.useSummaryPresentation(summary)
  assert.deepEqual(view.option.value.series.up, [null, 0, 3])
  assert.deepEqual(view.option.value.series.down, [1, 2, null])
  assert.equal(view.totals.value.up, undefined)
  assert.equal(view.traffic.value.up, '--')
})

test('summary rejects coercible unknowns but retains explicit numeric zeroes', async () => {
  const lib = await load()
  const summary = lib.normalizeSummary({ result: {
    activeDuration: { total: null, peak: '', buckets: [{ time: '', value: null }, { time: '1000', value: '0' }, { time: false, value: 4 }] },
    messageTrend: [{ time: null, upstream: 1 }, { time: '1000', upstream: false, downstream: '0' }, { time: '2000', upstream: '3', downstream: {} }],
    traffic: { total: false, upstreamBytes: '', downstreamBytes: null },
    trafficTrend: [{ time: '1000', upstreamBytes: false, downstreamBytes: '0' }, { time: '2000', upstreamBytes: '4', downstreamBytes: null }],
  } })
  assert.equal(summary.activeDuration.total, undefined)
  assert.deepEqual(summary.activeDuration.buckets, [{ time: 1000, value: 0 }, { time: undefined, value: 4 }])
  assert.deepEqual(summary.upstream.buckets, [{ time: 2000, value: 3 }])
  assert.deepEqual(summary.downstream.buckets, [{ time: 1000, value: 0 }])
  assert.equal(summary.traffic.total, undefined)
  assert.equal(summary.traffic.upstreamBytes, undefined)
  assert.equal(summary.traffic.downstreamBytes, undefined)
  assert.deepEqual(summary.traffic.buckets, [])

  const presentation = lib.useSummaryPresentation(vue.ref(summary))
  assert.match(presentation.cards.value.Upstream.sub, /:N3$/)
  const unknown = lib.normalizeSummary({ result: {
    activeDuration: {}, upstream: { buckets: [] }, downstream: { buckets: [] }, traffic: { buckets: [] },
  } })
  assert.match(lib.useSummaryPresentation(vue.ref(unknown)).cards.value.Upstream.sub, /:--$/)
  const zero = lib.normalizeSummary({ result: {
    activeDuration: {}, upstream: { total: '0', buckets: [] }, downstream: { total: 0, buckets: [] }, traffic: { total: 0, buckets: [] },
  } })
  const zeroPresentation = lib.useSummaryPresentation(vue.ref(zero))
  assert.match(zeroPresentation.cards.value.Upstream.sub, /:N0$/)
})

test('communication overview compiles its summary and chart states', () => {
  const file = path.join(root, 'components/DeviceOverview/DeviceOverviewCommunication.vue')
  const { descriptor, errors } = parse(readFileSync(file, 'utf8'), { filename: file })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id: 'communication-overview' })
  const template = compileTemplate({ source: descriptor.template?.content || '', filename: file, id: 'communication-overview',
    compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
})

test('one-hour communication keeps the shared selector but never presents unsupported minute statistics', async () => {
  const lib = await load()
  assert.equal(lib.isCommunicationUnavailable('1h'), true)
  assert.equal(lib.communicationSummaryRange('1h'), '24h', 'the fallback source is lifetime-only and never a minute trend')
  for (const range of ['24h', '7d']) {
    assert.equal(lib.isCommunicationUnavailable(range), false)
    assert.equal(lib.communicationSummaryRange(range), range)
  }
  const source = readFileSync(path.join(root, 'components/DeviceOverview/DeviceOverviewCommunication.vue'), 'utf8')
  assert.match(source, /v-if="isUnavailable"[^]*?communicationUnavailable/)
  assert.match(source, /v-if="summary && !isUnavailable"/)
  assert.match(source, /<slot name="current"\s*\/>/)
  assert.match(source, /<slot name="alarms"\s*\/>/)
  assert.match(source, /v-else-if="summary && hasChart"/)
  assert.match(source, /v-if="summary && !isUnavailable && isZeroActivity"/)
})

test('legacy communication keeps actual bucket timestamps and leaves room for labels in a 200px chart', async () => {
  const lib = await load(), hour = 3_600_000
  const summary = vue.ref(lib.normalizeSummary({ result: {
    activeDuration: {}, upstream: { total: 4, buckets: [{ time: 0, value: 1 }, { time: hour * 3, value: 3 }] },
    downstream: { total: 0, buckets: [] }, traffic: { buckets: [{ time: hour * 2, value: 40 }] },
  } }))
  const option = lib.useDeviceOverviewCommunication(summary, key => key).option.value
  assert.deepEqual(option.series[0].data, [[0, 1], [hour * 2, null], [hour * 3, 3]])
  assert.deepEqual(option.series[2].data, [[0, null], [hour * 2, 40], [hour * 3, null]])
  assert.equal(option.legend.selectedMode, false)
  const pixels = value => typeof value === 'string' ? parseFloat(value) * 2 : value
  assert(pixels(option.grid[1].top) + pixels(option.grid[1].height) + 18 <= 200)
})

test('communication window drives bucket gaps and time labels without creating future buckets', async () => {
  const lib = await load(), hour = 3_600_000, start = Date.parse('2026-10-21T12:00:00Z')
  const summary = vue.ref({ ...lib.normalizeSummary({ result: {
    activeDuration: {}, upstream: { total: 1, buckets: [{ time: start, value: 1 }] }, downstream: { total: 0, buckets: [] }, traffic: { total: 0, buckets: [] },
  } }), window: { range: '24h', from: start, to: start + 24 * hour, intervalMs: hour } })
  const view = lib.useDeviceOverviewCommunication(summary, key => key)
  const option = view.option.value
  assert.equal(option.series[0].data.length, 24)
  assert.deepEqual(option.series[0].data.slice(0, 3), [[start, 1], [start + hour, null], [start + hour * 2, null]])
  assert.equal(option.xAxis[0].min, start)
  assert.equal(option.xAxis[0].max, start + 24 * hour)
  const local = new Date(start), pad = value => String(value).padStart(2, '0')
  const displayTime = `${pad(local.getMonth() + 1)}-${pad(local.getDate())} ${pad(local.getHours())}:${pad(local.getMinutes())}`
  assert.match(option.tooltip.formatter([{ axisValue: start }]), new RegExp(displayTime))

  summary.value = { ...summary.value, window: { range: '7d', from: start, to: start + 7 * 24 * hour, intervalMs: 24 * hour } }
  const week = view.option.value
  assert.equal(week.series[0].data.length, 7)
  assert.equal(week.xAxis[1].axisLabel.formatter(start), `${pad(local.getMonth() + 1)}-${pad(local.getDate())}`)
  assert.match(week.tooltip.formatter([{ axisValue: start }]), new RegExp(`^${displayTime}`))
})
