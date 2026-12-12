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
let bundled
async function component() {
  bundled ??= build({
    stdin: { contents: 'export { default } from ' + JSON.stringify(page), resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', packages: 'external',
    plugins: [{ name: 'overview-alarm-test', setup(api) {
      api.onResolve({ filter: /DeviceOverviewAlarms\.vue$/ }, () => ({ path: page, namespace: 'sfc' }))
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
      api.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: file }) => ({ loader: 'js', resolveDir: root, contents: file === 'rows'
        ? "import {h} from 'vue';export default {props:['rows'],setup:p=>()=>h('ol',{'data-records':p.rows.map(r=>r.id).join(',')},p.rows.map(r=>h('li',r.title))) }"
        : "export const useI18n=()=>({t:(key,args)=>key==='comm.table.empty-2'?'--':key+(args?JSON.stringify(args):'')})" }))
    } }],
  })
  const result = await bundled, mod = { exports: {} }
  Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports.default
}
const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [], props: {} }), createText: text => ({ text }), createComment: () => ({ text: '' }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text },
  patchProp: (node, key, old, value) => { node.props[key] = value },
  parentNode: node => node.parent, nextSibling: node => node?.parent?.children?.[node.parent.children.indexOf(node) + 1] ?? null,
  remove(node) { const siblings = node?.parent?.children; if (siblings) { const at = siblings.indexOf(node); if (at >= 0) siblings.splice(at, 1) } },
  insert(node, parent, anchor) { parent.children ??= []; const old = node.parent?.children; if (old) { const at = old.indexOf(node); if (at >= 0) old.splice(at, 1) } node.parent = parent; const at = anchor ? parent.children.indexOf(anchor) : -1; if (at >= 0) parent.children.splice(at, 0, node); else parent.children.push(node) },
})
const walk = node => [node, ...(node.children ?? []).flatMap(walk)]
const text = node => walk(node).map(item => item.text ?? '').join(' ')
async function mount(input) {
  const props = vue.reactive(input), target = { children: [] }, events = []
  const Page = await component()
  const app = renderer.createApp({ render: () => vue.h(Page, { ...props, onRetry: () => events.push('retry'), onOpen: () => events.push('open') }) })
  app.config.warnHandler = () => {}
  app.component('AIcon', { render: () => null })
  app.mount(target); await tick()
  return { props, target, events, app }
}
const alarm = (id, levelValue = 3) => ({ id, title: id, time: '12:34', levelValue, level: 'level-' + levelValue, summary: 'reason', trigger: 'trigger', duration: '1 min' })

test('zero current alarms stays compact and expands recent records without inventing current alarms', async () => {
  const view = await mount({ overview: { currentTotal: 0, current: [], recent: [alarm('old')] } })
  assert(text(view.target).includes('noActiveAlarms'))
  assert(!text(view.target).includes('old'))
  const details = walk(view.target).find(node => node.tag === 'details')
  assert.equal(details.props.open, false)
  details.props.onToggle({ currentTarget: { open: true } }); await tick()
  assert(text(view.target).includes('old'))
  assert.equal(walk(view.target).filter(node => node.tag === 'ol').length, 1)
  view.app.unmount()
})
test('unknown total is not a list count and the summary uses latest time-ordered record', async () => {
  const view = await mount({ overview: { current: [alarm('latest', 3), alarm('older-higher-level', 1)], recent: [] } })
  assert(text(view.target).includes('--'))
  assert(text(view.target).includes('latest'))
  assert(!text(view.target).includes('older-higher-level'))
  assert(!text(view.target).includes('noActiveAlarms'))
  view.app.unmount()
})
test('loading and failure hide prior alarm facts, retry and full-record navigation keep separate actions', async () => {
  const view = await mount({ overview: { currentTotal: 0, current: [], recent: [] }, error: true, canNavigate: false })
  assert(!text(view.target).includes('noActiveAlarms'))
  assert(walk(view.target).some(node => node.props?.role === 'alert'))
  walk(view.target).find(node => node.tag === 'a-button').props.onClick(); assert.deepEqual(view.events, ['retry'])
  view.props.loading = true; await tick()
  assert(!walk(view.target).some(node => node.props?.role === 'alert'))
  view.props.loading = false; view.props.error = false; view.props.canNavigate = true; await tick()
  const button = walk(view.target).find(node => node.tag === 'a-button')
  button.props.onClick(); assert.deepEqual(view.events, ['retry', 'open'])
  view.app.unmount()
})
