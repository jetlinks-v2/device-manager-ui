import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url)
const vue = require('vue')
const root = path.resolve(import.meta.dirname, '..')
const file = path.join(root, 'visDashboard/DeviceDetail/components/PropertiesPanel.vue')
let bundled

async function component() {
  if (bundled) return bundled
  const result = await build({
    stdin: { contents: `export { default } from ${JSON.stringify(file)}`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'],
    plugins: [{ name: 'properties-panel-fixture', setup(plugin) {
      plugin.onResolve({ filter: /PropertiesPanel\.vue$/ }, args => ({ path: args.path, namespace: 'sfc' }))
      plugin.onLoad({ filter: /.*/, namespace: 'sfc' }, ({ path: filename }) => {
        const source = readFileSync(filename, 'utf8')
          .replace("import { computed, defineAsyncComponent, ref, watch, type PropType } from 'vue'", "import { computed, h, ref, watch, type PropType } from 'vue'")
          .replace(/const PropertyDetail = defineAsyncComponent\([\s\S]*?\nconst props =/, "const PropertyDetail = { setup: () => () => h('div', { class: 'history-modal' }) }\nconst props =")
        return {
        contents: compileScript(parse(source, { filename }).descriptor, { id: 'properties-panel', inlineTemplate: true }).content,
        loader: 'ts', resolveDir: path.dirname(filename),
      }})
      plugin.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      plugin.onResolve({ filter: /^@jetlinks-web-core\/components$/ }, () => ({ path: 'card', namespace: 'fixture' }))
      plugin.onResolve({ filter: /CloudEmpty\/index\.vue$/ }, () => ({ path: 'empty', namespace: 'fixture' }))
      plugin.onResolve({ filter: /ObjectMemberValue\.vue$/ }, () => ({ path: 'value', namespace: 'fixture' }))
      plugin.onResolve({ filter: /useObjectPresentationRegistry$/ }, () => ({ path: 'registry', namespace: 'fixture' }))
      plugin.onResolve({ filter: /object-capability\/presentations$/ }, () => ({ path: 'presentations', namespace: 'fixture' }))
      plugin.onResolve({ filter: /IotDevicePropertyDetailModal\.vue$/ }, () => ({ path: 'detail', namespace: 'fixture' }))
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: name }) => ({ loader: 'js', contents: ({
        i18n: 'export const useI18n=()=>({t:key=>key})',
        card: "import {h} from 'vue';export const CardSummary={props:['data'],emits:['click'],setup(props,ctx){return()=>h('article',{...ctx.attrs,onClick:event=>ctx.emit('click',props.data,event)},[ctx.slots.title?.(),ctx.slots.meta?.(),ctx.slots.footer?.()])}}",
        empty: "import {h} from 'vue';export default {setup(_,ctx){return()=>h('div',ctx.slots.default?.())}}",
        value: "import {h} from 'vue';export default {props:['value','object','member','metadata'],emits:['open'],setup(props,{emit}){context.seen.push(props);return()=>h('button',{class:'reference',onClick:()=>emit('open',{type:'device',id:'related'})},String(props.value))}}",
        registry: 'export const useObjectPresentationRegistry=()=>context.registry',
        presentations: 'export const objectPresentation=(type,registry)=>registry[type]',
        detail: "import {h} from 'vue';export default {setup:()=>()=>h('div',{class:'history-modal'})}",
      })[name] }))
    }}],
  })
  const module = { exports: {} }
  Function('require', 'module', 'exports', 'context', result.outputFiles[0].text)(require, module, module.exports, globalThis.__propertiesPanelContext)
  bundled = module.exports.default
  return bundled
}

async function previewRows() {
  const result = await build({ entryPoints: [path.join(root, 'visDashboard/DeviceDetail/services/preview.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', plugins: [{ name: 'preview-api', setup(api) { api.onResolve({ filter: /iotDeviceDetailReal\.service$/ }, () => ({ path: 'api', namespace: 'preview' })); api.onLoad({ filter: /.*/, namespace: 'preview' }, () => ({ contents: 'export const iotDeviceDetailRealApi={};export const formatApiTime=String', loader: 'js' })) } }] })
  const module = { exports: {} }
  Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports)
  return module.exports.previewProperties()
}

const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [], props: {} }), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text }, patchProp: (node, key, _old, value) => { node.props[key] = value },
  parentNode: node => node.parent, nextSibling: () => null,
  remove(node) { const items = node.parent?.children; const index = items?.indexOf(node); if (index >= 0) items.splice(index, 1) },
  insert(node, parent, anchor) { node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; index < 0 ? parent.children.push(node) : parent.children.splice(index, 0, node) },
})
const find = (node, predicate) => predicate(node) ? node : (node.children || []).map(item => find(item, predicate)).find(Boolean)
const row = (id, rawValue, value, valueType, unit = valueType.unit) => ({ id, identifier: id, name: id, rawValue, hasValue: true, value, valueType, dataType: valueType.type, unit, updatedAt: '--', accessMode: 'none', writable: false, groupId: '', groupName: '', description: `${id} description`, tone: 'normal' })
const Button = { setup: (_props, { attrs, slots }) => () => vue.h('button', attrs, slots.default?.()) }

