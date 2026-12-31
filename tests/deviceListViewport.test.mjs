import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as vue from 'vue'
import ts from 'typescript'

test('a cached anchor waits for mounted virtual owner and measured height without emitting a zero anchor', async t => {
  const source = readFileSync(new URL('../views/device/list/unified/useDeviceListViewport.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}, width = vue.ref(520), height = vue.ref(0), readings = [], model = vue.ref({
    rows: Array.from({ length: 8 }, (_, i) => ({ id: String(i) })), revision: 0, readingIndex: 3, readingOffset: 0.8125,
    activeType: 'all', loading: false, loadingMore: false, hasMore: false, error: '', appendError: '',
  })
  new Function('require', 'exports', code)(id => id === 'vue' ? vue : { useElementSize: () => ({ width, height }) }, exports)
  const scope = vue.effectScope()
  const viewport = scope.run(() => exports.useDeviceListViewport(model, { visible() {}, more() {}, reading: (...args) => readings.push(args) }))
  t.after(() => scope.stop())
  const flush = async () => { for (let i = 0; i < 4; i++) await vue.nextTick() }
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

test('empty device and product tables omit table scroll and rebind table body once rows arrive', async t => {
  const source = readFileSync(new URL('../views/device/list/unified/useDeviceListViewport.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}, viewportWidth = vue.ref(880), height = vue.ref(600), bodyWidth = vue.ref(0)
  const observedTargets = []
  const model = vue.ref({
    rows: [], revision: 0, readingIndex: 0, readingOffset: 0,
    activeType: 'all', loading: false, loadingMore: false, hasMore: false, error: '', appendError: '',
  })
  new Function('require', 'exports', code)(id => id === 'vue' ? vue : {
    useElementSize: target => {
      observedTargets.push(target)
      return observedTargets.length === 1 ? { width: viewportWidth, height } : { width: bodyWidth, height: vue.ref(0) }
    },
  }, exports)
  const scope = vue.effectScope()
  const viewport = scope.run(() => exports.useDeviceListViewport(model, { visible() {}, more() {}, reading() {} }))
  t.after(() => scope.stop())
  const flush = async () => { for (let i = 0; i < 4; i++) await vue.nextTick() }

  let bodyEl = null
  viewport.viewport.value = { querySelector: selector => (selector === '.ant-table-body' ? bodyEl : null) }
  viewport.table.value = { scrollTo() {} }
  await flush()
  assert.equal(observedTargets[1].value, null)
  assert.equal(viewport.availableWidth.value, 880)

  bodyEl = { tagName: 'DIV' }
  bodyWidth.value = 864
  model.value = { ...model.value, rows: [{ id: 'd1' }] }
  await flush()
  assert.equal(observedTargets[1].value, bodyEl, 'table body ref rebinds when VirtualTable switches from empty to scrollable')
  assert.equal(viewport.availableWidth.value, 864)

  const deviceResults = readFileSync(new URL('../views/device/list/unified/UnifiedDeviceResults.vue', import.meta.url), 'utf8')
  const productResults = readFileSync(new URL('../views/device/Product/components/ProductDirectoryResults.vue', import.meta.url), 'utf8')
  assert.match(deviceResults, /tableScrollConfig\s*=\s*computed\(\(\)\s*=>\s*\(props\.model\.rows\.length\s*\?\s*\{\s*x:\s*tableWidth\.value,\s*y:\s*bodyHeight\.value\s*\}\s*:\s*undefined\)\)/)
  assert.match(deviceResults, /:scroll="tableScrollConfig"/)
  assert.match(productResults, /tableScroll\s*=\s*computed\(\(\)\s*=>\s*\(list\.items\.value\.length\s*\?\s*\{\s*x:\s*tableWidth\.value,\s*y:\s*bodyHeight\.value\s*\}\s*:\s*undefined\)\)/)
  assert.match(productResults, /:scroll="tableScroll"/)
})
