import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url), vue = require('vue'), { build } = require('esbuild')
const root = fileURLToPath(new URL('../', import.meta.url))
const coreRequire = createRequire(path.resolve(root, '../../jetlinks-web-core/package.json'))
const { parse, compileScript, compileTemplate } = coreRequire('vue/compiler-sfc')
const tick = async () => { await vue.nextTick(); await new Promise(setImmediate) }
const page = path.join(root, 'components/DeviceOverview/DeviceOverviewAlarms.vue')
const widgets = path.join(root, 'visDashboard/DeviceDetail/components')
let bundled
async function components(inputs) {
  bundled ??= build({
    stdin: { contents: `export { default as Overview } from ${JSON.stringify(page)};
      export { default as Widget } from ${JSON.stringify(path.join(widgets, 'DeviceDetailWidget.vue'))};`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external',
    plugins: [{ name: 'overview-alarm-test', setup(api) {
      api.onResolve({ filter: /DeviceOverviewAlarms\.vue$/ }, () => ({ path: page, namespace: 'sfc' }))
      api.onResolve({ filter: /(?:AlarmOverviewPanel|DeviceDetailWidget)\.vue$/ }, args => ({ path: path.join(widgets, path.basename(args.path)), namespace: 'sfc' }))
      api.onResolve({ filter: /useDeviceDetailWidget$/ }, () => ({ path: 'widget-hook', namespace: 'fixture' }))
      api.onResolve({ filter: /useOverviewConfiguration$/ }, () => ({ path: 'navigation', namespace: 'fixture' }))
      api.onResolve({ filter: /(?:useSummaryPresentation|DocumentHelp|CloudEmpty\/index\.vue|StatPanel\.vue|MessageTrendPanel\.vue|PropertiesPanel\.vue)$/ }, () => ({ path: 'unused', namespace: 'fixture' }))
      api.onResolve({ filter: /AlarmsPanel\.vue$/ }, () => ({ path: 'rows', namespace: 'fixture' }))
      api.onResolve({ filter: /DeviceDetail\/shared$/ }, () => ({ path: path.join(root, 'visDashboard/DeviceDetail/shared.ts') }))
      api.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      api.onLoad({ filter: /.*/, namespace: 'sfc' }, ({ path: file }) => {
        const { descriptor, errors } = parse(readFileSync(file, 'utf8'), { filename: file })
        assert.deepEqual(errors, [])
        const script = compileScript(descriptor, { id: 'alarm', genDefaultAs: '__sfc__' })
        const template = compileTemplate({ source: descriptor.template.content, filename: file, id: 'alarm', compilerOptions: { bindingMetadata: script.bindings } })
        assert.deepEqual(template.errors, [])
        return { loader: 'ts', resolveDir: path.dirname(file), contents: script.content + '\n' + template.code.replace('export function render', 'function render') + '\n__sfc__.render=render;export default __sfc__' }
      })
      const fixtures = {
        rows: "import {h} from 'vue';export default {props:['rows'],setup:p=>()=>h('ol',{'data-records':p.rows.map(r=>r.id).join(',')},p.rows.map(r=>h('li',r.title))) }",
        i18n: "export const useI18n=()=>({t:(key,args)=>key==='comm.table.empty-2'?'--':key+(args?JSON.stringify(args):'')})",
        'widget-hook': "import {toRef,ref} from 'vue';export const useDeviceDetailWidget=()=>({config:ref({}),deviceId:ref('device-a'), identity:ref('device-a'),alarmOverview:toRef(inputs,'overview'),loading:toRef(inputs,'loading'),error:toRef(inputs,'error')})",
        navigation: "import {toRef} from 'vue';export const useOverviewConfiguration=()=>({canConfigure:toRef(inputs,'canNavigate')})",
        unused: "import {ref} from 'vue';export const useSummaryPresentation=()=>({cards:ref({})});export default {render:()=>null}",
      }
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: file }) => ({ loader: 'js', resolveDir: root, contents: fixtures[file] }))
    } }],
  })
  const result = await bundled, mod = { exports: {} }
  Function('module', 'exports', 'require', 'inputs', result.outputFiles[0].text)(mod, mod.exports, require, inputs)
  return mod.exports
}
const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [], props: {}, style: {} }), createText: text => ({ text }), createComment: () => ({ text: '' }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text },
  patchProp: (node, key, old, value) => { node.props[key] = value },
  parentNode: node => node.parent, nextSibling: node => node?.parent?.children?.[node.parent.children.indexOf(node) + 1] ?? null,
  remove(node) { const siblings = node?.parent?.children; if (siblings) { const at = siblings.indexOf(node); if (at >= 0) siblings.splice(at, 1) } },
  insert(node, parent, anchor) { parent.children ??= []; const old = node.parent?.children; if (old) { const at = old.indexOf(node); if (at >= 0) old.splice(at, 1) } node.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at >= 0) parent.children.splice(at, 0, node); else parent.children.push(node) },
})
const walk = node => [node, ...(node.children ?? []).flatMap(walk)]
const text = node => walk(node).map(item => item.text ?? '').join(' ')
async function mount(input, personal = false) {
  const props = vue.reactive(input), target = { children: [] }, events = []
  const { Overview, Widget } = await components(props)
  const app = renderer.createApp({ render: () => personal ? vue.h(Widget, { kind: 'RecentAlarms' })
    : vue.h(Overview, { ...props, onRetry: () => events.push('retry'), onOpen: () => events.push('open') }) })
  app.config.warnHandler = () => {}
  app.component('AIcon', { render: () => null })
  app.mount(target); await tick()
  return { props, target, events, app }
}
const alarm = (id, levelValue = 3) => ({ id, title: id, time: '12:34', levelValue, level: 'level-' + levelValue, summary: 'reason', trigger: 'trigger', duration: '1 min' })

