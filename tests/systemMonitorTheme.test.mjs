import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const monitor = path.join(root, 'visDashboard/SystemMonitor')
const forbiddenAliases = [
  '--bg-2', '--bg', '--line', '--ink-1', '--ink-2', '--ink-3',
  '--primary-1', '--primary-color', '--warning-color', '--danger-color',
]

const compiled = await build({
  stdin: {
    contents: `
      export { NODE_COLORS, nodeColor, nodeSeriesVisual } from ${JSON.stringify(path.join(monitor, 'utils/monitorData.ts'))};
      export { useMonitorChartTheme } from ${JSON.stringify(path.join(monitor, 'hooks/useMonitorChartTheme.ts'))};
      export { useResourceTrend } from ${JSON.stringify(path.join(monitor, 'hooks/useResourceTrend.ts'))};
      export { useNetworkTrend } from ${JSON.stringify(path.join(monitor, 'hooks/useNetworkTrend.ts'))};
      export { provideSystemMonitorRuntime } from ${JSON.stringify(path.join(monitor, 'hooks/useSystemMonitorRuntime.ts'))};
      export { useRealtimeResources } from ${JSON.stringify(path.join(monitor, 'hooks/useRealtimeResources.ts'))};
    `,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  external: ['vue'],
  plugins: [{
    name: 'monitor-theme-boundaries',
    setup(plugin) {
      plugin.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'locale', namespace: 'fixture' }))
      plugin.onResolve({ filter: /^@jetlinks-web\/core$/ }, () => ({ path: 'io', namespace: 'fixture' }))
      plugin.onResolve({ filter: /\/services\/history$/ }, () => ({ path: 'history', namespace: 'fixture' }))
      plugin.onResolve({ filter: /\/services\/realtime$/ }, () => ({ path: 'realtime', namespace: 'fixture' }))
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, (args) => ({
        contents: {
          locale: 'export const useI18n=()=>({t:key=>key})',
          io: 'export const wsClient={getWebSocket(){throw Error("Unexpected websocket")}};export const request={post(){throw Error("Unexpected HTTP")}};',
          history: 'export const loadResourceHistory=(metric,range)=>context.load(metric,range);export const loadNetworkHistory=(metric,range)=>context.load(metric,range);',
          realtime: 'export const subscribeRealtimeResources=()=>{throw Error("Unexpected realtime subscription")}',
        }[args.path],
      }))
    },
  }],
})

assert.doesNotMatch(compiled.outputFiles[0].text, /ant-design-vue/)
const loaded = { exports: {} }
new Function('require', 'module', 'exports', 'context', compiled.outputFiles[0].text)(require, loaded, loaded.exports, {
  load: async (metric, range) => {
    if (String(metric).startsWith('cpu') || String(metric).startsWith('memory')) {
      return ['a', 'b'].map(nodeId => ({
        nodeId,
        latest: { timestamp: range[1].valueOf(), percent: 20, used: 20, total: 100 },
        points: [
          { timestamp: range[0].valueOf(), percent: 10, used: 10, total: 100 },
          { timestamp: range[1].valueOf(), percent: 20, used: 20, total: 100 },
        ],
      }))
    }
    return {
      nodes: ['a', 'b'],
      times: ['now'],
      series: { trafficUp: { a: { _data: [[range[1].valueOf(), 4]] } }, trafficDown: {} },
    }
  },
})
const api = loaded.exports

function isPurple(hex) {
  const value = Number.parseInt(hex.slice(1), 16)
  const red = (value >> 16) & 255
  const green = (value >> 8) & 255
  const blue = value & 255
  const max = Math.max(red, green, blue)
  const delta = max - Math.min(red, green, blue)
  if (delta < 24 || max < 80) return false
  let hue = 0
  if (max === red) hue = ((green - blue) / delta) % 6
  else if (max === green) hue = (blue - red) / delta + 2
  else hue = (red - green) / delta + 4
  hue = (hue * 60 + 360) % 360
  return hue >= 235 && hue <= 330
}