test('property rows preserve raw values and metadata, with independent navigation and history', async () => {
  const calls = [], seen = []
  globalThis.__propertiesPanelContext = { seen, registry: vue.ref({ device: { open: object => calls.push(object) } }) }
  const Panel = await component()
  const rows = [
    row('enabled', false, 'Closed', { type: 'boolean', falseText: 'Closed' }),
    row('mode', 2, 'Running', { type: 'enum', elements: [{ value: 2, text: 'Running' }] }),
    { ...row('temperature', 12.5, '12.5', { type: 'double', unit: { id: 'celsius', symbol: '℃' } }, '℃'), dataType: 'number' },
    row('pressure', 101.3, '101.3 kPa', { type: 'double', unit: 'kPa-id' }, 'kPa'),
    row('payload', { state: 'ok' }, '{"state":"ok"}', { type: 'object' }),
  ]
  const app = renderer.createApp(Panel, { rows, deviceId: 'device-1', pageSize: 5, isEdit: false })
  app.component('a-pagination', { render: () => null })
  app.component('a-button', Button)
  const root = { children: [] }; app.mount(root)
  assert.deepEqual(seen.map(item => item.value), [false, 2, 12.5, 101.3, { state: 'ok' }])
  assert.equal(seen[0].object.id, 'device-1')
  assert.deepEqual(seen[1].member.ref, { type: 'device', providerId: 'device-data', kind: 'property', id: 'mode' })
  assert.deepEqual(seen[2].metadata.valueType, { type: 'double', unit: '℃' })
  assert.equal(seen[3].metadata.valueType.unit, 'kPa-id')
  assert.equal(seen[4].metadata.name, 'payload')

  const reference = find(root, node => node.props?.class === 'reference')
  const card = find(root, node => node.tag === 'article')
  reference.props.onClick()
  await vue.nextTick()
  assert.deepEqual(calls, [{ type: 'device', id: 'related' }])
  assert.equal(find(root, node => node.props?.class === 'history-modal'), undefined)
  assert.equal(card.props.onClick, undefined, 'a reading row cannot intercept nested value controls')
  assert.equal(card.props.onKeydown, undefined)
  const history = find(root, node => node.props?.class === 'detail-property__history')
  history.props.onClick()
  await vue.nextTick()
  assert.ok(find(root, node => node.props?.class === 'history-modal'))
  app.unmount()

  const editRoot = { children: [] }
  const editApp = renderer.createApp(Panel, { rows: rows.slice(0, 1), deviceId: 'device-1', pageSize: 1, isEdit: true })
  editApp.component('a-pagination', { render: () => null })
  editApp.component('a-button', Button)
  editApp.mount(editRoot)
  const editCard = find(editRoot, node => node.tag === 'article')
  const editReference = find(editRoot, node => node.props?.class === 'reference')
  editReference.props.onClick()
  assert.equal(editCard.props.onClick, undefined)
  assert.equal(find(editRoot, node => node.props?.class === 'detail-property__history'), undefined)
  await vue.nextTick()
  assert.deepEqual(calls, [{ type: 'device', id: 'related' }])
  assert.equal(find(editRoot, node => node.props?.class === 'history-modal'), undefined)
  editApp.unmount()

  const previews = await previewRows()
  assert.deepEqual([previews[0].rawValue, previews[0].hasValue], [26, true])
  assert.ok(previews.every(item => typeof item.rawValue === 'number' && item.hasValue))
  const previewStart = seen.length
  const previewApp = renderer.createApp(Panel, { rows: previews, deviceId: 'preview-device', pageSize: 1, isEdit: true })
  previewApp.component('a-pagination', { render: () => null })
  previewApp.component('a-button', Button)
  previewApp.mount({ children: [] })
  assert.equal(seen[previewStart].value, 26)
  assert.equal(seen[previewStart].metadata.valueType.unit, '℃')
  previewApp.unmount()
})
