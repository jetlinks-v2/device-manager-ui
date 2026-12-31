import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const vue = require('vue'), { build } = require('esbuild')
const root = fileURLToPath(new URL('../', import.meta.url))
const core = path.resolve(root, '../../jetlinks-web-core/src')
const coreRequire = createRequire(path.resolve(root, '../../jetlinks-web-core/package.json'))
const { parse, compileScript, compileTemplate } = coreRequire('vue/compiler-sfc')
const kinds = ['ActiveDuration', 'Upstream', 'Downstream', 'Traffic', 'MessageTrend', 'Properties', 'RecentAlarms']
const tick = async () => { await vue.nextTick(); await new Promise(setImmediate) }
const sourcePath = (file) => existsSync(file) ? file : existsSync(`${file}.ts`) ? `${file}.ts` : existsSync(`${file}.vue`) ? `${file}.vue` : file

function compileSfc(file) {
  const source = readFileSync(file, 'utf8'), id = `data-v-${Buffer.from(file).toString('hex').slice(-8)}`
  const { descriptor, errors } = parse(source, { filename: file })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id, genDefaultAs: '__sfc__' })
  const template = compileTemplate({ source: descriptor.template?.content || '', filename: file, id,
    compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  return `${script.content}\n${template.code.replace('export function render', 'function render')}\n__sfc__.render = render\nexport default __sfc__`
}

async function bundle() {
  const page = path.join(root, 'components/DeviceOverview/DeviceOverview.vue')
  const compiledFiles = new Set(['DeviceOverview.vue', 'DeviceOverviewDefault.vue', 'DeviceOverviewMetrics.vue', 'Metrics.vue'])
  const result = await build({ stdin: { contents: `export { default } from ${JSON.stringify(page)}`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', tsconfigRaw: { compilerOptions: {} },
    plugins: [{ name: 'device-overview-page', setup(api) {
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/DashBoardCanvas$/ }, () => ({ path: 'canvas', namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/CloudEmpty\/index\.vue$/ }, () => ({ path: 'empty', namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/TableActions$/ }, () => ({ path: 'table-actions', namespace: 'fixture' }))
      api.onResolve({ filter: /useDeviceDetailDashboard$/ }, () => ({ path: 'dashboard', namespace: 'fixture' }))
      api.onResolve({ filter: /^@vueuse\/core$/ }, () => ({ path: 'size', namespace: 'fixture' }))
      api.onResolve({ filter: /DeviceOverviewProperties\.vue$/ }, () => ({ path: 'properties-view', namespace: 'fixture' }))
      api.onResolve({ filter: /DeviceOverviewCommunication\.vue$/ }, () => ({ path: 'communication-view', namespace: 'fixture' }))
      api.onResolve({ filter: /RemoteComponent\/index\.vue$/ }, () => ({ path: 'remote', namespace: 'fixture' }))
      api.onResolve({ filter: /api\/propertyHistory$/ }, () => ({ path: 'property-history', namespace: 'fixture' }))
      api.onResolve({ filter: /useDeviceDiagnosticsPanel$/ }, () => ({ path: 'diagnostics', namespace: 'fixture' }))
      api.onResolve({ filter: /api\/commandSupports$/ }, () => ({ path: 'command-support', namespace: 'fixture' }))
      api.onResolve({ filter: /useOverviewConfiguration$/ }, () => ({ path: 'navigation', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue-router$/ }, () => ({ path: 'route', namespace: 'fixture' }))
      api.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'api', namespace: 'fixture' }))
      api.onResolve({ filter: /views\/device\/alarm\/service$/ }, () => ({ path: 'levels', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue$/ }, () => ({ path: 'vue', external: true }))
      api.onResolve({ filter: /^@jetlinks-web-core\/(store\/user|utils\/project-runtime|utils\/request-context)$/ }, args => ({ path: args.path, namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\// }, args => ({ path: sourcePath(path.join(core, args.path.slice('@jetlinks-web-core/'.length))) }))
      api.onResolve({ filter: /^@device-manager-ui\// }, args => ({ path: sourcePath(path.join(root, args.path.slice('@device-manager-ui/'.length))) }))
      api.onResolve({ filter: /\.vue$/ }, args => ({ path: path.resolve(args.resolveDir, args.path), namespace: 'sfc' }))
      api.onLoad({ filter: /.*/, namespace: 'sfc' }, args => ({ contents: compiledFiles.has(path.basename(args.path)) ? compileSfc(args.path) : 'export default {render:()=>null}', loader: 'ts', resolveDir: path.dirname(args.path) }))
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, args => {
        if (args.path === 'canvas') return { loader: 'js', resolveDir: root, contents: `
          import { h, onMounted, ref } from 'vue'; import { useDeviceDetailWidget } from ${JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/hooks/useDeviceDetailWidget.ts'))};
          import Metrics from ${JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/Metrics/Metrics.vue'))};
          const kinds=${JSON.stringify(kinds)}; const Widget={props:['kind'],setup(props){useDeviceDetailWidget(props.kind,ref({componentProps:{['deviceDetail'+props.kind]:{refreshSeconds:0}}}),ref(false));return()=>null}};
          export const DashBoardCanvas={inheritAttrs:false,props:['modelValue','catalog','editable','layoutEditable','storageKey','appendMissingLayoutIds','previewMode','scrollMode'],setup(props){onMounted(()=>context.canvasMounts.push({key:props.storageKey, append:props.appendMissingLayoutIds, editable:props.editable, layoutEditable:props.layoutEditable}));return()=>[...kinds.map(kind=>h(Widget,{kind})),...(props.modelValue.components.some(item=>item.visible !== false)?[h(Metrics,{isEdit:props.previewMode})]:[])]}};` }
        if (args.path === 'empty') return { loader: 'js', contents: 'export default {}' }
        if (args.path === 'table-actions') return { loader: 'js', contents: "import { h } from 'vue'; const TableActions={setup(_,ctx){return()=>[ctx.slots.trigger?.({open:false}),ctx.slots.default?.()]}}; export default TableActions; export const TableActionsItem={setup(_,ctx){return()=>h('div',ctx.slots.default?.())}}" }
        if (args.path === 'dashboard') return { loader: 'js', resolveDir: root, contents: `import { computed, ref } from 'vue'; export function useDeviceDetailDashboard(_context,_width,showMetrics){return {catalog:ref({components:{}}),dashboard:computed(()=>({canvas:{},components:[{id:"deviceDetailMetrics",visible:showMetrics.value}]})),storageKey:computed(()=> 'device-overview:'+context.layoutScope.value),loading:ref(false),errors:ref([]),reload(){}}}` }
        if (args.path === 'size') return { loader: 'js', resolveDir: root, contents: `import { ref } from 'vue'; export const useElementSize=()=>({width:ref(1024)})` }
        if (args.path === 'properties-view') return { loader: 'js', contents: `import { h } from 'vue'; export default {setup(_,ctx){return()=>h('div',[ctx.slots.actions?.(),h('properties-column',ctx.slots['after-properties']?.()),ctx.slots.panels?.({range:'24h'})])}}` }
        if (args.path === 'communication-view') return { loader: 'js', resolveDir: root, contents: `
          import { h, ref, toRef } from 'vue'; import { useDeviceDetailWidget } from ${JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/hooks/useDeviceDetailWidget.ts'))};
          export default {props:['preview'],setup(props,{slots}){useDeviceDetailWidget('MessageTrend',ref(undefined),toRef(props,'preview'));return()=>h('overview-communication',[h('overview-alarms',slots.alarms?.())])}}` }
        if (args.path === 'remote') return { loader: 'js', contents: `import { h, onMounted } from 'vue'; export default {props:['remoteName','componentName','componentProps'],setup(props,{slots}){onMounted(()=>{context.metricPanels.push([props.remoteName,props.componentName,props.componentProps.deviceId,typeof props.componentProps.cardResultAction]);context.resolveDiagnosis=props.componentProps.cardResultAction;context.readPropertyHistory=props.componentProps.readCardInputHistory});return()=>h('overview-metric-preview',{'data-preview-limit':props.componentProps.previewLimit},slots.actions?.())}}` }
        if (args.path === 'property-history') return { loader: 'js', contents: `export const getPropertyData=(...args)=>{context.calls.push(['property-history', ...args]);return {status:200,result:{data:[{timestamp:20,value:12}]}}}` }
        if (args.path === 'diagnostics') return { loader: 'js', contents: 'export const useDeviceDiagnosticsPanel=()=>({canDiagnoseDevice:id=>context.diagnosisDevice.value===id,open:snapshot=>context.diagnostics.push(snapshot)})' }
        if (args.path === 'navigation') return { loader: 'js', contents: `import { computed } from 'vue'; export const useOverviewConfiguration=(id,preview)=>({canConfigure:computed(()=>!!id.value&&!preview.value),openMetrics(){context.metricNavigations++},openAlarms(){},openProperties(){}})` }
        if (args.path === 'route') return { loader: 'js', contents: 'export const useRoute=()=>context.route' }
        if (args.path === 'api') return { loader: 'js', contents: `export const iotDeviceDetailRealApi=context.api;export const formatApiTime=v=>v===undefined?'--':String(v);export const subscribeDeviceProperties=(...args)=>context.subscribe(...args)` }
        if (args.path === 'levels') return { loader: 'js', contents: 'export const queryDefaultAlarmLevels=()=>context.levels()' }
        if (args.path === 'i18n') return { loader: 'js', contents: `export const useI18n=()=>({t:key=>key})` }
        if (args.path.endsWith('/user')) return { loader: 'js', contents: 'export const useUserStore=()=>context.user' }
        if (args.path.endsWith('/project-runtime')) return { loader: 'js', contents: 'export const getProjectCodeFromLocation=()=>context.project.value' }
        if (args.path === 'command-support') return { loader: 'js', contents: 'export const hasCommandSupport=id=>context.probeMetrics(id)' }
        return { loader: 'js', contents: 'export const getBaseApi=()=>context.baseApi.value; export const getRequestBaseApi=getBaseApi' }
      })
    }}] })
  return result.outputFiles[0].text
}

const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [] }), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text }, patchProp(node, key, _previous, value) { node[key] = value },
  parentNode: node => node.parent, nextSibling: node => node?.parent?.children?.[node.parent.children.indexOf(node) + 1] ?? null,
  remove(node) { const siblings = node?.parent?.children; if (siblings) { const index = siblings.indexOf(node); if (index >= 0) siblings.splice(index, 1) } },
  insert(node, parent, anchor) { parent.children ??= []; const previous = node.parent?.children; if (previous) { const index = previous.indexOf(node); if (index >= 0) previous.splice(index, 1) } node.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at >= 0) parent.children.splice(at, 0, node); else parent.children.push(node) },
})