function assertFlatPaint(value, label) {
  if (!value || typeof value !== 'object') return
  assert.equal(value.colorStops, undefined, label)
  assert.equal(value.areaStyle, undefined, label)
  if (value.type === 'linear') assert.fail(`${label} uses a gradient`)
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === 'object') assertFlatPaint(child, `${label}.${key}`)
  }
}

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, files)
    else if (name.endsWith('.vue') || name.endsWith('.less')) files.push(full)
  }
  return files
}

function styleText(file) {
  const text = readFileSync(file, 'utf8')
  if (file.endsWith('.less')) return text
  return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n')
}

test('node colors stay distinct, stable and free of purple', () => {
  assert.equal(api.NODE_COLORS.length, 10)
  assert.equal(new Set(api.NODE_COLORS).size, 10)
  for (const color of api.NODE_COLORS) {
    assert.equal(isPurple(color), false, color)
    assert.doesNotMatch(color, /722ed1|6366f1|lavender/i)
  }
  const seen = new Set()
  for (let index = 0; index < 80; index += 1) {
    const id = `node-${index}`
    assert.equal(api.nodeColor(id), api.nodeColor(id))
    seen.add(api.nodeColor(id))
  }
  assert.equal(seen.size, api.NODE_COLORS.length)
  const visual = api.nodeSeriesVisual('node-b')
  assert.equal(visual.lineStyle.width, 1.5)
  assert.equal(visual.lineStyle.opacity, 1)
  assert.equal(visual.emphasis.disabled, true)
  assert.equal(visual.z, 2)
  assert.equal(visual.lineStyle.color, api.nodeColor('node-b'))
  assert.equal(visual.areaStyle, undefined)
})

test('monitor chart theme is node-safe porcelain without ant design or gradients', () => {
  const source = readFileSync(path.join(monitor, 'hooks/useMonitorChartTheme.ts'), 'utf8')
  assert.match(source, /from 'vue'/)
  assert.doesNotMatch(source, /ant-design-vue/)
  assert.match(source, /attributeFilter:\s*\['data-theme-style',\s*'class'\]/)
  const theme = api.useMonitorChartTheme().value
  assert.equal(theme.splitLine.lineStyle.type, 'dashed')
  assert.equal(theme.splitLine.lineStyle.width, 1)
  assert.equal(theme.axisLine.lineStyle.width, 1)
  assert.equal(theme.axisTick.show, false)
  assert.equal(theme.axisLabel.fontSize, 12)
  assert.equal(theme.tooltip.backgroundColor, '#ffffff')
  assert.equal(theme.tooltip.borderWidth, 1)
  assert.equal(theme.tooltip.borderRadius, 10)
  assert.deepEqual(theme.tooltip.padding, [10, 12])
  assert.equal(theme.tooltip.axisPointer.type, 'line')
  assert.equal(theme.tooltip.axisPointer.lineStyle.type, 'dashed')
  assert.match(theme.tooltip.extraCssText, /box-shadow/)
  assert.match(theme.textStyle.fontFamily, /PingFang SC/)
  assertFlatPaint(theme, 'theme')
  assert.doesNotMatch(JSON.stringify(theme), /colorStops|linear-gradient|areaStyle/)
})

function node() { return { children: [], parent: null } }
const renderer = vue.createRenderer({
  createElement: node, createText: node, createComment: node, setText() {}, setElementText() {}, patchProp() {},
  parentNode: item => item.parent, nextSibling: () => null,
  insert(item, parent) { item.parent = parent; parent.children.push(item) },
  remove(item) { if (item.parent) item.parent.children = item.parent.children.filter(child => child !== item) },
})

