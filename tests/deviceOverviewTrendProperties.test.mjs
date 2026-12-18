import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'

const require = createRequire(import.meta.url), vue = require('vue')
const root = path.resolve(import.meta.dirname, '..')
const file = path.join(root, 'components/DeviceOverview/DeviceOverviewProperties.vue')
let bundled
async function component() {
  if (bundled) return bundled
  const result = await build({ stdin: { contents: `export { default } from ${JSON.stringify(file)}`, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'], plugins: [{ name: 'fixture', setup(plugin) {
    plugin.onResolve({ filter: /DeviceOverviewProperties\.vue$/ }, args => ({ path: args.path, namespace: 'sfc' }))
    plugin.onLoad({ filter: /.*/, namespace: 'sfc' }, ({ path: filename }) => {
      const source = readFileSync(filename, 'utf8')
        .replace("import { computed, defineAsyncComponent, ref, useSlots, watch, type PropType } from 'vue'", "import { computed, h, ref, useSlots, watch, type PropType } from 'vue'")
        .replace(/const PropertyDetail = defineAsyncComponent\([\s\S]*?\nconst props =/, "const PropertyDetail = { setup: () => () => h('div', { class: 'history-modal' }) }\nconst props =")
      return { contents: compileScript(parse(source, { filename }).descriptor, { id: 'overview-properties', inlineTemplate: true }).content, loader: 'ts', resolveDir: path.dirname(filename) }
    })
    plugin.onResolve({ filter: /^vue-i18n$/ }, () => ({ path: 'i18n', namespace: 'fixture' }))
    plugin.onResolve({ filter: /^ant-design-vue$/ }, () => ({ path: 'ant-design', namespace: 'fixture' }))
    plugin.onResolve({ filter: /CloudEmpty\/index\.vue$/ }, () => ({ path: 'empty', namespace: 'fixture' }))
    plugin.onResolve({ filter: /ObjectMemberValue\.vue$/ }, () => ({ path: 'value', namespace: 'fixture' }))
    plugin.onResolve({ filter: /useObjectPresentationRegistry$/ }, () => ({ path: 'registry', namespace: 'fixture' }))
    plugin.onResolve({ filter: /object-capability\/presentations$/ }, () => ({ path: 'presentation', namespace: 'fixture' }))
    plugin.onResolve({ filter: /hooks\/useValueUnit$/ }, () => ({ path: 'units', namespace: 'fixture' }))
    plugin.onResolve({ filter: /DeviceOverviewTrend\.vue$/ }, () => ({ path: 'trend', namespace: 'fixture' }))
    plugin.onResolve({ filter: /DeviceOverviewTools\.vue$/ }, () => ({ path: 'tools', namespace: 'fixture' }))
    plugin.onResolve({ filter: /DeviceOverviewAggregation\.vue$/ }, () => ({ path: 'aggregation', namespace: 'fixture' }))
    plugin.onResolve({ filter: /DeviceOverviewTimestamp\.vue$/ }, () => ({ path: 'timestamp', namespace: 'fixture' }))
    plugin.onResolve({ filter: /IotDevicePropertyDetailModal\.vue$/ }, () => ({ path: 'detail', namespace: 'fixture' }))
    plugin.onResolve({ filter: /useDeviceOverviewTrend$/ }, () => ({ path: 'numeric', namespace: 'fixture' }))
    plugin.onResolve({ filter: /useDeviceOverviewCapabilities$/ }, () => ({ path: 'capabilities', namespace: 'fixture' }))
    plugin.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path: name }) => ({ loader: 'js', contents: ({
      i18n: "export const useI18n=()=>({t:key=>key})",
      'ant-design': "import {ref} from 'vue';export const theme={useToken:()=>({token:ref({colorPrimary:'#1',colorSuccess:'#2',colorWarning:'#3',colorInfo:'#4',colorError:'#5',colorTextSecondary:'#6'})})}",
      empty: "import {h} from 'vue';export default {setup(_,ctx){return()=>h('div',ctx.slots.default?.())}}",
      value: "import {h} from 'vue';export default {props:['value'],setup(p){return()=>h('span',{class:'value'},String(p.value))}}",
      registry: 'export const useObjectPresentationRegistry=()=>({value:{}})', presentation: 'export const objectPresentation=()=>undefined',
      units: "export const useValueUnits=()=>({load:()=>Promise.resolve(),format:value=>value,matches:(left,right)=>left===right})",
      trend: "import {h} from 'vue';export default {props:['charts','queryRange','range'],setup(p){return()=>h('div',{class:'trend','data-series':p.charts?.flatMap(chart=>chart.series.map(series=>series.property.id)).join(','),'data-has-samples':p.charts?.some(chart=>chart.series.some(series=>series.points.some(point=>Number.isFinite(point.value)))),'data-range':p.range,'data-window':`${p.queryRange?.from}:${p.queryRange?.to}`})}}",
      tools: "import {h} from 'vue';export default {props:['range'],setup(p,ctx){return()=>h('div',{class:'range-tools','data-range':p.range},ctx.slots.default?.())}}",
      aggregation: 'export default {render:()=>null}', timestamp: 'export default {render:()=>null}',
      capabilities: 'export const useDeviceOverviewCapabilities=(_id,_scope,_preview,rows)=>rows',
      detail: "import {h} from 'vue';export default {setup:()=>()=>h('div',{class:'history-modal'})}",
      numeric: "import {ref,watch} from 'vue';export const useDeviceOverviewTrend=(_d,rows)=>{const points=ref({}),queryRange=ref({from:1,to:2});watch(()=>rows.value.map(p=>p.identifier).join(','),ids=>{if(ids)globalThis.__overviewTrendRequests=(globalThis.__overviewTrendRequests||0)+1;points.value=Object.fromEntries(rows.value.map(p=>[p.identifier,[{time:1,value:p.rawValue}]]))},{immediate:true});return {points,queryRange,loading:ref(false),error:ref(false),pendingProperties:ref([]),failedProperties:ref([]),retry(){}}}",
    })[name] }))
  }}] })
  const module = { exports: {} }; Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports); bundled = module.exports.default; return bundled
}
const renderer = vue.createRenderer({ createElement: tag => ({ tag, children: [], props: {} }), createText: text => ({ text }), createComment: text => ({ text }), setText: (n,t) => { n.text=t }, setElementText: (n,t) => { n.text=t }, patchProp: (n,k,_o,v) => { n.props[k]=v }, parentNode: n => n?.parent, nextSibling: n => n?.parent?.children[n.parent.children.indexOf(n) + 1] ?? null, remove(n) { const i=n?.parent?.children.indexOf(n); if(i >= 0) n.parent.children.splice(i, 1); n.parent = undefined }, insert(n,p,a) { if (n.parent) { const previous = n.parent.children.indexOf(n); if (previous >= 0) n.parent.children.splice(previous, 1) } n.parent=p; const i=a?p.children.indexOf(a):-1; i<0?p.children.push(n):p.children.splice(i,0,n) } })
const findAll = (node, predicate, result = []) => { if (predicate(node)) result.push(node); (node.children || []).forEach(child => findAll(child, predicate, result)); return result }
const row = (id, groupId, groupName, rawValue, type = 'double', unit = 'celsius') => ({ id, identifier:id, name:id, rawValue, hasValue:true, value:String(rawValue), valueType:{type, unit}, dataType:type, unit, accessMode:'none', writable:false, updatedAt:'--', groupId, groupName, description:'', tone:'normal' })
const Button = { setup: (_, { attrs, slots }) => () => vue.h('button', attrs, [slots.icon?.(), slots.default?.()]) }
const Pagination = { emits: ['update:current'], setup(_, { emit, attrs }) { return () => vue.h('button', { ...attrs, 'data-pagination': true, onClick: () => emit('update:current', 2) }) } }
const Placeholder = { render: () => null }

