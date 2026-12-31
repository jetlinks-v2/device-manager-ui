import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as vue from 'vue'
import ts from 'typescript'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createReusableTemplate } from '@vueuse/core'

const flush = async () => { for (let i = 0; i < 4; i++) await vue.nextTick() }

function loadModule(file, imports) {
  const url = new URL('../views/device/' + file, import.meta.url)
  let source = readFileSync(url, 'utf8')
  if (file.endsWith('.vue')) {
    const { descriptor } = parse(source, { filename: url.pathname })
    source = compileScript(descriptor, { id: file, inlineTemplate: true }).content
  }
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  new Function('require', 'exports', code)(id => id === 'vue' ? vue : imports[id] ?? {}, exports)
  return exports
}

function loadViewport(useElementSize) {
  return loadModule('list/unified/useDeviceListViewport.ts', { '@vueuse/core': { useElementSize } })
}

test('a cached anchor waits for mounted virtual owner and measured height without emitting a zero anchor', async t => {
  const width = vue.ref(520), height = vue.ref(0), readings = [], model = vue.ref({
    rows: Array.from({ length: 8 }, (_, i) => ({ id: String(i) })), revision: 0, readingIndex: 3, readingOffset: 0.8125,
    activeType: 'all', loading: false, loadingMore: false, hasMore: false, error: '', appendError: '',
  })
  const { useDeviceListViewport } = loadViewport(() => ({ width, height }))
  const scope = vue.effectScope()
  const viewport = scope.run(() => useDeviceListViewport(model, { visible() {}, more() {}, reading: (...args) => readings.push(args) }))
  t.after(() => scope.stop())

  await flush()
  let cardTop = 0, tableTop = 0
  viewport.cards.value = { scrollTo: top => { cardTop = top }, getScrollTop: () => cardTop }
  viewport.cardRange({ start: 0, end: 4 }); await flush()
  assert.deepEqual(readings, [])
  height.value = 480; await flush()
  assert.equal(cardTop, 3.8125 * 240)
  viewport.cardRange({ start: 3, end: 8 })
  assert.deepEqual(readings.at(-1), [3, 0.8125])
  assert.equal(readings.some(([index]) => index === 0), false)
  width.value = 360; await flush()
  assert.equal(cardTop, 3.8125 * 292, 'narrow cards reserve a status row and preserve the device anchor')
  width.value = 520; await flush()
  assert.equal(cardTop, 3.8125 * 240)
  for (const [count, height] of [[0, 40], [1, 80], [2, 152], [4, 200]]) {
    model.value.rows[0].latestValues = Array(count).fill({})
    await flush()
    assert.equal(cardTop, 3.8125 * (240 + height), 'latest values leave room for the same action footer')
  }
  delete model.value.rows[0].latestValues
  await flush()
  viewport.table.value = { scrollTo: top => { tableTop = top } }
  width.value = 767; await flush()
  assert.equal(viewport.compact.value, true)
  assert.equal(viewport.headerHeight, 44)
  assert.equal(viewport.bodyHeight.value, 436)
  width.value = 768; await flush()
  assert.equal(viewport.compact.value, false)
  assert.equal(tableTop, 274.5)
  for (const [count, rowHeight] of [[1, 72], [2, 112], [3, 144], [0, 72]]) {
    model.value.rows[1].latestValues = Array(count).fill({})
    await flush()
    assert.equal(tableTop, 3.8125 * rowHeight, 'changing the longest summary keeps the reading anchor')
  }
  width.value = 420; await flush()
  assert.equal(cardTop, 3.8125 * (292 + 40), 'the empty readings placeholder retains its own space')
  delete model.value.rows[1].latestValues
  width.value = 421; await flush()
  assert.equal(cardTop, 3.8125 * 240)
  width.value = 1400; await flush()
  assert.equal(tableTop, 274.5)
  model.value = { ...model.value, activeType: 'gateway', monitorCell: {} }
  width.value = 360; await flush()
  assert.equal(cardTop, 3.8125 * 372, 'the same device and fractional reading position survive the taller gateway card')
  width.value = 520; await flush()
  assert.equal(cardTop, 3.8125 * 320, 'a wider card removes the extra status row without losing the reading position')
  width.value = 1400; await flush()
  assert.equal(tableTop, 335.5, 'returning to the gateway table keeps the same anchor')
})

const rows = () => Array.from({ length: 20 }, (_, id) => ({ id: String(id) }))
const scrollable = () => ({ scrollHeight: 1440, clientHeight: 540, scrollTop: 900 })