test('resource and network charts keep dashed grids, porcelain tooltips and solid lines', async (t) => {
  const observers = []
  const views = {}
  const Child = { setup() {
    const disabled = vue.ref(false)
    views.cpu = api.useResourceTrend('cpu', disabled)
    views.memory = api.useResourceTrend('memory', disabled)
    views.network = api.useNetworkTrend(disabled)
    return () => vue.h('div')
  } }
  const app = renderer.createApp({ setup() {
    api.provideSystemMonitorRuntime({
      subscribe(observer) {
        observers.push(observer)
        return { unsubscribe() {} }
      },
      storage: { getItem: () => null, setItem() {} },
    })
    return () => vue.h(Child)
  } })
  app.mount(node())
  t.after(() => app.unmount())
  observers[0].next(['a', 'b'].map(clusterNodeId => ({
    clusterNodeId,
    value: { cpu: { systemUsage: 10, jvmUsage: 5 } },
  })))
  views.cpu.selectNodes(['a', 'b'])
  views.memory.selectNodes(['a'])
  views.network.selectNodes(['a'])
  await vue.nextTick()
  await new Promise(resolve => setTimeout(resolve, 0))
  await vue.nextTick()

  for (const key of ['cpu', 'memory', 'network']) {
    const options = views[key].chartOptions
    assert.deepEqual(options.dataZoom, [{ type: 'inside', start: 0, end: 100 }])
    assert.equal(options.yAxis.splitLine.lineStyle.type, 'dashed')
    assert.equal(options.yAxis.axisLine.show, false)
    assert.equal(options.yAxis.axisTick.show, false)
    assert.equal(options.xAxis.axisTick.show, false)
    assert.equal(options.xAxis.axisLabel.hideOverlap, true)
    assert.equal(options.tooltip.trigger, 'axis')
    assert.equal(typeof options.tooltip.formatter, 'function')
    assert.equal(options.tooltip.backgroundColor, '#ffffff')
    assert.equal(options.tooltip.borderRadius, 10)
    assert.equal(options.tooltip.axisPointer.lineStyle.type, 'dashed')
    assert.deepEqual(options.grid, { containLabel: true, left: 12, right: 18, top: 18, bottom: 10 })
    assert.ok(options.series.length > 0, key)
    for (const series of options.series) {
      assert.equal(series.type, 'line')
      assert.equal(series.areaStyle, undefined)
      assert.equal(typeof series.lineStyle.color, 'string')
      assert.equal(series.lineStyle.width, 1.5)
    }
    assertFlatPaint(options, key)
    assert.doesNotMatch(JSON.stringify(options), /colorStops|linear-gradient|areaStyle/)
  }
})

test('system monitor styles use shell tokens without gradients or legacy aliases', () => {
  const files = [...walk(monitor), path.join(root, 'views/link/DashBoard/index.vue')]
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    if (file.endsWith('.vue')) {
      for (const attrs of source.matchAll(/<style\b([^>]*)>/g)) {
        assert.match(attrs[1], /lang="less"/, file)
      }
    }
    const css = styleText(file)
    if (!css.trim()) continue
    for (const token of forbiddenAliases) {
      assert.equal(new RegExp(`(?<![\\w-])${token}(?![\\w-])`).test(css), false, `${file} uses ${token}`)
    }
    assert.doesNotMatch(css, /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/, file)
    assert.doesNotMatch(css, /rgba?\(/, file)
    assert.doesNotMatch(css, /linear-gradient|radial-gradient|conic-gradient|colorStops/, file)
    assert.doesNotMatch(css, /transition\s*:\s*all/, file)
    assert.doesNotMatch(css, /!important/, file)
  }

  const toolbar = readFileSync(path.join(monitor, 'components/TrendToolbar.vue'), 'utf8')
  assert.doesNotMatch(toolbar, /class="trend-controls__switch"[^>]*size="small"/)
  assert.doesNotMatch(toolbar, /size="small"[^>]*class="trend-controls__switch"/)
  assert.match(toolbar, /<style scoped lang="less">/)
  assert.match(toolbar, /<style lang="less">/)

  const dashboard = readFileSync(path.join(root, 'views/link/DashBoard/index.vue'), 'utf8')
  assert.match(dashboard, /\.dashboard-grid/)
  assert.match(dashboard, /margin-inline:\s*-2px/)
  assert.match(dashboard, /padding-inline:\s*2px/)
  assert.match(dashboard, /overflow-x:\s*clip/)
  assert.match(dashboard, /<style scoped lang="less">/)
})

