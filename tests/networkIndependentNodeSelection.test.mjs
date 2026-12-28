import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import { transformSync } from 'esbuild'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const require = createRequire(import.meta.url)
const moduleRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const { otherConfiguredNodeIds, nodeFilterOptions } = runtimeModules().load('views/link/Type/Detail/nodeSelection.ts')
const id = value => ({ column: 'id', value })
const label = value => ({ column: 'zone', value })
const options = ['node-a', 'node-b'].map(value => ({ value }))

test('standalone ID options exclude other configurations and become available when released', () => {
  const configurations = [{ tagsFilter: [id('node-a')] }, { tagsFilter: [] }]
  const available = (index = 1) => nodeFilterOptions(options, 'id', [id(undefined), {}], otherConfiguredNodeIds(configurations, index))
  assert.deepEqual(available(), [options[1]])
  assert.deepEqual(otherConfiguredNodeIds(configurations, 0), [])
  configurations.splice(0, 1)
  assert.deepEqual(available(0), options)
})

test('opening a previously saved duplicate retains the current group selection', () => {
  assert.deepEqual(nodeFilterOptions(options, 'id', [id('node-a')], ['node-a', 'node-b'], 'node-a'), [options[0]])
})

test('label combinations are neither treated as occupied IDs nor filtered', () => {
  const combination = [label('east'), id('node-a')]
  const configurations = [
    { tagsFilter: combination },
    { tagsFilter: [label('east')] },
    { tagsFilter: [{ ...id('node-a'), termType: 'not' }] },
    { tagsFilter: [{ terms: [id('node-a')] }] },
    { tagsFilter: [{ ...id('node-b'), termType: 'eq' }] },
  ]
  assert.deepEqual(otherConfiguredNodeIds(configurations, -1), ['node-b'])
  assert.equal(nodeFilterOptions(options, 'zone', [label('east')], ['node-a']), options)
  assert.equal(nodeFilterOptions(options, 'id', combination, ['node-a']), options)
})

test('null filters and configurations are treated as empty values without crashing', () => {
  assert.equal(otherConfiguredNodeIds(null, 0).length, 0)
  assert.equal(otherConfiguredNodeIds([{ tagsFilter: null }, null, { tagsFilter: [{ column: 'id', value: 'node-a' }] }], 1)[0], 'node-a')
  assert.deepEqual(nodeFilterOptions(null, 'id', null, null), [])
  assert.deepEqual(nodeFilterOptions(options, 'id', null, ['node-a']), options)
})

test('only a single direct equality ID is considered an occupied node', () => {
  const configurations = [
    { tagsFilter: [{ column: 'id', value: 'node-a', termType: 'not' }] },
    { tagsFilter: [{ terms: [{ column: 'id', value: 'node-a' }] }] },
    { tagsFilter: [{ column: 'id', value: 'node-b', termType: 'eq' }] },
  ]
  assert.deepEqual(otherConfiguredNodeIds(configurations, -1), ['node-b'])
  assert.deepEqual(nodeFilterOptions(options, 'id', [{ column: 'id', value: 'node-a' }], ['node-b']), [options[0]])
})
test('the independent configuration form passes sibling IDs to the node picker', () => {
  const detail = new URL('../views/link/Type/Detail/', import.meta.url)
  const { descriptor, errors } = parse(readFileSync(new URL('NodeSelect.vue', detail), 'utf8'))
  assert.deepEqual(errors, [])
  const picker = compileScript(descriptor, { id: 'network-node-filter', inlineTemplate: true }).content
  assert.match(picker, /nodeFilterOptions\(/)
  assert.match(readFileSync(new URL('index.vue', detail), 'utf8'), /:occupied-node-ids="otherConfiguredNodeIds\(dynamicValidateForm\.cluster, index\)"/)
})

function loadMountedNodeSelect() {
  const filename = resolve(moduleRoot, 'views/link/Type/Detail/NodeSelect.vue')
  const { descriptor } = parse(readFileSync(filename, 'utf8'))
  const script = compileScript(descriptor, { id: 'mounted-node-select', inlineTemplate: true }).content
  const code = transformSync(script, { loader: 'ts', format: 'cjs' }).code
  const module = { exports: {} }
  const randomString = () => Math.random().toString(36).slice(2, 10)
  const vue = require('vue')
  new Function('require', 'module', 'exports', 'ref', 'reactive', 'watch', 'filterOption', code)(id => {
    if (id === 'vue') return require('vue')
    if (id === '@jetlinks-web/utils') return { randomString, onlyMessage: () => {} }
    if (id === 'lodash-es') return { omit: (value, key) => Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)) }
    if (id === 'vue-i18n') return { useI18n: () => ({ t: key => key }) }
    if (id === './nodeSelection') return runtimeModules().load('views/link/Type/Detail/nodeSelection.ts')
    throw new Error(`Unexpected NodeSelect import: ${id}`)
  }, module, module.exports, vue.ref, vue.reactive, vue.watch, () => true)
  return module.exports.default
}