const mount = (Panel, props, slots) => {
  const rootNode = { children: [] }, app = renderer.createApp({ render: () => vue.h(Panel, props, slots) })
  app.component('a-button', Button); app.component('a-spin', Placeholder); app.component('a-alert', Placeholder); app.component('a-pagination', Pagination); app.component('AIcon', Placeholder); app.mount(rootNode)
  return { app, rootNode }
}

test('overview groups append without replacing prior groups and retain source state, slots, and history', async (t) => {
  const Panel = await component(), props = vue.reactive({ deviceId:'device-a', scope:'detail', preview:false, rows:[row('one','first','First',1), row('two','first','First',2), row('three','second','Second',3), row('four','second','Second',4), row('five','third','Third',5), row('six','third','Third',6), row('seven','fourth','Fourth',7), row('eight','fourth','Fourth',8), row('state','text','Text',false,'boolean')] })
  globalThis.__overviewTrendRequests = 0
  const slots = { actions: () => vue.h('div', { class: 'action-slot' }), panels: () => vue.h('div', { class: 'panels-slot' }) }
  const { app, rootNode } = mount(Panel, props, slots); t.after(() => app.unmount()); await vue.nextTick()
  const trends = () => findAll(rootNode, node => String(node.props?.class).split(' ').includes('trend'))
  assert.deepEqual(trends().map(node => node.props['data-series']), ['one,two','three,four','five,six'])
  assert.ok(trends().every(node => node.props['data-range'] === '24h' && node.props['data-window'] === '1:2'))
  assert.equal(findAll(rootNode, node => node.props?.class === 'action-slot').length, 1, 'controls are rendered once in the first group header')
  assert.ok(findAll(rootNode, node => node.props?.class === 'range-tools').every(node => node.props['data-range'] === '24h'))
  assert.equal(globalThis.__overviewTrendRequests, 1)
  assert.equal(findAll(rootNode, node => node.props?.['aria-pressed']).length, 0)
  props.rows = props.rows.map(item => item.id === 'two' ? { ...item, rawValue:22, value:'22' } : item); await vue.nextTick()
  assert.deepEqual(trends().map(node => node.props['data-series']), ['one,two','three,four','five,six'])
  assert.equal(globalThis.__overviewTrendRequests, 1)
  assert.ok(findAll(rootNode, node => node.props?.class === 'value').some(node => node.text === '22'))
  findAll(rootNode, node => node.tag === 'button' && node.props?.['aria-label']?.includes('historyAria'))[0].props.onClick(); await vue.nextTick(); assert.equal(findAll(rootNode, node => node.props?.class === 'history-modal').length, 1)
  props.rows = props.rows.map(item => ({ ...item })); await vue.nextTick(); assert.equal(findAll(rootNode, node => node.props?.class === 'history-modal').length, 1)
  props.scope='ontology'; await vue.nextTick(); assert.equal(findAll(rootNode, node => node.props?.class === 'history-modal').length, 0)
  findAll(rootNode, node => node.props?.class === 'device-overview-properties__more')[0].props.onClick(); await vue.nextTick(); assert.deepEqual(trends().map(node => node.props['data-series']), ['one,two','three,four','five,six','seven,eight'])
  assert.equal(globalThis.__overviewTrendRequests, 2)
  findAll(rootNode, node => node.tag === 'button' && node.props?.['aria-label'] === 'Fourth')[0].props.onClick(); await vue.nextTick()
  assert.deepEqual(trends().map(node => node.props['data-series']), ['one,two','three,four','five,six'])
  findAll(rootNode, node => node.tag === 'button' && node.props?.['aria-label'] === 'Fourth')[0].props.onClick(); await vue.nextTick()
  assert.deepEqual(trends().map(node => node.props['data-series']), ['one,two','three,four','five,six','seven,eight'])
  const requests = globalThis.__overviewTrendRequests
  const loading = mount(Panel, { deviceId:'device-b', scope:'detail', preview:false, rows:props.rows, sourceLoading:true }, slots); t.after(() => loading.app.unmount()); await vue.nextTick()
  const unavailable = mount(Panel, { deviceId:'device-c', scope:'detail', preview:false, rows:props.rows, sourceError:true }, slots); t.after(() => unavailable.app.unmount()); await vue.nextTick()
  assert.equal(globalThis.__overviewTrendRequests, requests)
  for (const root of [loading.rootNode, unavailable.rootNode]) {
    assert.equal(findAll(root, node => node.props?.class === 'action-slot').length, 1)
    assert.equal(findAll(root, node => node.props?.class === 'panels-slot').length, 1)
  }
  const preview = mount(Panel, { ...props, preview:true }, slots); t.after(() => preview.app.unmount()); await vue.nextTick()
  assert.equal(findAll(preview.rootNode,node=>node.tag==='button'&&node.props?.['aria-label']?.includes('historyAria')).length,0)
  const empty = mount(Panel, { deviceId:'device-d', scope:'detail', preview:false, rows:[] }, slots); t.after(() => empty.app.unmount()); await vue.nextTick()
  for (const slot of ['action-slot', 'panels-slot']) assert.equal(findAll(empty.rootNode, node => node.props?.class === slot).length, 1)
  assert.equal(findAll(empty.rootNode, node => node.props?.class === 'range-tools')[0].props['data-range'], '24h')
  const nonNumeric = mount(Panel, { deviceId:'device-e', scope:'detail', preview:false, rows:[row('state','status','Status',false,'boolean')] }, slots); t.after(() => nonNumeric.app.unmount()); await vue.nextTick()
  assert.equal(findAll(nonNumeric.rootNode, node => node.props?.class === 'range-tools')[0].props['data-range'], '24h')
})

