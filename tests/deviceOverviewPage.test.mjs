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
  const result = await build({ stdin: { contents: `export { default } from ${JSON.stringify(page)}`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external', tsconfigRaw: { compilerOptions: {} },
    plugins: [{ name: 'device-overview-page', setup(api) {
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/DashBoardCanvas$/ }, () => ({ path: 'canvas', namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/CloudEmpty\/index\.vue$/ }, () => ({ path: 'empty', namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\/components\/TableActions$/ }, () => ({ path: 'table-actions', namespace: 'fixture' }))
      api.onResolve({ filter: /useDeviceDetailDashboard$/ }, () => ({ path: 'dashboard', namespace: 'fixture' }))
      api.onResolve({ filter: /^@vueuse\/core$/ }, () => ({ path: 'size', namespace: 'fixture' }))
      api.onResolve({ filter: /DeviceOverviewDefault\.vue$/ }, () => ({ path: 'default-overview', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue-router$/ }, () => ({ path: 'route', namespace: 'fixture' }))
      api.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'api', namespace: 'fixture' }))
      api.onResolve({ filter: /views\/device\/alarm\/api$/ }, () => ({ path: 'levels', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      api.onResolve({ filter: /^vue$/ }, () => ({ path: 'vue', external: true }))
      api.onResolve({ filter: /^@jetlinks-web-core\/(store\/user|utils\/project-runtime|utils\/request-context)$/ }, args => ({ path: args.path, namespace: 'fixture' }))
      api.onResolve({ filter: /^@jetlinks-web-core\// }, args => ({ path: sourcePath(path.join(core, args.path.slice('@jetlinks-web-core/'.length))) }))
      api.onResolve({ filter: /^@device-manager-ui\// }, args => ({ path: sourcePath(path.join(root, args.path.slice('@device-manager-ui/'.length))) }))
      api.onResolve({ filter: /\.vue$/ }, args => ({ path: args.path, namespace: 'sfc' }))
      api.onLoad({ filter: /.*/, namespace: 'sfc' }, args => ({ contents: args.path === page ? compileSfc(args.path) : 'export default {}', loader: 'ts', resolveDir: path.dirname(args.path) }))
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, args => {
        if (args.path === 'canvas') return { loader: 'js', resolveDir: root, contents: `
          import { h, onMounted, ref } from 'vue'; import { useDeviceDetailWidget } from ${JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/hooks/useDeviceDetailWidget.ts'))};
          const kinds=${JSON.stringify(kinds)}; const Widget={props:['kind'],setup(props){useDeviceDetailWidget(props.kind,ref({componentProps:{['deviceDetail'+props.kind]:{refreshSeconds:0}}}),ref(false));return()=>null}};
          export const DashBoardCanvas={inheritAttrs:false,props:['modelValue','catalog','editable','layoutEditable','storageKey','previewMode','scrollMode'],setup(props){onMounted(()=>context.canvasMounts.push(props.storageKey));return()=>kinds.map(kind=>h(Widget,{kind}))}};` }
        if (args.path === 'empty') return { loader: 'js', contents: 'export default {}' }
        if (args.path === 'table-actions') return { loader: 'js', contents: "import { h } from 'vue'; const TableActions={setup(_,ctx){return()=>ctx.slots.trigger?.({open:false})}}; export default TableActions; export const TableActionsItem={setup(_,ctx){return()=>h('div',ctx.slots.default?.())}}" }
        if (args.path === 'dashboard') return { loader: 'js', resolveDir: root, contents: `import { computed, ref } from 'vue'; export function useDeviceDetailDashboard(){return {catalog:ref({components:{}}),dashboard:ref({canvas:{},components:[]}),storageKey:computed(()=> 'device-overview:'+context.layoutScope.value),loading:ref(false),errors:ref([]),reload(){}}}` }
        if (args.path === 'size') return { loader: 'js', resolveDir: root, contents: `import { ref } from 'vue'; export const useElementSize=()=>({width:ref(1024)})` }
        if (args.path === 'default-overview') return { loader: 'js', resolveDir: root, contents: `
          import { h, ref } from 'vue'; import { useDeviceDetailWidget } from ${JSON.stringify(path.join(root, 'visDashboard/DeviceDetail/hooks/useDeviceDetailWidget.ts'))};
          const Widget={props:['kind','preview'],setup(props){useDeviceDetailWidget(props.kind,ref(undefined),ref(props.preview));return()=>null}};
          export default {props:['deviceId','properties','preview','scope'],setup(props){return()=>['Properties','RecentAlarms','MessageTrend'].map(kind=>h(Widget,{kind,preview:props.preview}))}};` }
        if (args.path === 'route') return { loader: 'js', contents: 'export const useRoute=()=>context.route' }
        if (args.path === 'api') return { loader: 'js', contents: `export const iotDeviceDetailRealApi=context.api;export const formatApiTime=v=>v===undefined?'--':String(v);export const subscribeDeviceProperties=(...args)=>context.subscribe(...args)` }
        if (args.path === 'levels') return { loader: 'js', contents: 'export const queryDefaultAlarmLevels=()=>context.levels()' }
        if (args.path === 'i18n') return { loader: 'js', contents: `export const useI18n=()=>({t:key=>key})` }
        if (args.path.endsWith('/user')) return { loader: 'js', contents: 'export const useUserStore=()=>context.user' }
        if (args.path.endsWith('/project-runtime')) return { loader: 'js', contents: 'export const getProjectCodeFromLocation=()=>context.project.value' }
        return { loader: 'js', contents: 'export const getBaseApi=()=>context.baseApi.value' }
      })
    }}] })
  return result.outputFiles[0].text
}

const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [] }), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text }, patchProp() {},
  parentNode: node => node.parent, nextSibling: node => node?.parent?.children?.[node.parent.children.indexOf(node) + 1] ?? null,
  remove(node) { const siblings = node?.parent?.children; if (siblings) { const index = siblings.indexOf(node); if (index >= 0) siblings.splice(index, 1) } },
  insert(node, parent, anchor) { parent.children ??= []; const previous = node.parent?.children; if (previous) { const index = previous.indexOf(node); if (index >= 0) previous.splice(index, 1) } node.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at >= 0) parent.children.splice(at, 0, node); else parent.children.push(node) },
})

