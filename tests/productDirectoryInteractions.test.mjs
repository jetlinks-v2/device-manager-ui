import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick, reactive, ref } from 'vue'
import * as vue from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

async function syncFixture(t, total = 3) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const calls = [], events = []
  const props = reactive({ params: { terms: [{ column: 'state', termType: 'eq', value: 0 }] } })
  const grants = reactive(new Set(['device/Product:update', 'device/Product:action']))
  const auth = { grants, hasPermission: code => grants.has(code) }
  let observer, signal, stopped = false
  const { load } = runtimeModules({
    '@jetlinks-web-core/store': { useAuthStore: () => auth },
    '@jetlinks-web-core/utils/comm': {},
    '@jetlinks-web/core': {
      createNdJson: () => ({}),
      request: { post: async (path, data, config) => {
        calls.push({ path, data })
        signal = config.signal
        return { status: 200, result: total }
      } },
      ndJson: { post(path, data) {
        calls.push({ path, data })
        return { subscribe(callbacks) {
          observer = callbacks
          return { unsubscribe() { stopped = true } }
        } }
      } },
    },
  })
  const { useProductCacheSync } = load('views/device/Product/components/useProductCacheSync.ts')
  const sync = scope.run(() => useProductCacheSync(props, event => events.push(event)))
  await nextTick()
  return { scope, sync, props, auth, calls, events, signal, get observer() { return observer }, get stopped() { return stopped } }
}

test('count and deploy share the confirmed filter, repeated starts and a late failed item cannot report success', async t => {
  const f = await syncFixture(t)
  f.props.params.terms[0].value = 1
  f.sync.handleSyncCache()
  f.sync.handleSyncCache()
  assert.deepEqual(f.calls.map(call => call.path), ['/device/product/_count', '/device/product/batch/_deploy'])
  assert.deepEqual(f.calls[0].data, { terms: [{ column: 'state', termType: 'eq', value: 0 }] })
  assert.deepEqual(f.calls[1].data, f.calls[0].data)
  f.observer.next({ result: [{ success: true, total: 2 }] })
  f.observer.next({ result: [{ success: false, total: 0, sourceId: 'invalid' }] })
  f.observer.complete()
  assert.equal(f.sync.failed.value, 1)
  assert.equal(f.sync.succeeded.value, 2)
  assert.equal(f.sync.phase.value, 'failed')
  assert.ok(f.sync.progress.value < 100)
  assert.deepEqual(f.events, ['incomplete'])
})

test('only full successful delivery reaches 100 percent, after the stream closes', async t => {
  const f = await syncFixture(t)
  f.sync.handleSyncCache()
  f.observer.next({ total: 1, success: true })
  f.observer.next({ result: [{ total: 2, success: true }] })
  assert.ok(f.sync.progress.value < 100)
  assert.equal(f.sync.running.value, true)
  f.observer.complete()
  assert.equal(f.sync.progress.value, 100)
  assert.deepEqual(f.events, ['success'])
})

test('empty, malformed, interrupted and short streams never trigger a successful refresh', async t => {
  for (const data of [null, { result: [{}] }, { status: 500 }, { result: [{ success: true, total: 1 }] }, 'error']) {
    const f = await syncFixture(t)
    f.sync.handleSyncCache()
    if (data === 'error') f.observer.error(new Error('network'))
    else {
      if (data) f.observer.next(data)
      f.observer.complete()
    }
    assert.equal(f.sync.phase.value, 'incomplete')
    assert.deepEqual(f.events, ['incomplete'])
  }
})

test('cache sync ignores empty queries, count errors and revoked permissions, and releases the subscription on disposal', async t => {
  for (const total of [0, -1]) {
    const f = await syncFixture(t, total)
    f.sync.handleSyncCache()
    assert.equal(f.calls.length, 1)
  }
  for (const permission of ['device/Product:action', 'device/Product:update']) {
    const denied = await syncFixture(t)
    assert.equal(denied.sync.canSync.value, true)
    denied.auth.grants.delete(permission)
    assert.equal(denied.sync.canSync.value, false)
    denied.sync.handleSyncCache()
    assert.equal(denied.calls.length, 1)
  }
  const f = await syncFixture(t)
  f.sync.handleSyncCache()
  f.scope.stop()
  assert.equal(f.signal.aborted, true)
  assert.equal(f.stopped, true)
  f.observer.complete()
  assert.deepEqual(f.events, [])
})