test('main trend prefers declared observations over a starred numeric status and stays stable without history', async (t) => {
  const Panel = await component()
  const props = vue.reactive({ deviceId: 'device-semantic', scope: 'detail', preview: false, rows: [
    { ...row('status', 'status', 'Status', 1), focused: true, expands: { semanticRole: 'status' } },
    { ...row('observation', 'observation', 'Observation', 2), expands: { semanticTypes: ['observation'] } },
    row('plain', 'plain', 'Plain', 3),
  ] })
  const { app, rootNode } = mount(Panel, props, {}); t.after(() => app.unmount()); await vue.nextTick()
  const trends = () => findAll(rootNode, node => String(node.props?.class).split(' ').includes('trend'))
  assert.deepEqual(trends().map(node => node.props['data-series']), ['observation', 'plain'])
  assert.ok(findAll(rootNode, node => node.props?.class === 'value').some(node => node.text === '1'), 'the starred status remains reachable as a current value')
  props.rows = props.rows.map(item => item.id === 'observation' ? { ...item, rawValue: 0, value: '0' } : item)
  await vue.nextTick()
  assert.deepEqual(trends().map(node => node.props['data-series']), ['observation', 'plain'], 'new values cannot replace the selected main group')
  props.scope = 'empty-history'; await vue.nextTick()
  assert.deepEqual(trends().map(node => node.props['data-series']), ['observation', 'plain'], 'history availability cannot replace the selected main group')
})