test('recommended overview gates live readers and remounts them for refresh', async () => {
  const calls = [], subscriptions = [], canvasMounts = [], code = await bundle()
  const context = { calls, subscriptions, canvasMounts, layoutScope: vue.ref('a'), user: vue.reactive({ userInfo: { id: 'u' } }), route: vue.reactive({ fullPath: '/', params: {}, query: {} }), project: vue.ref('p'), baseApi: vue.ref('/api'),
    api: { queryOverviewSummary: async value => { calls.push(['summary', value]); return { result: { activeDuration: { total: 0, buckets: [] }, upstream: { total: 0, buckets: [] }, downstream: { total: 0, buckets: [] }, traffic: { total: 0, upstreamBytes: 0, downstreamBytes: 0, buckets: [] } } } }, queryAlarmByDevice: async () => { calls.push(['alarms']); return { result: { data: [] } } }, getDeviceDetail: async () => { calls.push(['detail']); return { result: { productId: 'P', metadata: { properties: [{ id: 'key', expands: { isKeyMetric: true }, valueType: { type: 'int' } }] } } } }, queryDashboard: async () => { calls.push(['properties']); return { result: [] } } },
    levels: async () => { calls.push(['levels']); return [] }, subscribe: (...args) => { const item = { args, disposed: false }; subscriptions.push(item); return { unsubscribe() { item.disposed = true } } }, }
  const module = { exports: {} }
  Function('module', 'exports', 'require', 'context', code)(module, module.exports, require, context)
  const props = vue.reactive({ deviceId: 'A', active: false, preview: false, refreshKey: 0 })
  const app = renderer.createApp({ render: () => vue.h(module.exports.default, props) })
  app.component('a-spin', { render: () => null })
  app.component('a-button', { render: () => null })
  app.component('a-radio-group', { render: () => null })
  app.component('a-radio-button', { render: () => null })
  app.component('AIcon', { render: () => null })
  app.mount({ children: [] }); await tick()
  assert.equal(calls.length, 0, 'inactive page must not start device readers')
  assert.deepEqual(canvasMounts, [])
  props.active = true; await tick()
  assert.deepEqual(canvasMounts, [], 'a new visitor reads the recommended composition, not the legacy canvas')
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, 1)
  assert.equal(calls.filter(([kind]) => kind === 'detail').length, 1)
  assert.equal(subscriptions.length, 1)
  context.project.value = 'q'; await tick()
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, 2, 'scope changes remount the scoped reader set')
  const beforeRefresh = calls.filter(([kind]) => kind === 'summary').length
  props.refreshKey++; await vue.nextTick(); await Promise.resolve()
  assert.equal(calls.filter(([kind]) => kind === 'summary').length, beforeRefresh + 1, 'refresh remounts the existing reader set')
  props.active = false; await vue.nextTick(); await Promise.resolve()
  assert.equal(subscriptions.every(item => item.disposed), true, 'deactivation releases the property subscription')
  await tick(); const beforePreview = calls.length
  props.preview = true; await tick()
  assert.equal(calls.length, beforePreview, 'preview never opens live readers')
  props.active = true; await tick()
  assert.equal(calls.length, beforePreview, 'activating a preview never opens live readers')
  app.unmount()
})
