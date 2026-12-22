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
let pageBuilder

async function component() {
  if (bundled) return bundled
  const result = await build({
    stdin: { contents: `export { default } from ${JSON.stringify(file)}`, resolveDir: root, loader: 'ts' },
    bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'],
    plugins: [{ name: 'snapshot-groups-fixture', setup(plugin) {
      plugin.onResolve({ filter: /PropertiesPanel\.vue$/ }, args => ({ path: args.path, namespace: 'sfc' }))
      plugin.onLoad({ filter: /.*/, namespace: 'sfc' }, ({ path: filename }) => {
        const source = readFileSync(filename, 'utf8')
          .replace("import { computed, defineAsyncComponent, ref, watch, type PropType } from 'vue'", "import { computed, h, ref, watch, type PropType } from 'vue'")
          .replace(/const PropertyDetail = defineAsyncComponent\([\s\S]*?\nconst props =/, "const PropertyDetail = { setup: () => () => h('div', { class: 'history-modal' }) }\nconst props =")
        return { contents: compileScript(parse(source, { filename }).descriptor, { id: 'snapshot-groups', inlineTemplate: true }).content, loader: 'ts', resolveDir: path.dirname(filename) }
      })
      plugin.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
      plugin.onResolve({ filter: /CloudEmpty\/index\.vue$/ }, () => ({ path: 'empty', namespace: 'fixture' }))
      plugin.onResolve({ filter: /ObjectMemberValue\.vue$/ }, () => ({ path: 'value', namespace: 'fixture' }))
      plugin.onResolve({ filter: /useObjectPresentationRegistry$/ }, () => ({ path: 'registry', namespace: 'fixture' }))
      plugin.onResolve({ filter: /object-capability\/presentations$/ }, () => ({ path: 'presentations', namespace: 'fixture' }))
      plugin.onResolve({ filter: /IotDevicePropertyDetailModal\.vue$/ }, () => ({ path: 'detail', namespace: 'fixture' }))
      plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: name }) => ({ loader: 'js', contents: ({
        i18n: "export const useI18n=()=>({t:key=>({ 'IotDeviceDetail.overview.focusedProperty':'Focused property', 'IotDeviceDetail.overview.defaultPropertyGroup':'Other properties', 'IotDeviceDetail.properties.historyAria':'View property history' }[key]||key)})",
        empty: "import {h} from 'vue';export default {setup(_,ctx){return()=>h('div',ctx.slots.default?.())}}",
        value: "import {h} from 'vue';export default {props:['value'],setup(props){return()=>h('span',{class:'object-value'},String(props.value))}}",
        registry: 'export const useObjectPresentationRegistry=()=>({value:{}})',
        presentations: 'export const objectPresentation=()=>undefined',
        detail: "import {h} from 'vue';export default {setup:()=>()=>h('div',{class:'history-modal'})}",
      })[name] }))
    }}],
  })
  const module = { exports: {} }
  Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports)
  bundled = module.exports.default
  return bundled
}

