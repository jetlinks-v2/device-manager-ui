import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'
import { createMemoryHistory, createRouter } from 'vue-router'

const hookSource = await readFile(new URL('../views/device/Product/hooks/useProductCreatedGuide.ts', import.meta.url), 'utf8')
const dialogSource = await readFile(new URL('../views/device/Product/DialogTips/index.vue', import.meta.url), 'utf8')
const detailSource = (await Promise.all(['index.vue', 'hooks/useProductDetailPage.ts', 'hooks/useProductDetailOnboarding.ts'].map(file => readFile(new URL('../views/device/Product/Detail/' + file, import.meta.url), 'utf8')))).join('\n')
const navigationSource = await readFile(new URL('../views/device/Product/Detail/hooks/useProductDetailNavigation.ts', import.meta.url), 'utf8')
const saveSource = await readFile(new URL('../views/device/Product/Save/useProductSave.ts', import.meta.url), 'utf8')

test('keeps product onboarding in the current tab until the user skips or selects a device handoff', () => {
  assert.match(hookSource, /const storagePrefix = 'product-created-guide:'/)
  assert.match(hookSource, /const activeStorageKey = `\$\{storagePrefix\}active`/)
  assert.match(hookSource, /function resumePending\(\)[\s\S]*readActiveProductId/)
  assert.match(hookSource, /function skip\(\) \{[\s\S]*clearProductCreatedGuide/)
  assert.match(hookSource, /function handoff\([\s\S]*getProductDeviceListMenuCode\(state\.value\?\.accessProvider\)[\s\S]*clearProductCreatedGuide[\s\S]*jumpPage\(code, \{ query \}\)/)
  assert.match(hookSource, /handoff\('create'\)/)
  assert.match(hookSource, /handoff\('import'\)/)
})

test('resumes deferred onboarding from the product list and enables products without a detail-page detour', async () => {
  const productIndexSource = await readFile(new URL('../views/device/Product/hooks/useProductPage.ts', import.meta.url), 'utf8')
  assert.match(productIndexSource, /onMounted\(\(\) => \{[\s\S]*resumePendingProductGuide/)
  assert.match(productIndexSource, /onActivated\(\(\) => \{[\s\S]*resumePendingProductGuide/)
  assert.match(hookSource, /async function enableProduct\(\)[\s\S]*await _deploy\(state\.value\.id\)[\s\S]*updateProductCreatedGuide\(state\.value\.id, \{ enabled: true \}\)/)
  assert.doesNotMatch(hookSource, /async function enableProduct\([\s\S]*jumpPage\('device\/Product\/Detail'/)
})

test('shows every onboarding step and explains disabled prerequisites', () => {
  assert.match(dialogSource, /key: 'metadata'/)
  assert.match(dialogSource, /key: 'enable'/)
  assert.match(dialogSource, /:disabled="!step.ready \|\| step.complete"/)
  assert.match(dialogSource, /product-created-guide__step-content :deep\(\.ant-btn\)[\s\S]*width: 5\.25rem/)
  assert.match(dialogSource, /@cancel="skip"/)
})

test('only prompts from the explicit newly-created-product detail flow', () => {
  assert.match(detailSource, /route\.query\.onboarding === 'product-created'/)
  assert.match(navigationSource, /const activeTab = ref<ProductDetailTabKey>\(route\.query\.tab === 'Metadata' \? 'Metadata' : 'Device'\)/)
  assert.match(detailSource, /v-if="tabs\[activeTab\] && productStore\.current\?\.id"/)
  assert.match(detailSource, /syncActiveTab\(route\.query\.tab \?\? routerParams\.params\?\.value\.tab\)/)
  assert.match(detailSource, /watch\(\s*\(\) => route\.query\.tab,\s*\(tab\) => \{[\s\S]*syncActiveTab\(tab\)/)
  assert.match(detailSource, /EventEmitter\.subscribe\(\['ProductAccessConfigured'\]/)
  assert.match(detailSource, /EventEmitter\.subscribe\(\['MetadataChanged'\]/)
})

test('confirms product enablement before the guide invokes the enable API', () => {
  assert.match(saveSource, /import \{ Modal \} from 'ant-design-vue'/)
  assert.match(saveSource, /const handleEnableCreatedProduct = \(\) => \{[\s\S]*Modal\.confirm\([\s\S]*onOk: async \(\) => \{[\s\S]*await enableCreatedProduct\(\)/)
})

test('only the product onboarding confirmation invokes the enable-and-open action', async () => {
  const actionsSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceActions.ts', import.meta.url), 'utf8')
  const workspaceSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceWorkspace.ts', import.meta.url), 'utf8')
  assert.match(actionsSource, /productOnboardingDeviceCreation\.value = onboarding === 'product-created'/)
  assert.match(workspaceSource, /await enableOnboardedDeviceAndOpenAccess\(payload\)/)
  assert.match(workspaceSource, /productOnboardingDeviceCreation\.value && payload\?\.deviceId/)
  assert.match(workspaceSource, /IotDeviceList\.onboarding\.enableDevice\.title/)
})

test('guided creation enables the device before navigating to its access page', async () => {
  const actionsSource = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceActions.ts', import.meta.url), 'utf8')
  const routingSource = await readFile(new URL('../views/device/list/hooks/useIotDeviceRouting.ts', import.meta.url), 'utf8')
  const transpile = source => ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const routing = {}
  new Function('require', 'exports', transpile(routingSource))(() => ({}), routing)
  const action = actionsSource.match(/  async function enableOnboardedDeviceAndOpenAccess\([\s\S]+?\n  \}/)?.[0]
  assert.ok(action)
  const path = '/resources/devices/list'
  const component = {}
  const gateway = {
    id: 'gateway', detailRoute: 'iot-user-edge-node-list/GatewayDetail', detailParam: 'gatewayId',
    matches: device => ['agent-device-gateway', 'agent-media-device-gateway'].includes(device.accessProvider),
  }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path, component },
    { path: `${path}/Detail/:id`, component },
    { path: '/resources/devices/edge-nodes/detail/:gatewayId', name: gateway.detailRoute, component },
  ] })
  await router.push(path)
  const events = []
  let enableGranted = true
  const navigate = new Function(
    'canDeviceAction', 't', 'deployDevice_api', 'refresh', 'providerOf', 'menu', 'router', 'buildIotDeviceDetailPath', 'projectId', 'route',
    `${transpile(action)}; return enableOnboardedDeviceAndOpenAccess`,
  )(
    action => action === 'enable' && enableGranted, key => key,
    async id => { events.push(`enable:${id}`) },
    () => events.push('refresh'),
    device => device.category === gateway.id ? gateway : undefined,
    { jumpPage: (name, options) => router.push({ name, ...options }) },
    router, routing.buildIotDeviceDetailPath, { value: 'project' }, router.currentRoute.value,
  )

  const edgePath = '/resources/devices/edge-nodes/detail/new-device?tab=access'
  const devicePath = `${path}/Detail/new-device?tab=access&sub=connection`
  for (const [accessProvider, deviceType, expectedPath] of [
    ['agent-device-gateway', 'gateway', edgePath],
    ['agent-media-device-gateway', 'gateway', edgePath],
    ['mqtt-server-gateway', 'gateway', devicePath],
    [undefined, 'device', devicePath],
  ]) {
    await router.push(path)
    events.length = 0
    const removeGuard = router.beforeEach(() => { events.push('navigate') })
    await navigate({ deviceId: 'new-device', device: { accessProvider }, deviceType })
    removeGuard()
    assert.deepEqual(events, ['enable:new-device', 'refresh', 'navigate'])
    assert.equal(router.currentRoute.value.fullPath, expectedPath)
  }
  events.length = 0
  enableGranted = false
  await assert.rejects(navigate({ deviceId: 'denied' }), /unavailable/)
  assert.deepEqual(events, [])
})

test('guided batch import waits for the dialog and selected product before advancing', async t => {
  const listSource = await readFile(new URL('../views/device/list/unified/index.vue', import.meta.url), 'utf8')
  assert.match(listSource, /:auto-advance-initial-product="productOnboardingDeviceImport"/)
  assert.match(listSource, /:initial-product-id="deviceImportProductId"/)
  const vue = await import('vue')
  const { runtimeModules } = await import('./helpers/runtimeModules.mjs')
  const { createComponentRenderer, flush } = await import('../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs')
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const previous = globalThis.window
  globalThis.window = { setTimeout }
  t.after(() => { if (previous === undefined) delete globalThis.window; else globalThis.window = previous })

  for (const [isSaaS, allowed, guided] of [[true, true, true], [false, false, true], [false, true, true], [false, true, false]]) {
    const replacements = [], requests = []
    const route = vue.reactive({
      name: 'list', path: '/resources/devices/list',
      query: { action: 'import', productId: 'A', type: 'device', onboarding: guided ? 'product-created' : undefined },
    })
    const { load } = runtimeModules({
      vue, 'vue-router': { useRoute: () => route, useRouter: () => ({ replace: value => replacements.push(value) }) },
      'ant-design-vue': {}, '@jetlinks-web-core/store': { useMenuStore: () => ({}), useAuthStore: () => ({}) },
      '@jetlinks-web/utils': { onlyMessage() {} }, '@jetlinks-web-core/utils/consts': { isSaaS },
      '../../../../api/device': {}, '../../../../api/deviceGroup': {}, '../hooks/iotDeviceAreaGroupBindings': {},
      '../hooks/useDeviceBatchOperation': { useDeviceBatchOperation: () => ({}) }, '../hooks/useIotDeviceRouting': {},
      '../../../../assets': { device: {} }, '../../../../api/instance': {},
      '../../../../../api/product': { detail: async id => { requests.push(id); return { result: { id } } } },
    })
    const { useUnifiedDeviceActions } = load('views/device/list/unified/useUnifiedDeviceActions.ts')
    const { useDeviceImportWizard } = load('views/device/Instance/Import/useDeviceImportWizard.ts')
    const { renderer, root } = createComponentRenderer()
    let actions, wizard
    const Wizard = { setup() {
      wizard = useDeviceImportWizard({
        initialProductId: actions.deviceImportProductId.value,
        autoAdvanceInitialProduct: actions.productOnboardingDeviceImport.value,
      }, () => {})
      return () => vue.h('div')
    } }
    const app = renderer.createApp({ setup() {
      actions = useUnifiedDeviceActions(vue.ref([]), vue.ref([]), () => {}, () => {}, () => {}, vue.ref(),
        action => allowed && action === 'import', { deviceMenuCode: vue.ref('list'), batchMode: vue.ref(false) })
      return () => actions.deviceImportOpen.value ? vue.h(Wizard) : null
    } })
    app.mount(root)
    try {
      if (guided) {
        t.mock.timers.tick(349)
        await flush()
        assert.equal(actions.deviceImportOpen.value, false)
        t.mock.timers.tick(1)
      }
      await flush()
      if (isSaaS || !allowed) {
        assert.equal(actions.deviceImportOpen.value, false)
        assert.deepEqual(replacements, [])
        continue
      }
      assert.deepEqual(replacements, [{ query: { type: 'device' } }])
      assert.equal(actions.productOnboardingDeviceImport.value, guided)
      t.mock.timers.tick(249)
      await flush()
      assert.deepEqual(requests, [])
      t.mock.timers.tick(1)
      await flush()
      assert.deepEqual(requests, ['A'])
      assert.equal(wizard.importData.productId, 'A')
      t.mock.timers.tick(449)
      await flush()
      assert.equal(wizard.steps.value, 0)
      t.mock.timers.tick(1)
      await flush()
      assert.equal(wizard.steps.value, guided ? 2 : 0)
      wizard.prev()
      t.mock.timers.tick(700)
      await flush()
      assert.equal(wizard.steps.value, 0)
    } finally { app.unmount() }
  }
})