async function mountViewport(t) {
  const width = vue.ref(880), height = vue.ref(584)
  const { useDeviceListViewport } = loadViewport(() => ({ width, height }))
  const model = vue.ref({ rows: rows(), revision: 0, readingIndex: 0, readingOffset: 0, hasMore: true })
  const readings = [], visible = []
  const more = t.mock.fn()
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const view = scope.run(() => useDeviceListViewport(model, {
    more, visible: ids => visible.push(ids), reading: (...args) => readings.push(args),
  }))
  const body = scrollable()
  view.viewport.value = vue.markRaw({ ...scrollable(), querySelector: selector => selector === '.ant-table-body' ? body : null })
  view.table.value = { scrollTo() {} }
  await flush()
  readings.length = visible.length = 0
  assert.equal(more.mock.callCount(), 0)
  return { model, view, body, width, readings, visible, more, scroll: target => view.tableScroll({ target }) }
}

test('viewport and nested cell scrolls cannot move the table anchor or request more rows', async t => {
  const { view, body, readings, visible, more, scroll } = await mountViewport(t)
  body.scrollTop = 108
  scroll(body)
  scroll(view.viewport.value)
  scroll({ ...scrollable(), parentElement: body })
  assert.equal(more.mock.callCount(), 0)
  assert.equal(visible.length, 1)
  assert.equal(visible[0][0], '1')
  view.captureReading()
  assert.deepEqual(readings, [[1, 0.5], [1, 0.5]])
})

test('empty rows ignore a pending scroll from the previously bound body', async t => {
  const { model, body, readings, visible, more, scroll } = await mountViewport(t)
  // Scroll can arrive before the post-render watcher detaches the old body.
  model.value.rows = []
  scroll(body)
  assert.deepEqual(readings, [])
  assert.deepEqual(visible, [])
  assert.equal(more.mock.callCount(), 0)
})

test('missing, zero-height and non-overflowing targets do not report scrolling', async t => {
  const { body, readings, visible, more, scroll } = await mountViewport(t)
  scroll(null)
  body.clientHeight = 0
  scroll(body)
  body.clientHeight = body.scrollHeight
  body.scrollTop = 0
  scroll(body)
  assert.deepEqual(readings, [])
  assert.deepEqual(visible, [])
  assert.equal(more.mock.callCount(), 0)
})

test('restoring a table and switching to cards suppress table scroll events', async t => {
  const { model, view, body, width, readings, visible, more, scroll } = await mountViewport(t)
  model.value.revision++
  scroll(body)
  assert.deepEqual(visible, [])
  assert.deepEqual(readings, [])
  view.cards.value = { scrollTo() {} }
  width.value = 500
  await flush()
  scroll(body)
  assert.deepEqual(visible, [])
  assert.deepEqual(readings, [])
  assert.equal(more.mock.callCount(), 0)
})

for (const state of [{ error: 'failed' }, { appendError: 'failed' }, { hasMore: false }]) {
  test('table scroll records the anchor but blocks pagination with ' + Object.keys(state)[0], async t => {
    const { model, body, readings, visible, more, scroll } = await mountViewport(t)
    Object.assign(model.value, state)
    scroll(body)
    assert.deepEqual(readings, [[12, 0.5]])
    assert.equal(visible[0][0], '12')
    assert.equal(more.mock.callCount(), 0)
  })
}

test('table scroll requests more strictly inside the two-row threshold and tracks fractional readings', async t => {
  const { body, readings, visible, more, scroll } = await mountViewport(t)
  body.scrollTop = 756
  scroll(body)
  assert.equal(more.mock.callCount(), 0)
  body.scrollTop = 900
  scroll(body)
  assert.equal(more.mock.callCount(), 1)
  assert.deepEqual(readings, [[10, 0.5], [12, 0.5]])
  assert.deepEqual(visible.at(-1), rows().slice(12).map(row => row.id))
})