test('the overview gates live readers and reuses metric preview when switching to a personal canvas', async t => {
  const calls = [], subscriptions = [], canvasMounts = [], metricPanels = [], code = await bundle()
  const probes = []; let finishProbe
  let metricSupported = new Promise(resolve => { finishProbe = resolve })
  const context = { probeMetrics: async id => { probes.push(id); return metricSupported }, calls, subscriptions, canvasMounts, metricPanels, metricNavigations: 0, diagnostics: [], diagnosisDevice: vue.ref(''), layoutScope: vue.ref('a'), user: vue.reactive({ userInfo: { id: 'u' } }), route: vue.reactive({ fullPath: '/', params: {}, query: {} }), project: vue.ref('p'), baseApi: vue.ref('/api'),
    api: { queryOverviewSummary: async value => { calls.push(['summary', value]); return { result: { activeDuration: { total: 0, buckets: [] }, upstream: { total: 0, buckets: [] }, downstream: { total: 0, buckets: [] }, traffic: { total: 0, upstreamBytes: 0, downstreamBytes: 0, buckets: [] } } } }, queryAlarmByDevice: async () => { calls.push(['alarms']); return { result: { data: [] } } }, getDeviceDetail: async () => { calls.push(['detail']); return { result: { productId: 'P', metadata: { properties: [{ id: 'key', expands: { isKeyMetric: true }, valueType: { type: 'int' } }] } } } }, queryDashboard: async () => { calls.push(['properties']); return { result: [] } } },
    levels: async () => { calls.push(['levels']); return [] }, subscribe: (...args) => { const item = { args, disposed: false }; subscriptions.push(item); return { unsubscribe() { item.disposed = true } } }, }
  const module = { exports: {} }
  Function('module', 'exports', 'require', 'context', code)(module, module.exports, require, context)
  const props = vue.reactive({ deviceId: 'A', active: false, preview: false, refreshKey: 0 })
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, props) })
  app.component('a-spin', { render: () => null })
  app.component('a-button', { setup: (_, { slots }) => () => vue.h('button', slots.default?.()) })
  app.component('a-radio-group', { render: () => null })
  app.component('a-radio-button', { render: () => null })
  app.component('AIcon', { render: () => null })
  const root = { children: [] }
  const find = (node, match) => (match(node) ? node : (node.children || []).map(child => find(child, match)).find(Boolean))
  app.mount(root); t.after(() => app.unmount()); await tick()
  assert.equal(calls.length, 0, 'inactive page must not start device readers')
  assert.deepEqual(metricPanels, [])
  assert.deepEqual(probes, [])
  assert.deepEqual(canvasMounts, [])
  props.active = true; await tick()
  assert.deepEqual(probes, ['ruleService:metricConfig'])
  assert.deepEqual(canvasMounts, [], 'a new visitor reads the recommended composition, not the legacy canvas')
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, 1)
  assert.equal(calls.filter(([kind]) => kind === 'detail').length, 1)
  assert.equal(subscriptions.length, 1)
  assert.deepEqual(metricPanels, [], 'ordinary overview reads are not blocked while capability is pending')
  finishProbe(true); await tick()
  assert.deepEqual(metricPanels, [['rule-engine-manager-ui', 'MetricDeviceOverview', 'A', 'function']])
  assert.equal(calls.some(([kind]) => kind === 'property-history'), false, 'the summary does not read history on entry')
  const history = await context.readPropertyHistory({ kind: 'property', id: 'voltage' }, 'A', [10, 30])
  assert.deepEqual(history.values, [{ metricId: 'voltage', value: 12, timestamp: 20, eventTime: 20 }])
  const [, target, property, query] = calls.find(([kind]) => kind === 'property-history')
  assert.equal(target, 'A')
  assert.equal(property, 'voltage')
  assert.equal(query.pageSize, 200)
  const communication = find(root, node => node.tag === 'overview-communication')
  assert.equal(communication.children[0].tag, 'overview-alarms')
  const propertyColumn = find(root, node => node.tag === 'properties-column')
  const metricPreview = find(propertyColumn, node => node.tag === 'overview-metric-preview')
  assert.equal(metricPreview['data-preview-limit'], 5)
  assert.equal(find(communication, node => node.tag === 'overview-metric-preview'), undefined)
  const allMetrics = find(metricPreview, node => node.tag === 'button')
  assert.equal(allMetrics.type, 'text')
  assert.equal(allMetrics.size, 'small')
  allMetrics.onClick()
  assert.equal(context.metricNavigations, 1)
  const reference = { configId: 'metric', outputId: 'state', targetType: 'device', targetId: 'A' }
  const result = { reference, name: 'Health', outputName: 'State', value: 'Normal', time: 10 }
  assert.equal(context.resolveDiagnosis(result), undefined, 'the metric preview itself remains visible without a diagnostic deployment')
  context.diagnosisDevice.value = 'A'
  context.resolveDiagnosis(result).run()
  assert.equal(context.diagnostics[0].title, 'Health · State')
  assert.equal(context.diagnostics[0].deviceId, 'A')
  assert.equal(context.resolveDiagnosis({ reference: { ...reference, targetId: 'B' } }), undefined)
  context.project.value = 'q'; await tick()
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, 2, 'scope changes remount the scoped reader set')
  assert.equal(metricPanels.length, 2, 'scope changes remount metric readers as well')
  const beforeRefresh = calls.filter(([kind]) => kind === 'summary').length
  props.refreshKey++; await vue.nextTick(); await Promise.resolve()
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, beforeRefresh + 1, 'refresh remounts the existing reader set')
  const lastRecommendedMount = metricPanels.length
  find(root, node => node.tag === 'button' && find(node, child => child.text === 'deviceOverviewVisual.customizeLayout')).onClick()
  await tick()
  assert.deepEqual(canvasMounts, [{ key: 'device-overview:a', append: ['deviceDetailMetrics'], editable: false, layoutEditable: true }])
  const metricWidget = find(root, node => node.class === 'device-detail-metrics')
  assert.ok(metricWidget)
  assert.equal(metricPanels.length, lastRecommendedMount + 1, 'only the canvas metric widget now mounts the shared preview')
  assert.deepEqual(metricPanels.at(-1), ['rule-engine-manager-ui', 'MetricDeviceOverview', 'A', 'function'])
  const metricHeader = find(metricWidget, node => node.tag === 'header')
  assert.ok(metricHeader.children.some(node => node.tag === 'h3'))
  const personalAllMetrics = metricHeader.children.find(node => node.tag === 'button')
  assert.equal(personalAllMetrics.type, 'link')
  assert.equal(find(metricWidget, node => node.tag === 'overview-metric-preview')['data-preview-limit'], undefined, 'personal widget uses the shared compact limit')
  assert.equal(personalAllMetrics.size, allMetrics.size)
  assert.equal(find(find(metricWidget, node => node.tag === 'overview-metric-preview'), node => node.tag === 'button'), undefined,
    'the personal card owns the only all-metrics action')
  personalAllMetrics.onClick()
  assert.equal(context.metricNavigations, 2)
  props.deviceId = 'B'; await tick()
  assert.equal(canvasMounts.length, 1, 'switching devices does not reset or remount the personal canvas')
  assert.equal(metricPanels.at(-1)[2], 'B', 'the shared metric preview remounts for the new device')
  metricSupported = false; context.baseApi.value = '/without-metrics'; await tick()
  assert.equal(find(root, node => node.class === 'device-detail-metrics'), undefined, 'unsupported personal layout never mounts the metric widget')
  assert.equal(canvasMounts.length, 1, 'capability changes do not remount the entire personal canvas')
  props.active = false; await vue.nextTick(); await Promise.resolve()
  assert.equal(subscriptions.every(item => item.disposed), true, 'deactivation releases the property subscription')
  await tick(); const beforePreview = calls.length, beforeMetricPreview = metricPanels.length
  props.preview = true; await tick()
  assert.equal(calls.length, beforePreview, 'preview never opens live readers')
  props.active = true; await tick()
  assert.equal(calls.length, beforePreview, 'activating a preview never opens live readers')
  assert.equal(metricPanels.length, beforeMetricPreview, 'the configuration preview does not load metric results')
})