test('realtime resource details keep a real link button, aligned seam and honest unavailable values', async (t) => {
  const css = readFileSync(path.join(monitor, 'RealtimeResources/realtimeResources.less'), 'utf8')
  const action = /\.realtime-resource__action :deep\(\.ant-btn\.ant-btn-link\.ant-btn-sm:not\(:disabled\)\) \{([^}]+)\}/.exec(css)
  assert.ok(action, 'small link button must override the floating pill radius')
  assert.match(action[1], /border-radius:\s*var\(--r-2\)/)
  assert.match(action[1], /padding-inline:\s*6px/)
  const focus = /\.realtime-resource__action :deep\(\.ant-btn\.ant-btn-link\.ant-btn-sm:not\(:disabled\):focus-visible\) \{([^}]+)\}/.exec(css)
  assert.ok(focus)
  assert.match(focus[1], /box-shadow:\s*var\(--shell-focus-ring\)/)
  const seam = /\.realtime-resource__detail-row > td \{([^}]+)\}/.exec(css)
  assert.ok(seam)
  assert.match(seam[1], /padding:\s*8px 10px 14px/)
  assert.match(css, /@container realtime-resources \(max-width:\s*760px\)[\s\S]*\.realtime-resource__detail-row > td \{[^}]*padding:\s*8px 0 12px/)

  const details = readFileSync(path.join(monitor, 'RealtimeResources/RealtimeResourceDetails.vue'), 'utf8')
  assert.match(details, /class="realtime-details__hint"/)
  assert.match(details, /'is-unavailable': item\.unavailable/)
  assert.match(details, /\.realtime-details__hint \{[^}]*border-bottom:\s*1px dashed var\(--shell-control-border-hover\)/)
  assert.match(details, /dd \.is-unavailable \{[^}]*color:\s*var\(--shell-ink-muted\)/)

  const hook = readFileSync(path.join(monitor, 'hooks/useRealtimeResources.ts'), 'utf8')
  assert.match(hook, /unavailable:\s*!available/)
  assert.equal(hook.match(/detailItem\(/g).length, 10)
  assert.doesNotMatch(hook, /暂无数据/)

  let view
  const Child = { setup() {
    view = api.useRealtimeResources(vue.ref(false))
    return () => vue.h('div')
  } }
  const app = renderer.createApp({ setup() {
    api.provideSystemMonitorRuntime({
      subscribe() { return { unsubscribe() {} } },
      storage: { getItem: () => null, setItem() {} },
    })
    return () => vue.h(Child)
  } })
  app.mount(node())
  t.after(() => app.unmount())

  const noData = 'components.RealtimeResource.noData'
  const items = (metrics) => view.detailGroups({
    nodeId: 'node', systemPressure: 0, jvmPressure: 0, pressure: 0, averagePressure: 0, health: { level: 'unavailable', signals: [] },
    ...metrics,
  }).flatMap(group => group.items)
  const missing = items({})
  assert.equal(missing.length, 10)
  assert.ok(missing.every(item => item.unavailable === true && item.value === noData))
  const zero = items({
    cpuLogicalProcessors: 0,
    cpuLoadAverage1m: 0,
    cpuLoadAverage5m: 0,
    cpuLoadAverage15m: 0,
    cpuLoadPressure: 0,
    memoryJvmNonHeapUsed: 0,
    diskReadBytesPerSecond: 0,
    diskWriteBytesPerSecond: 0,
    networkReceiveBytesPerSecond: 0,
    networkSendBytesPerSecond: 0,
    receivePacketLossRate: 0,
    tcpRetransmissionRate: 0,
  })
  assert.equal(zero.length, 10)
  assert.ok(zero.every(item => item.unavailable === false && item.value !== noData))
  const onlyRead = Object.fromEntries(items({ diskReadBytesPerSecond: 0 }).map(item => [item.label, item]))
  assert.equal(onlyRead['components.RealtimeResource.diskReadRate'].unavailable, false)
  assert.equal(onlyRead['components.RealtimeResource.diskWriteRate'].unavailable, true)
})