function mountResults(t, file, props, list) {
  const targets = []
  function useElementSize(target) {
    targets.push(target)
    return { width: vue.computed(() => target.value?.clientWidth ?? 0), height: vue.ref(600) }
  }
  const wrapper = (_, { slots }) => slots.default?.()
  let tableProps, body, onScrollCapture
  // Each table mount owns a distinct body, present only with scroll enabled.
  const VirtualTable = {
    props: ['scroll', 'columns'], inheritAttrs: false,
    setup(props, { expose }) {
      tableProps = props
      expose({ scrollTo() {} })
      const element = vue.markRaw({ ...scrollable(), clientWidth: 864 })
      return () => {
        body = props.scroll ? element : null
        return vue.h('div')
      }
    },
  }
  // Pass the measured width through the column helpers to observe the layout input.
  const columns = (_, width) => [{ key: 'name', width }]
  const tableWidth = columns => columns[0].width + 100
  const component = loadModule(file, {
    '@vueuse/core': { useElementSize, createReusableTemplate, useNow: () => vue.ref(new Date()) },
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('en') }) },
    '@jetlinks-web-core/components': { SplitterPane: wrapper, VirtualTable },
    '@jetlinks-web-core/hooks/useRetainedScroll': { useRetainedScroll: () => ({ onScroll: () => true }) },
    'ant-design-vue': { Checkbox: 'input' },
    './useDeviceListViewport': loadViewport(useElementSize),
    './deviceListPresentation': { deviceListColumns: (model, t, width) => columns(t, width), deviceListTableWidth: tableWidth },
    '../hooks/useProductDirectory': { useProductDirectory: () => list },
    './productDirectoryPresentation': { productDirectoryColumns: columns, productDirectoryTableWidth: tableWidth },
  }).default
  const node = () => vue.markRaw({
    children: [], clientWidth: 880,
    querySelector: selector => selector === '.ant-table-body' ? body : null,
  })
  function remove(child) {
    if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1)
    child.parent = null
  }
  const renderer = vue.createRenderer({
    createElement: node, createText: node, createComment: node,
    setText() {}, setElementText() {}, remove,
    patchProp(node, key, previous, value) {
      if (key === 'onScrollCapture') onScrollCapture = value
    },
    insert(child, parent, anchor) {
      remove(child)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, child)
      child.parent = parent
    },
    parentNode: child => child.parent,
    nextSibling: child => child.parent?.children[child.parent.children.indexOf(child) + 1] ?? null,
  })
  const app = renderer.createApp(component, props)
  for (const name of [
    'a-config-provider', 'a-tooltip', 'a-button', 'a-checkbox', 'a-alert', 'a-avatar', 'a-tag',
    'a-typography-text', 'a-result', 'a-skeleton', 'j-ellipsis', 'CloudEmpty', 'RegistryComponent', 'AIcon',
  ]) app.component(name, wrapper)
  app.mount(node())
  t.after(() => app.unmount())
  return {
    get table() { return tableProps },
    get body() { return body },
    tableBody: targets[1],
    scroll: target => onScrollCapture({ target }),
  }
}

for (const [name, file, headerHeight] of [
  ['device', 'list/unified/UnifiedDeviceResults.vue', 44],
  ['product', 'Product/components/ProductDirectoryResults.vue', 48],
]) {
  test(name + ' table toggles scroll, releases its body and measures the replacement after refilling', async t => {
    const items = vue.ref([]), loadMore = t.mock.fn()
    const list = { items, loadMore, loading: vue.ref(false), error: vue.ref(''), more: vue.ref(true), total: vue.ref() }
    const props = name === 'device'
      ? { model: vue.reactive({ rows: items, selectedIds: [], readingIndex: 0, readingOffset: 0, hasMore: true }), onLoadMore: loadMore }
      : { params: {}, revision: 0, getActions: () => [], canViewDevices: () => false }
    const view = mountResults(t, file, props, list)
    await flush()
    const assertEmpty = () => {
      assert.equal(view.table.scroll, undefined)
      assert.equal(view.tableBody.value, null)
      assert.equal(view.table.columns[0].width, 880)
    }
    const assertPopulated = () => {
      assert.ok(view.body)
      assert.equal(view.tableBody.value, view.body)
      assert.equal(view.table.columns[0].width, 864)
      assert.deepEqual(view.table.scroll, { x: 964, y: 600 - headerHeight })
    }
    assertEmpty()
    items.value = rows()
    await flush()
    assertPopulated()
    const first = view.body
    items.value = []
    await flush()
    assertEmpty()
    items.value = rows()
    await flush()
    assertPopulated()
    assert.notEqual(view.body, first)
    loadMore.mock.resetCalls()
    view.scroll(first)
    assert.equal(loadMore.mock.callCount(), 0)
    view.scroll(view.body)
    assert.equal(loadMore.mock.callCount(), 1)
  })
}
