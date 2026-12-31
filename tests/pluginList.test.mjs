import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createCoreStreamLoader } from './coreStreamTestModule.mjs'

const require = createRequire(import.meta.url)
const vue = require('vue'), ts = require('typescript'), rx = require('rxjs')
const source = readFileSync(new URL('../views/link/plugin/usePluginList.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText

function setup() {
  const visibility = vue.ref('visible'), calls = []
  const width = vue.ref(960), height = vue.ref(400)
  const vueuse = { useDocumentVisibility: () => visibility, useElementSize: () => ({ width, height }) }
  const core = createCoreStreamLoader(name => {
    if (name === '@vueuse/core') return vueuse
    throw new Error(`Unexpected core dependency ${name}`)
  }, true)
  const module = { exports: {} }
  new Function('require', 'module', 'exports', compiled)(name => {
    if (name === 'vue') return vue
    if (name === 'rxjs') return rx
    if (name === '@vueuse/core') return vueuse
    if (name.endsWith('/useStreamList')) return core('hooks/useStreamList.ts')
    if (name.endsWith('/request-context')) return { getRequestHeaders: () => ({}) }
    if (name.endsWith('/pluginListQuery')) return { pluginListBatchSize: 32 }
    if (name === './runtimeState') return { pluginRuntimeError: reason => (reason instanceof Error ? reason.message : '') }
    if (name.endsWith('/plugin')) return { streamPlugins(query, cursor) {
      const call = { query, cursor, cancelled: false }
      calls.push(call)
      return new rx.Observable(observer => { call.observer = observer; return () => { call.cancelled = true } })
    } }
    throw new Error(`Unexpected dependency ${name}`)
  }, module, module.exports)
  const noop = () => {}
  const renderer = vue.createRenderer({ createComment: () => ({}), createText: () => ({}), createElement: () => ({}),
    insert: noop, remove: noop, setText: noop, setElementText: noop, patchProp: noop, parentNode: () => null, nextSibling: () => null })
  let list
  const app = renderer.createApp({ setup() { list = module.exports.usePluginList(); return () => null } })
  app.mount({})
  return { list, calls, visibility, width, close: () => app.unmount() }
}

test('a failed append retains records and retries the same cursor without duplicates', async () => {
  const { list, calls, close } = setup()
  try {
    list.refresh()
    for (let index = 0; index < 32; index++) calls[0].observer.next({ id: String(index), createTime: 1000 - index })
    calls[0].observer.complete()
    await vue.nextTick()
    assert.equal(list.items.value.length, 32)
    list.loadMore()
    const cursor = { createTime: 969, id: '31' }
    assert.deepEqual(calls[1].cursor, cursor)
    calls[1].observer.next({ id: '32', createTime: 968 })
    calls[1].observer.error(new Error('Disconnected'))
    assert.equal(list.items.value.length, 33)
    assert.equal(list.error.value, true)
    list.loadMore()
    assert.deepEqual(calls[2].cursor, cursor)
    calls[2].observer.next({ id: '32', createTime: 968 })
    calls[2].observer.complete()
    assert.equal(list.items.value.length, 33)
    assert.equal(list.more.value, false)
    assert.equal(list.error.value, false)
  } finally { close() }
})

test('filter changes reject late data; hiding and unmounting cancel the active reader', async () => {
  const { list, calls, visibility, close } = setup()
  list.refresh()
  list.refresh({ terms: [{ column: 'name', value: 'new' }] })
  assert.equal(calls[0].cancelled, true)
  calls[0].observer.next({ id: 'old' })
  calls[0].observer.complete()
  assert.equal(list.items.value.length, 0)
  assert.equal(list.loading.value, true)
  calls[1].observer.next({ id: 'new', createTime: 1 })
  visibility.value = 'hidden'
  await vue.nextTick()
  assert.equal(calls[1].cancelled, true)
  assert.equal(list.loading.value, false)
  visibility.value = 'visible'
  await vue.nextTick()
  list.loadMore()
  const current = calls.at(-1)
  close()
  assert.equal(current.cancelled, true)
})

test('responsive card columns preserve loaded records without restarting the reader', async () => {
  const { list, calls, width, close } = setup()
  try {
    list.refresh()
    for (let index = 0; index < 32; index++) calls[0].observer.next({ id: String(index), createTime: 1000 - index })
    calls[0].observer.complete()
    const ids = list.items.value.map(item => item.id)
    assert.equal(list.columns.value, 3)
    width.value = 600
    await vue.nextTick()
    assert.equal(list.columns.value, 2)
    width.value = 280
    await vue.nextTick()
    assert.equal(list.columns.value, 1)
    assert.deepEqual(list.rows.value.flatMap(row => row.plugins.map(item => item.id)), ids)
    assert.equal(calls.length, 1)
  } finally { close() }
})

test('runtime demand follows the bounded virtual range and resets with the query', async () => {
  const { list, calls, width, close } = setup()
  try {
    list.refresh()
    for (let index = 0; index < 32; index++) calls[0].observer.next({ id: String(index), createTime: 1000 - index })
    calls[0].observer.complete()
    list.setRange({ start: 2, end: 5 })
    assert.deepEqual(list.visibleItems.value.map(item => item.id), Array.from({ length: 9 }, (_, index) => String(index + 6)))
    width.value = 600; await vue.nextTick()
    assert.deepEqual(list.visibleItems.value.map(item => item.id), ['4', '5', '6', '7', '8', '9'])
    list.setRange({ start: 15, end: 20 })
    assert.deepEqual(list.visibleItems.value.map(item => item.id), ['30', '31'])
    list.refresh({ terms: [{ column: 'name', value: 'new' }] })
    calls[1].observer.next({ id: 'new', createTime: 2000 })
    assert.deepEqual(list.visibleItems.value, [])
    list.setRange({ start: 0, end: 1 })
    assert.deepEqual(list.visibleItems.value.map(item => item.id), ['new'])
  } finally { close() }
})

test('root font-size scaling adjusts card rowHeight and column stride proportionally for 4K displays', async () => {
  const prevWindow = globalThis.window
  const prevDocument = globalThis.document
  globalThis.document = { documentElement: {} }
  globalThis.window = { getComputedStyle: () => ({ fontSize: '28px' }) }
  try {
    const { list, width, close } = setup()
    try {
      width.value = 1600
      await vue.nextTick()
      assert.equal(list.rowHeight.value, Math.round(192 * (28 / 16)))
      assert.equal(list.columns.value, Math.max(1, Math.floor((1600 + 28) / (296 * 1.75))))
    } finally { close() }
  } finally {
    globalThis.window = prevWindow
    globalThis.document = prevDocument
  }
})