function createTestRenderer() {
  const renderer = createRenderer({
    createElement: type => ({ type, props: {}, children: [], parent: null }),
    createText: text => ({ type: '#text', text, children: [], parent: null }),
    createComment: text => ({ type: '#comment', text, children: [], parent: null }),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.children = [{ type: '#text', text, children: [], parent: node }] },
    patchProp: (node, key, _previous, value) => { node.props[key] = value },
    insert: (node, parent, anchor = null) => {
      if (node.parent) {
        const oldIndex = node.parent.children.indexOf(node)
        if (oldIndex >= 0) node.parent.children.splice(oldIndex, 1)
      }
      node.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(node)
      else parent.children.splice(index, 0, node)
    },
    remove: node => {
      if (!node.parent) return
      const index = node.parent.children.indexOf(node)
      if (index >= 0) node.parent.children.splice(index, 1)
      node.parent = null
    },
    parentNode: node => node.parent,
    nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  })
  return renderer
}

function findNodes(node, predicate, matches = []) {
  if (predicate(node)) matches.push(node)
  node.children?.forEach(child => findNodes(child, predicate, matches))
  return matches
}

async function mountNodeSelect(value) {
  const NodeSelect = loadMountedNodeSelect()
  const valueRef = ref(value)
  const App = defineComponent({
    setup: () => () => h(NodeSelect, {
      value: valueRef.value,
      tagList: [{ label: 'ID', value: 'id' }, { label: 'Zone', value: 'zone' }],
      tagValueObj: { id: options, zone: [{ value: 'east' }] },
      occupiedNodeIds: ['node-a'],
    }),
  })
  const app = createTestRenderer().createApp(App)
  app.config.globalProperties.filterOption = () => true
  const stub = name => defineComponent({
    inheritAttrs: false,
    setup: (props, { attrs, slots }) => () => h(name, { ...props, ...attrs }, slots.default?.()),
  })
  for (const name of ['j-ellipsis', 'a-form-item', 'a-select', 'a-auto-complete', 'a-button', 'AIcon']) {
    app.component(name, stub(name))
  }
  app.component('a-form', defineComponent({
    inheritAttrs: false,
    setup: (_props, { attrs, slots, expose }) => {
      expose({ validate: () => Promise.resolve() })
      return () => h('a-form', { ...attrs }, slots.default?.())
    },
  }))
  app.component('a-modal', defineComponent({
    inheritAttrs: false,
    setup: (_props, { attrs, slots }) => () => h('a-modal', { ...attrs }, attrs.visible ? slots.default?.() : []),
  }))
  const root = { type: 'root', props: {}, children: [], parent: null }
  app.mount(root)
  await nextTick()
  return { app, root, valueRef }
}

test('mounted node selector safely cancels null and shortened drafts without stale filtering rows', async t => {
  const mounted = await mountNodeSelect(null)
  t.after(() => mounted.app.unmount())

  const clickOpener = () => findNodes(mounted.root, node => node.type === 'div' && node.props.class === 'node-select')[0].props.onClick()
  const cancel = () => findNodes(mounted.root, node => node.type === 'a-modal')[0].props.onCancel()

  assert.doesNotThrow(clickOpener)
  await nextTick()
  assert.doesNotThrow(cancel)
  await nextTick()

  mounted.valueRef.value = [{ column: 'zone', value: 'east', type: 'and' }, { column: 'id', value: 'node-b', type: 'and' }]
  await nextTick()
  mounted.valueRef.value = [{ column: 'id', value: 'node-b', type: 'and' }]
  await nextTick()
  clickOpener()
  await nextTick()
  const idSelect = findNodes(mounted.root, node => node.type === 'a-auto-complete')[0]
  assert.deepEqual(idSelect.props.options, [options[1]])
  cancel()
  await nextTick()

  mounted.valueRef.value = [{ column: 'zone', value: 'east', type: 'and' }, { column: 'id', value: 'node-b', type: 'and' }]
  await nextTick()
  clickOpener()
  await nextTick()
  const deleteButtons = findNodes(mounted.root, node => node.type === 'a-button' && 'danger' in node.props)
  assert.equal(deleteButtons.length, 2)
  deleteButtons[1].props.onClick()
  await nextTick()
  assert.doesNotThrow(cancel)
})
