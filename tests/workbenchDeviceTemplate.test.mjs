import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import * as vue from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const flush = () => new Promise(setImmediate)
const noop = () => {}
const i18n = { useI18n: () => ({ t: key => key }) }
const store = { useAuthStore: () => ({}), useMenuStore: () => ({ siderMenus: [{ name: 'device/Product' }] }) }
function load(path) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('import.meta.env.', 'env.')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  return overrides => {
    const imports = { vue, 'vue-i18n': i18n, '@jetlinks-web-core/store': store, ...overrides }
    const exports = {}
    new Function('exports', 'require', 'env', js)(exports, id => imports[id] ?? {}, {})
    return exports
  }
}
const actions = load('views/device/list/unified/useUnifiedDeviceActions.ts')
const drawer = load('views/device/list/hooks/useIotAddDeviceDrawer.ts')
const api = load('api/device-library/index.ts')

function listFixture(t, canAdd) {
  const route = vue.reactive({ path: '/resources/devices/list', name: 'devices', query: {
    action: 'create', type: 'device', templateId: ' template-8 ', status: 'offline',
  } })
  const router = { replace: ({query}) => { route.query = query } }
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const { useUnifiedDeviceActions } = actions({
    'vue-router': { useRouter: () => router, useRoute: () => route },
    '../hooks/useDeviceBatchOperation': { useDeviceBatchOperation: () => ({}) },
  })
  const state = scope.run(() => useUnifiedDeviceActions(
    vue.ref([]), vue.ref([]), noop, noop, noop, vue.ref(), action => action === 'add' && canAdd,
  ))
  return { route, state }
}

test('device creation consumes only its own template intent and supports another visit', async t => {
  const { route, state } = listFixture(t, true)
  assert.deepEqual(route.query, { type: 'device', status: 'offline' })
  assert.equal(state.editOpen.value, true)
  assert.equal(state.initialTemplateId.value, 'template-8')
  state.editOpen.value = false
  await vue.nextTick()
  assert.equal(state.initialTemplateId.value, undefined)
  route.name = 'applications'
  route.query = { action: 'create', templateId: 'application-template' }
  await vue.nextTick()
  assert.equal(state.editOpen.value, false)
  assert.equal(route.query.templateId, 'application-template')
  route.name = 'devices'
  route.query = { action: 'create', type: 'device', templateId: 'other' }
  await vue.nextTick()
  assert.equal(state.initialTemplateId.value, 'other')
  assert.deepEqual(route.query, { type: 'device' })
  state.editOpen.value = false
  await vue.nextTick()
  route.query = { action: 'create', type: 'device', productId: 'product', templateId: 'ignored' }
  await vue.nextTick()
  assert.equal(state.initialProductId.value, 'product')
  assert.equal(state.initialTemplateId.value, undefined)
})

test('read-only users do not open the dialog from a template URL', t => {
  const { route, state } = listFixture(t, false)
  assert.equal(state.editOpen.value, false)
  assert.equal(state.initialTemplateId.value, undefined)
  assert.deepEqual(route.query, { type: 'device', status: 'offline' })
})

function openDrawer(t, lookup, initial = {}) {
  const events = []
  const props = vue.reactive({ open: true, projectId: 'project', initialTemplateId: 'template-8', ...initial })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const { useIotAddDeviceDrawer } = drawer({
    '@device-manager-ui/api/device': {
      queryDeviceProductCategoryTree_api: async () => ({ categories: [], total: 0, unclassified: 0 }),
      queryDeviceProductPage_api: async () => ({ data: [], total: 0, pageIndex: 0, pageSize: 4 }),
      createDevice_api: () => events.push('create'),
    },
    '@device-manager-ui/api/device-library': {
      DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE: 6,
      probeDeviceLibraryCapability_api: async () => true,
      queryDeviceLibraryTemplateById_api: lookup,
      queryDeviceLibraryTags_api: async () => [],
      queryDeviceLibraryTemplates_api: async () => ({
        data: [{ id: 'first', name: 'First' }], total: 1, pageIndex: 0, pageSize: 6,
      }),
      installDeviceLibraryAndCreateDevice_api: () => events.push('install'),
    },
    './iotAddDeviceProductOptions': { toTemplateProductOption: template => template },
  })
  const state = scope.run(() => useIotAddDeviceDrawer(props, {
    updateOpen: open => { props.open = open }, created: noop, templateReady: () => events.push('configure'),
  }))
  return { props, state, events }
}

test('an off-page template opens editable configuration without installing and supports manual replacement', async t => {
  const { state, events } = openDrawer(t, async id => ({ id, name: 'Sensor', photoUrl: 'sensor.png' }))
  assert.equal(state.initialTemplateLoading.value, true)
  await flush()
  assert.deepEqual(events, ['configure'])
  assert.equal(state.selectedSource.value.id, 'template-8')
  assert.equal(state.form.name, 'Sensor')
  assert.equal(state.form.imageUrl, 'sensor.png')
  assert.equal(state.form.libraryImageUrl, 'sensor.png')
  state.form.name = 'My sensor'
  state.browseTemplates()
  await flush()
  assert.equal(state.selectedSource.value, null)
  state.selectTemplate('first', true)
  assert.equal(state.selectedSource.value.id, 'first')
  assert.equal(state.form.name, 'My sensor')
  assert.equal(state.form.libraryImageUrl, 'sensor.png')
  assert.deepEqual(events, ['configure'])
})