async function snapshotPages() {
  if (pageBuilder) return pageBuilder
  const result = await build({ entryPoints: [path.join(root, 'visDashboard/DeviceDetail/hooks/propertySnapshotPages.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' })
  const module = { exports: {} }
  Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports)
  pageBuilder = module.exports.propertySnapshotPages
  return pageBuilder
}

const renderer = vue.createRenderer({
  createElement: tag => ({ tag, children: [], props: {} }), createText: text => ({ text }), createComment: text => ({ text }),
  setText: (node, text) => { node.text = text }, setElementText: (node, text) => { node.text = text }, patchProp: (node, key, _old, value) => { node.props[key] = value },
  parentNode: node => node.parent, nextSibling: () => null,
  remove(node) { const index = node.parent?.children.indexOf(node); if (index >= 0) node.parent.children.splice(index, 1) },
  insert(node, parent, anchor) { node.parent = parent; const index = anchor ? parent.children.indexOf(anchor) : -1; index < 0 ? parent.children.push(node) : parent.children.splice(index, 0, node) },
})
const findAll = (node, predicate, result = []) => { if (predicate(node)) result.push(node); (node.children || []).forEach(item => findAll(item, predicate, result)); return result }
const row = (id, groupId, groupName, rawValue, focused = false) => ({ id, identifier: id, name: id, rawValue, hasValue: true, value: String(rawValue), valueType: { type: typeof rawValue === 'boolean' ? 'boolean' : 'double' }, dataType: 'double', accessMode: 'none', writable: false, updatedAt: '--', groupId, groupName, description: '', tone: 'normal', focused })
const Button = { setup: (_, { attrs, slots }) => () => vue.h('button', attrs, slots.icon?.()) }
const Icon = { setup: () => () => vue.h('span') }

test('property snapshot pages keep oversized starred groups and every later group reachable', async () => {
  const pages = await snapshotPages()
  const rows = [
    row('star-1', 'priority', 'Priority', 1, true),
    row('star-2', 'priority', 'Priority', 2, true),
    row('star-3', 'priority', 'Priority', 3, true),
    row('network', 'network', 'Network', 4, true),
    row('signal', 'network', 'Network', 5),
    row('battery', 'power', 'Power', 6, true),
  ]
  const result = pages(rows, 2, 'Other properties')
  assert.deepEqual(result.map(page => page.map(group => group.id)), [['priority'], ['network'], ['power']])
  assert.deepEqual(result[0][0].rows.map(item => item.id), ['star-1', 'star-2', 'star-3'])
  assert.deepEqual(result.flatMap(page => page.flatMap(group => group.rows)).map(item => item.id), rows.map(item => item.id))
})

test('property snapshot keeps source group order, preserves stars and protects preview/history interactions', async () => {
  const Panel = await component()
  const deviceId = vue.ref('device-a')
  const rows = [
    row('enabled', 'status', 'Status', false, true),
    row('count', 'status', 'Status', 0),
    row('temperature', 'environment', 'Environment', 26, true),
    row('voltage', 'environment', 'Environment', 12),
    row('ungrouped', '', '', 1),
  ]
  const Host = { setup: () => () => vue.h(Panel, { rows, deviceId: deviceId.value, pageSize: 3, isEdit: false }) }
  const root = { children: [] }
  const app = renderer.createApp(Host)
  app.component('a-pagination', { render: () => null })
  app.component('a-button', Button)
  app.component('AIcon', Icon)
  app.mount(root)

  const headings = findAll(root, node => node.tag === 'h4').map(node => node.text ?? node.children?.[0]?.text)
  assert.deepEqual(headings, ['Status'], 'a group stays together instead of being split at the row capacity')
  const stars = findAll(root, node => node.props?.class === 'detail-property__star')
  assert.equal(stars.length, 1)
  assert.equal(stars[0].props['aria-label'], 'Focused property')
  assert.deepEqual(findAll(root, node => node.props?.class === 'object-value').map(node => node.text ?? node.children?.[0]?.text), ['false', '0'])

  const property = findAll(root, node => node.tag === 'article')[0]
  assert.equal(property.props.onClick, undefined, 'the reading row does not intercept structure-value interactions')
  assert.equal(property.props.onKeydown, undefined)
  const history = findAll(root, node => node.props?.class === 'detail-property__history')[0]
  assert.equal(history.props['aria-label'], 'enabled · View property history')
  history.props.onClick()
  await vue.nextTick()
  assert.equal(findAll(root, node => node.props?.class === 'history-modal').length, 1)

  deviceId.value = 'device-b'
  await vue.nextTick()
  assert.equal(findAll(root, node => node.props?.class === 'history-modal').length, 0, 'switching devices closes the old property history')
  app.unmount()

  const previewRoot = { children: [] }
  const preview = renderer.createApp(Panel, { rows: [row('preview', 'status', 'Status', 0, true)], deviceId: 'preview', pageSize: 1, isEdit: true })
  preview.component('a-pagination', { render: () => null })
  preview.component('a-button', Button)
  preview.component('AIcon', Icon)
  preview.mount(previewRoot)
  assert.equal(findAll(previewRoot, node => node.props?.class === 'detail-property__history').length, 0)
  preview.unmount()
})
