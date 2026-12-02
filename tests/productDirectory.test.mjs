import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import { effectScope, ref, shallowRef, watch, nextTick } from 'vue'

const code = transformSync(
  readFileSync(new URL('../views/device/Product/hooks/useProductDirectory.ts', import.meta.url), 'utf8'),
  { loader: 'ts', format: 'cjs' }
).code
const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}
function deferred() {
  let resolve
  const promise = new Promise((done) => (resolve = done))
  return { promise, resolve }
}
function fixture(api) {
  const lifecycle = {}
  const scope = effectScope(),
    params = ref({ terms: [] }),
    module = { exports: {} }
  const vue = {
    ref,
    shallowRef,
    watch,
    onActivated: (fn) => (lifecycle.activate = fn),
    onDeactivated: (fn) => (lifecycle.deactivate = fn),
    onScopeDispose: (fn) => (lifecycle.dispose = fn),
  }
  new Function('require', 'module', 'exports', code)(
    (name) => (name === 'vue' ? vue : api),
    module,
    module.exports
  )
  const list = scope.run(() => module.exports.useProductDirectory(() => params.value))
  return {
    list,
    params,
    lifecycle,
    stop() {
      lifecycle.dispose()
      scope.stop()
    },
  }
}
const page = (data, total = data.length) => ({ status: 200, result: { data, total } })
const records = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, deviceCount: 100 + i }))

test('renders counts before one bounded base-field query completes', async () => {
  const base = deferred(),
    calls = []
  const f = fixture({
    queryDetailList: async () => page(records),
    queryNoPagingPost: (query) => {
      calls.push(query)
      return base.promise
    },
  })
  await flush()
  assert.equal(f.list.items.value[0].deviceCount, 100)
  assert.equal(f.list.items.value[0].informationLoading, true)
  assert.equal(calls.length, 1)
  assert.deepEqual(
    calls[0].terms[0].value,
    records.map((p) => p.id)
  )
  assert.equal(calls[0].includes.includes('metadata'), false)
  base.resolve({ status: 200, result: records.map((p) => ({ id: p.id, manufacturer: 'Factory' })) })
  await flush()
  assert.equal(f.list.items.value[0].manufacturer, 'Factory')
  assert.equal(f.list.items.value[0].informationLoading, false)
  f.stop()
})
test('a late old filter response cannot replace the new directory', async () => {
  const old = deferred(),
    calls = []
  const f = fixture({
    queryDetailList: (query, config) => {
      calls.push({ query, config })
      return calls.length === 1 ? old.promise : Promise.resolve(page([{ id: 'new', deviceCount: 0 }]))
    },
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  f.params.value = { terms: [{ column: 'state', value: 1 }] }
  await flush()
  assert.equal(calls[0].config.signal.aborted, true)
  assert.equal(calls[1].query.pageIndex, 0)
  old.resolve(page([{ id: 'old', deviceCount: 1 }]))
  await flush()
  assert.deepEqual(
    f.list.items.value.map((p) => p.id),
    ['new']
  )
  f.stop()
})
test('append failure keeps accepted rows and retries the same page', async () => {
  let calls = 0
  const indices = []
  const f = fixture({
    queryDetailList: async (query) => {
      indices.push(query.pageIndex)
      calls++
      if (calls === 1) return page(records, 25)
      if (calls === 2) throw Error('network')
      return page([{ id: 'last', deviceCount: 0 }], 25)
    },
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  await flush()
  await f.list.loadMore()
  assert.equal(f.list.error.value, true)
  assert.equal(f.list.items.value.length, 24)
  await f.list.loadMore()
  assert.deepEqual(indices, [0, 1, 1])
  assert.equal(f.list.items.value.length, 25)
  assert.equal(f.list.more.value, false)
  f.stop()
})
test('missing base data ends its skeleton without pretending fields are empty', async () => {
  const f = fixture({
    queryDetailList: async () => page([{ id: 'p', deviceCount: 0 }]),
    queryNoPagingPost: async () => {
      throw Error('network')
    },
  })
  await flush()
  assert.equal(f.list.items.value[0].informationLoading, false)
  assert.equal(f.list.items.value[0].informationError, true)
  assert.equal(f.list.items.value[0].deviceCount, 0)
  f.stop()
})
test('deactivation resumes pending enrichment without reloading accepted cards', async () => {
  const base = deferred()
  let requests = 0
  const f = fixture({
    queryDetailList: async () => {
      requests++
      return page([{ id: 'p', deviceCount: 0 }])
    },
    queryNoPagingPost: () => base.promise,
  })
  await flush()
  f.lifecycle.deactivate()
  base.resolve({ status: 200, result: [{ id: 'p', manufacturer: 'stale' }] })
  await flush()
  assert.equal(f.list.items.value[0].manufacturer, undefined)
  f.lifecycle.activate()
  await flush()
  assert.equal(requests, 1)
  f.stop()
})

test('cached activation and equivalent parameters do not reload completed results', async () => {
  let requests = 0
  const f = fixture({
    queryDetailList: async () => { requests++; return page([{ id: 'p', deviceCount: 3 }]) },
    queryNoPagingPost: async () => ({ status: 200, result: [{ id: 'p', manufacturer: 'Factory' }] }),
  })
  await flush()
  f.lifecycle.deactivate()
  f.params.value = { terms: [] }
  f.lifecycle.activate()
  await flush()
  assert.equal(requests, 1)
  assert.equal(f.list.items.value[0].manufacturer, 'Factory')
  f.stop()
})

test('refresh preserves accepted cards until its first page replaces them', async () => {
  const pending = deferred()
  let requests = 0
  const f = fixture({
    queryDetailList: async () => ++requests === 1 ? page([{ id: 'old', deviceCount: 1 }]) : pending.promise,
    queryNoPagingPost: async () => ({ status: 200, result: [] }),
  })
  await flush()
  f.list.reload()
  assert.equal(f.list.loading.value, true)
  assert.equal(f.list.items.value[0].id, 'old')
  pending.resolve(page([{ id: 'new', deviceCount: 2 }]))
  await flush()
  assert.deepEqual(f.list.items.value.map(p => p.id), ['new'])
  f.stop()
})

test('activation resumes an interrupted append at the existing cursor', async () => {
  const pending = deferred(), indices = []
  const f = fixture({
    queryDetailList: async query => { indices.push(query.pageIndex); return indices.length === 1 ? page(records, 25) : indices.length === 2 ? pending.promise : page([{ id: 'last', deviceCount: 0 }], 25) },
    queryNoPagingPost: async () => ({ status: 200, result: records }),
  })
  await flush()
  void f.list.loadMore()
  f.lifecycle.deactivate()
  f.lifecycle.activate()
  await flush()
  assert.deepEqual(indices, [0, 1, 1])
  assert.equal(f.list.items.value.length, 25)
  pending.resolve(page([{ id: 'stale', deviceCount: 0 }], 25))
  await flush()
  assert.equal(f.list.items.value.at(-1).id, 'last')
  f.stop()
})