test('category actions recheck permission when opened, confirmed and after asynchronous validation', async t => {
  const scope = effectScope(), canAdd = ref(false), canUpdate = ref(false), canDelete = ref(false)
  t.after(() => scope.stop())
  let confirm, writes = 0, opens = 0
  const api = { deleteTree: () => writes++, updateTree: () => writes++, saveTree: () => writes++ }
  const { load } = runtimeModules({
    'ant-design-vue': { Modal: { confirm(options) { confirm = options.onOk } } },
    '@jetlinks-web-core/utils': {}, '@jetlinks-web-core/utils/comm': {},
    '../../../../api/category': api, '../../../../../api/category': api,
  })
  const { useProductCategoryManagement } = load('views/device/Product/hooks/useProductCategoryManagement.ts')
  const management = scope.run(() => useProductCategoryManagement({ canAdd, canUpdate, canDelete }))
  management.categoryModalRef.value = { show() { opens++ } }
  const row = { id: 'a', name: 'Category' }
  management.openAddRootCategory()
  management.openAddChildCategory(row)
  management.openEditCategory(row)
  management.confirmDeleteCategory(row)
  await nextTick()
  assert.equal(opens, 0)
  assert.equal(confirm, undefined)
  canDelete.value = true
  management.confirmDeleteCategory(row)
  canDelete.value = false
  await confirm()
  const { useProductCategoryEditor } = load('views/device/Category/components/modifyModal/useProductCategoryEditor.ts')
  const props = reactive({ isAdd: 2, canSave: true })
  const editor = scope.run(() => useProductCategoryEditor(props, () => {}))
  await editor.show(row)
  editor.formRef.value = { validate: async () => { props.canSave = false } }
  await editor.submitData()
  assert.equal(writes, 0)
})

test('metadata onboarding checks enable permission before prompting and again at confirmation', async t => {
  const scope = effectScope(), requests = [], listeners = {}
  t.after(() => scope.stop())
  let allowed = false, confirm
  const route = reactive({ params: { id: 'p' }, query: { onboarding: 'product-created' } })
  const { load } = runtimeModules({
    vue: { ...vue, onMounted: fn => fn(), onActivated() {}, onDeactivated() {} },
    'vue-router': { useRoute: () => route, useRouter: () => ({}) },
    'ant-design-vue': { Modal: { confirm(options) { confirm = options.onOk } } },
    '@jetlinks-web-core/store': { useAuthStore: () => ({ hasPermission: code => allowed && code === 'device/Product:action' }) },
    '@jetlinks-web-core/store/menu': { useMenuStore: () => ({ jumpPage() {} }) },
    '@jetlinks-web-core/utils': { EventEmitter: {
      subscribe([key], fn) { listeners[key] = fn }, unSubscribe([key]) { delete listeners[key] },
    } },
    '@jetlinks-web-core/utils/project-runtime': { isProjectRuntime: () => false },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => true },
    '../../../../../store/product': { useProductStore: () => ({ current: { id: 'p' } }) },
    '../../../../../api/product': { _deploy: async id => { requests.push(id); return { status: 200 } } },
    '../../hooks/useProductCreatedGuide': { hasProductCreatedGuide: () => true, updateProductCreatedGuide() {} },
  })
  const { useProductDetailOnboarding } = load('views/device/Product/Detail/hooks/useProductDetailOnboarding.ts')
  scope.run(() => useProductDetailOnboarding(ref('Metadata'), () => {}, async () => {}))
  const saved = () => listeners.MetadataChanged({ type: 'product', id: 'p' })
  saved()
  assert.equal(confirm, undefined)
  allowed = true
  saved()
  allowed = false
  await confirm()
  assert.deepEqual(requests, [])
  allowed = true
  saved()
  await confirm()
  assert.deepEqual(requests, ['p'])
})