const hasClass = (node, name) => String(node.props?.class).split(' ').includes(`device-overview-properties__${name}`)
const overviewPanels = rootNode => findAll(rootNode, node => hasClass(node, 'panels'))[0]
const communicationSlot = { panels: () => vue.h('div', { class: 'panels-slot' }) }

test('property groups and their expansion control stay in one column next to communication, even without history', async (t) => {
  const Panel = await component()
  const rows = Array.from({ length: 7 }, (_, index) => row(`property-${index}`, `group-${index}`, `Group ${index}`, undefined))
  const { app, rootNode } = mount(Panel, { deviceId: 'device-layout', preview: false, rows }, communicationSlot)
  t.after(() => app.unmount()); await vue.nextTick()
  const panels = overviewPanels(rootNode)
  const columns = panels.children.filter(node => node.tag)
  assert.ok(hasClass(panels, 'panels--split'))
  assert.deepEqual(columns.map(node => [node.tag, node.props.class]), [
    ['div', 'device-overview-properties__primary'], ['aside', 'device-overview-properties__aside'],
  ])
  const groups = columns[0].children.find(node => hasClass(node, 'groups'))
  const groupOrder = () => groups.children.filter(node => node.tag).map(node => node.props['aria-label'] || 'more')
  assert.deepEqual(groupOrder(), ['Group 0', 'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'more'])
  assert.deepEqual(findAll(groups, node => node.props?.class === 'trend').map(node => node.props['data-has-samples']), Array(6).fill(false))
  findAll(groups, node => node.tag === 'button' && node.props?.['aria-label'] === 'Group 0')[0].props.onClick(); await vue.nextTick()
  assert.equal(findAll(groups, node => node.props?.class === 'trend').length, 5)
  assert.ok(hasClass(panels, 'panels--split'), 'collapsing the primary group does not move communication')
  findAll(groups, node => hasClass(node, 'more'))[0].props.onClick(); await vue.nextTick()
  assert.deepEqual(groupOrder(), ['Group 0', 'Group 1', 'Group 2', 'Group 3', 'Group 4', 'Group 5', 'Group 6'])
  assert.deepEqual(panels.children.filter(node => node.tag), columns)
})

test('overview only splits when both property groups and communication are present', async (t) => {
  const Panel = await component()
  const props = vue.reactive({ deviceId: 'device-visible-columns', rows: [row('power', 'readings', 'Readings', 5)], sourceLoading: false, sourceError: false })
  const overview = mount(Panel, props, communicationSlot); t.after(() => overview.app.unmount())
  const propertiesOnly = mount(Panel, { ...props }, {}); t.after(() => propertiesOnly.app.unmount())
  await vue.nextTick()
  const panels = overviewPanels(overview.rootNode)
  assert.equal(findAll(panels, node => node.props?.class === 'trend')[0].props['data-has-samples'], true)
  assert.ok(hasClass(panels, 'panels--split'))
  assert.ok(!hasClass(overviewPanels(propertiesOnly.rootNode), 'panels--split'))
  props.sourceLoading = true; await vue.nextTick()
  assert.ok(!hasClass(panels, 'panels--split'))
  props.sourceLoading = false; props.sourceError = true; await vue.nextTick()
  assert.ok(!hasClass(panels, 'panels--split'))
  props.sourceError = false; await vue.nextTick()
  assert.ok(hasClass(panels, 'panels--split'))
  props.rows = []; await vue.nextTick()
  assert.ok(!hasClass(panels, 'panels--split'))
  assert.deepEqual(panels.children.filter(node => node.tag).map(node => node.tag), ['aside'])
})


test('metrics stay after the property groups and outside communication regardless of property data', async t => {
  const Panel = await component()
  const props = vue.reactive({ deviceId: 'device-metrics-placement', rows: [row('first', 'g', 'Group', undefined)], sourceLoading: false, sourceError: false })
  const { app, rootNode } = mount(Panel, props, { ...communicationSlot, 'after-properties': () => vue.h('div', { class: 'metrics-fixture' }) })
  t.after(() => app.unmount())
  await vue.nextTick()
  const findMetric = () => findAll(rootNode, node => node.props?.class === 'metrics-fixture')[0]
  const metric = findMetric()
  const [primary, communication] = overviewPanels(rootNode).children.filter(node => node.tag)
  const groupList = primary.children.find(node => hasClass(node, 'groups'))
  assert.ok(primary.children.indexOf(metric) > primary.children.indexOf(groupList))
  assert.equal(findAll(communication, node => node === metric).length, 0)
  props.rows = [row('first', 'g', 'Group', 1), row('second', 'b', 'Other', 2), row('third', 'b', 'Other', 3)]; await vue.nextTick()
  assert.equal(findMetric(), metric)
  props.rows = []; props.sourceLoading = true; await vue.nextTick()
  assert.equal(findMetric(), metric)
  props.sourceLoading = false; await vue.nextTick()
  assert.equal(findMetric(), metric, 'the metrics do not depend on a populated property group')
  assert.equal(findAll(primary, node => hasClass(node, 'groups')).length, 0)
})