for (const personal of [false, true]) {
  const layout = personal ? 'personal widget' : 'recommended overview'
  test(`${layout} shows only current alarms and expands only when there are more preview rows`, async t => {
    const view = await mount({ overview: { currentTotal: 8, current: [alarm('latest'), alarm('another-current')] }, canNavigate: true }, personal)
    t.after(() => view.app.unmount())
    const find = predicate => walk(view.target).find(predicate)
    const badge = find(node => node.props?.class?.endsWith?.(personal ? '__alarm-count' : '__count'))
    assert.equal(text(badge), '8')
    assert(text(view.target).includes('latest'))
    assert(!text(view.target).includes('another-current'))
    const toggle = () => find(node => node.props?.['aria-controls'])
    assert.equal(toggle().props['aria-expanded'], false)
    toggle().props.onClick(); await tick()
    assert.equal(toggle().props['aria-expanded'], true)
    const lists = walk(view.target).filter(node => node.tag === 'ol')
    assert.equal(lists.length, 1)
    assert.equal(lists[0].props['data-records'], 'latest,another-current')
    assert.equal(walk(view.target).filter(node => node.text === 'latest').length, 1)
    assert(!text(view.target).includes('recentAlarmHistory'))
    toggle().props.onClick(); await tick()
    assert.equal(toggle().props['aria-expanded'], false)
    assert(!text(view.target).includes('another-current'))

    view.props.overview = { currentTotal: 8, current: [alarm('latest')] }; await tick()
    assert.equal(toggle(), undefined, 'a total larger than the loaded preview does not create an empty expansion')
    view.props.overview = { currentTotal: 0, current: [] }; await tick()
    assert(text(view.target).includes('noActiveAlarms'))
    assert.equal(toggle(), undefined)
    assert(find(node => node.tag === 'a-button' && text(node).includes('viewAllAlarms')))
  })
}
test('unknown total is not a list count and the summary uses latest time-ordered record', async () => {
  const view = await mount({ overview: { current: [alarm('latest', 3), alarm('older-higher-level', 1)] } })
  assert(text(view.target).includes('--'))
  assert(text(view.target).includes('latest'))
  assert(!text(view.target).includes('older-higher-level'))
  assert(!text(view.target).includes('noActiveAlarms'))
  view.app.unmount()
})
test('loading and failure hide prior alarm facts, retry and full-record navigation keep separate actions', async () => {
  const view = await mount({ overview: { currentTotal: 0, current: [] }, error: true, canNavigate: false })
  assert(!text(view.target).includes('noActiveAlarms'))
  assert(walk(view.target).some(node => node.props?.role === 'alert'))
  walk(view.target).find(node => node.tag === 'a-button').props.onClick(); assert.deepEqual(view.events, ['retry'])
  view.props.loading = true; await tick()
  assert(!walk(view.target).some(node => node.props?.role === 'alert'))
  view.props.loading = false; view.props.error = false; view.props.canNavigate = true; await tick()
  const button = walk(view.target).find(node => node.tag === 'a-button')
  assert.equal(button.props.type, 'text')
  assert.equal(button.props.size, 'small')
  button.props.onClick(); assert.deepEqual(view.events, ['retry', 'open'])
  view.app.unmount()
})
