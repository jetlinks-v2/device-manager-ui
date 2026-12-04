import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { effectScope, nextTick, ref } from 'vue'

const root = resolve(import.meta.dirname, '..')
const core = process.env.JETLINKS_WEB_CORE_SRC || resolve(root, '../../jetlinks-web-core/src')
const metric = resolve(core, '../../modules/rule-engine-manager-ui/components/Metric')
const bundle = await build({ stdin: { resolveDir: root, contents: `
  export * from './views/device/list/hooks/useCatalogFieldSources';
  export * from '${metric}/useCatalogReferences';
  export * from '${metric}/catalogHelpMessages';` }, bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vue'],
  plugins: [{ name: 'api-boundary', setup(plugin) {
    plugin.onResolve({ filter: /^@jetlinks-web-core\/api\/relation-objects$/ }, () => ({ path: 'catalog', namespace: 'boundary' }))
    plugin.onResolve({ filter: /^\.\/api$/ }, args => args.importer.endsWith('useCatalogReferences.ts') ? { path: 'metric', namespace: 'boundary' } : undefined)
    plugin.onLoad({ filter: /.*/, namespace: 'boundary' }, () => ({ contents: 'export const metricApi={}; export const objectCatalogApi={}; export const relationObjectsApi={};' }))
  } }] })
const module = { exports: {} }
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports)
const { useCatalogFieldSources, useCatalogReferences, catalogHelpMessages } = module.exports
const declaration = { id: 'definition', thingId: 'product-A', thingType: 'product', sourceKey: 'field-key' }
const reference = { templateKey: 'template-A', name: '运行时长', outputId: 'minutes' }
const configuration = (id, revision = 2) => ({ id, templateRevision: revision, ownerType: 'product', ownerId: 'product-A', state: 'enabled' })
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }

test('explicit fields use their declaration; grouped fields fetch complete directory pages only when opened', async () => {
  const scope = effectScope()
  const calls = []
  const entries = Array.from({ length: 21 }, (_, id) => ({ id: String(id) }))
  const load = async (query, signal) => { calls.push({ query, signal }); return { data: entries.slice(query.pageIndex * 20, query.pageIndex * 20 + 20), total: entries.length } }
  const direct = scope.run(() => useCatalogFieldSources('semantic.definition', declaration, load))
  const grouped = scope.run(() => useCatalogFieldSources('semantic.group.group-key', declaration, load))
  assert.equal(calls.length, 0)
  assert.equal(direct.sources.value[0].id, declaration.id)
  assert.equal(grouped.sources.value.length, 0)
  await direct.loadMore(); assert.equal(calls.length, 0)
  await grouped.loadMore(); assert.equal(grouped.sources.value.length, 20); assert.equal(grouped.hasMore.value, true)
  await grouped.loadMore(); assert.equal(grouped.sources.value.length, 21); assert.equal(grouped.hasMore.value, false)
  assert.equal(calls[1].query.pageIndex, 1)
  assert.deepEqual(calls[0].query.terms, [
    { column: 'thingType', termType: 'eq', value: 'product' },
    { column: 'sourceKey', termType: 'notnull', value: 1 },
    { column: 'semanticKey', termType: 'eq', value: 'group-key' },
  ])
  scope.stop(); assert.equal(calls[0].signal.aborted, true)
})

test('directory errors retry the same page and closing ignores in-flight results', async () => {
  const scope = effectScope(); const pending = deferred(); const pages = []; let attempt = 0
  const state = scope.run(() => useCatalogFieldSources('semantic.group.group-key', declaration, async query => {
    pages.push(query.pageIndex); if (attempt++ === 0) throw new Error('offline'); return pending.promise
  }))
  await state.loadMore(); assert.equal(state.error.value, true); assert.equal(state.loaded.value, false)
  const loading = state.loadMore(); scope.stop(); pending.resolve({ data: [declaration], total: 1 }); await loading
  assert.deepEqual(pages, [0, 0]); assert.equal(state.sources.value.length, 0)
})

test('configuration references include all calculation revisions and advance the source cursor', async () => {
  const scope = effectScope(); const calls = []; const objectCalls = []
  const state = scope.run(() => useCatalogReferences(() => reference, async (key, cursor) => {
    calls.push({ key, cursor })
    return cursor ? [configuration('current'), { ...configuration('disabled'), state: 'disabled' }]
      : Array.from({ length: 32 }, (_, index) => configuration(String(index), 1))
  }, async (type, query) => { objectCalls.push({ type, query }); return { data: [{ id: 'product-A', name: '产品 A' }], total: 1 } }))
  assert.equal(calls.length, 0)
  await state.loadMore(); assert.equal(state.configurations.value.length, 32); assert.equal(state.hasMore.value, true)
  assert.equal(objectCalls.length, 1)
  await state.loadMore()
  assert.deepEqual(calls, [{ key: 'template-A', cursor: undefined }, { key: 'template-A', cursor: '31' }])
  assert.deepEqual(state.configurations.value.slice(-2).map(value => value.id), ['current', 'disabled'])
  assert.equal(state.configurations.value.length, 34)
  assert.equal(state.hasMore.value, false)
  assert.equal(state.ownerNames.value[JSON.stringify(['product', 'product-A'])], '产品 A')
  assert.equal(objectCalls.length, 2)
  for (const call of objectCalls) assert.deepEqual(call, { type: 'product', query: { pageIndex: 0, pageSize: 1, terms: [{ column: 'id', termType: 'in', value: ['product-A'] }] } })
  scope.stop()
})

test('changing the source or closing does not accept old configuration responses', async () => {
  const scope = effectScope(); const source = ref(reference); const pending = deferred()
  const state = scope.run(() => useCatalogReferences(() => source.value, () => pending.promise, async () => ({ data: [], total: 0 })))
  const old = state.loadMore(); source.value = { ...reference, templateKey: 'template-B' }; await nextTick()
  pending.resolve([configuration('old')]); await old
  assert.equal(state.configurations.value.length, 0); assert.equal(state.loaded.value, false)
  scope.stop()
})

test('reference errors are retriable and unavailable owner labels do not hide configurations', async () => {
  const scope = effectScope(); let attempt = 0
  const state = scope.run(() => useCatalogReferences(() => reference, async () => {
    if (attempt++ === 0) throw new Error('offline'); return [configuration('current')]
  }, async () => { throw new Error('Owner not visible') }))
  await state.loadMore(); assert.equal(state.error.value, true); assert.equal(state.hasMore.value, true)
  await state.loadMore(); assert.equal(state.error.value, false); assert.equal(state.configurations.value.length, 1)
  assert.equal(Object.keys(state.ownerNames.value).length, 0)
  scope.stop()
})

test('source hints and actions have matching Chinese, English and Japanese translations', () => {
  const keys = Object.keys(catalogHelpMessages.zh).sort()
  for (const locale of ['en', 'ja']) assert.deepEqual(Object.keys(catalogHelpMessages[locale]).sort(), keys)
  for (const messages of Object.values(catalogHelpMessages)) assert.ok(messages.hint.includes('{rules}'))
})