test('the upload preview follows the retained image after going back, replacing it or selecting a project product', async t => {
  const file = new URL('../views/device/list/components/IotDeviceBasicFields.vue', import.meta.url)
  const { descriptor } = parse(readFileSync(file, 'utf8'))
  const original = 'https://catalog.example/api/file/sensor.png'
  const { state, events } = openDrawer(t, async id => ({ id, name: 'Sensor', photoUrl: original }))
  await flush()
  const preview = async () => {
    let upload
    await renderToString(vue.createSSRApp({
      template: descriptor.template.content,
      setup: () => ({ props: {
        form: state.form, showIcon: true, showName: false, showId: false,
        showGroup: false, showArea: false, showDescription: false,
      } }),
      components: {
        AFormItem: (_, { slots }) => slots.default(),
        AInput: noop,
        ATreeSelect: noop,
        I18nTextField: noop,
        ProUpload: {
          props: ['modelValue', 'imageSource'],
          setup(props, { emit }) {
            upload = { ...props, replace: value => emit('update:modelValue', value) }
            return () => null
          },
        },
      },
    }))
    return upload
  }
  assert.equal((await preview()).imageSource, 'external')
  state.browseTemplates()
  await flush()
  state.selectTemplate('first', true)
  const retained = await preview()
  assert.equal(retained.modelValue, original)
  assert.equal(retained.imageSource, 'external')
  retained.replace('/api/file/replacement.png')
  assert.equal((await preview()).imageSource, 'platform')
  state.selectSource('product')
  await flush()
  state.productCandidates.value = [{ id: 'local', name: 'Local', photoUrl: original }]
  state.selectProduct('local', true)
  assert.equal((await preview()).modelValue, '/api/file/replacement.png')
  state.selectProduct('local')
  const product = await preview()
  assert.equal(product.modelValue, original)
  assert.equal(product.imageSource, 'platform')
  assert.deepEqual(events, ['configure'])
})

test('a failed or mismatched lookup allows fresh selection without silently picking another template', async t => {
  for (const lookup of [async () => null, async () => ({ id: 'wrong' }), async () => {throw new Error('unavailable')}]) {
    const { state, events } = openDrawer(t, lookup)
    await flush()
    assert.equal(state.initialTemplateLoading.value, false)
    assert.equal(state.selectedSource.value, null)
    assert.equal(state.errorMessage.value, 'IotDeviceList.add.initialTemplateUnavailable')
    assert.equal(state.libraryProducts.value[0].id, 'first')
    state.selectTemplate('first')
    assert.equal(state.errorMessage.value, '')
    assert.deepEqual(events, [])
  }
})

test('a closed or replaced intent cannot restore the previous template', async t => {
  let resolveFirst
  const lookup = id => id === 'template-8'
    ? new Promise(resolve => { resolveFirst = resolve })
    : Promise.resolve({ id, name: 'Second' })
  const { props, state, events } = openDrawer(t, lookup)
  props.open = false
  await vue.nextTick()
  props.initialTemplateId = 'second'
  props.open = true
  await flush()
  resolveFirst({ id: 'template-8', name: 'First' })
  await flush()
  assert.equal(state.selectedSource.value.id, 'second')
  assert.deepEqual(events, ['configure'])
})

function marketplace(post, privateDeployment = false) {
  return api({
    '@jetlinks-web/core': { createNdJson: noop, request: { post, get: async url => ({ result: url.includes('exists') ? true : [] }) } },
    '@jetlinks-web/constants': { TOKEN_KEY: 'token' },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => 'project' },
    '@jetlinks-web-core/utils/request-context': { getRequestBaseApi: () => '', getRequestHeaders: () => ({ token: 'test' }) },
    '@jetlinks-web-core/utils/project-storage': { getProjectStorage: noop },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => privateDeployment },
    '@jetlinks-web-core/locales': { default: { global: { locale: { value: 'zh' }, t: key => key } } },
  })
}

test('marketplace lookup requires an available resource with the exact ID and a version', async () => {
  const version = { version: '1' }
  const rows = [
    { id: 'outer', resource: { id: 'first' }, version },
    { id: 'version-id', capability: { id: 'outer', name: 'Correct' }, version },
    { id: 'denied', available: false, version },
    { id: 'removed', version: { available: false, version: '1' } },
    { id: 'missingVersion' },
  ]
  const service = marketplace(async () => ({ result: rows }))
  assert.equal((await service.queryDeviceLibraryTemplateById_api('outer')).name, 'Correct')
  for (const id of ['denied', 'removed', 'missingVersion', 'not-present']) {
    assert.equal(await service.queryDeviceLibraryTemplateById_api(id), null)
  }
})

test('changing a template uses provider-specific paging and does not treat a full private page as the last', async () => {
  const rows = Array.from({length: 8}, (_, i) => ({ id: String(i), name: 'Device ' + i, version: {version: '1'} }))
  for (const privateDeployment of [true, false]) {
    const service = marketplace(async (url, {pageSize, pageIndex}) => {
      assert.ok(url.endsWith(privateDeployment ? '/_search' : '/_query'))
      const data = rows.slice(pageSize * pageIndex, pageSize * (pageIndex + 1))
      return { result: privateDeployment ? data : { pageIndex, pageSize, data, total: rows.length } }
    }, privateDeployment)
    const first = await service.queryDeviceLibraryTemplates_api()
    assert.equal(first.data.length, 6)
    assert.ok(first.total > first.pageSize)
    const last = await service.queryDeviceLibraryTemplates_api({pageIndex: 1})
    assert.deepEqual(last.data.map(item => item.id), ['6', '7'])
    assert.equal(last.total, 8)
  }
})
