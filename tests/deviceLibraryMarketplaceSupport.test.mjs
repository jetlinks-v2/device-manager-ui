import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'
import { runtimeModules } from './helpers/runtimeModules.mjs'
import * as vue from 'vue'

const sourcePath = new URL('../api/device-library/index.ts', import.meta.url)
const source = await readFile(sourcePath, 'utf8')
const sourceFile = ts.createSourceFile(sourcePath.pathname, source, ts.ScriptTarget.Latest, true)
const addDrawerSource = await readFile(new URL('../views/device/list/hooks/useIotAddDeviceDrawer.ts', import.meta.url), 'utf8')
const bizKeyPickerSource = await readFile(new URL('../views/link/AccessConfig/components/DeviceLibraryBizKeyPicker.vue', import.meta.url), 'utf8')
const networkAccessConfigSource = await readFile(new URL('../views/link/AccessConfig/components/Network/useNetworkEditor.ts', import.meta.url), 'utf8')
const templateOptionSource = await readFile(new URL('../views/device/list/hooks/iotAddDeviceProductOptions.ts', import.meta.url), 'utf8')
const librarySelectionSource = await readFile(new URL('../views/device/list/hooks/device-library/useDeviceLibrarySelection.ts', import.meta.url), 'utf8')

function exportedFunctionBody(name) {
  const statement = sourceFile.statements.find((item) => (
    ts.isVariableStatement(item)
    && item.declarationList.declarations.some((declaration) => declaration.name.getText(sourceFile) === name)
  ))
  assert.ok(statement, `Production export ${name} exists`)
  return statement.getText(sourceFile)
}

test('installation progress labels installed resources without treating them as overall success', async () => {
  const product = { type: 'device-template', capabilityId: 'cap-1', dataId: 'product-1' }
  let observer
  let unsubscribeCount = 0
  const { restoreDeviceLibraryAlarms_api } = runtimeModules({
    '@jetlinks-web/core': {
      createNdJson: () => ({ post: () => ({ subscribe: (value) => {
        observer = value
        return { unsubscribe() { unsubscribeCount += 1 } }
      } }) }),
      request: { post: async (url) => url.endsWith('/installed') ? [product] : [{ id: 'product-1' }] },
    },
    '@jetlinks-web/constants': { TOKEN_KEY: 'token' },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => '' },
    '@jetlinks-web-core/utils/request-context': { getRequestBaseApi: () => '', getRequestHeaders: () => ({ token: 'test' }) },
    '@jetlinks-web-core/utils/project-storage': { getProjectStorage: () => undefined },
    '@jetlinks-web-core/utils/consts': { langKey: 'lang' },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => true },
  }).load('api/device-library/index.ts')
  const progress = []
  let complete = false
  const result = restoreDeviceLibraryAlarms_api({ templateId: 'cap-1', version: '1.0.0' }, {
    onProgress: (event) => progress.push(event),
  }).then(value => {
    complete = true
    return value
  })
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(observer, 'The device library is listening to the install stream')
  observer.next({ type: 'log', message: '开始安装' })
  const resources = [
    product,
    { type: 'device-instance', dataId: 'device-1' },
    { type: 'thing-property-preprocessor', dataId: 'product-1' },
    { type: 'metric-template', dataId: 'template-1' },
    { type: 'metric-config', dataId: 'metric-1' },
    { type: 'other-resource', dataId: 'other-1' },
  ]
  for (const extra of resources) observer.next({ type: 'progress', message: '安装成功', extra })
  await Promise.resolve()
  assert.equal(complete, false)
  assert.deepEqual(progress.map(event => [event.type, event.message]), [
    ['log', '开始安装'],
    ['progress', 'IotDeviceApi.installProgress.product'],
    ['progress', 'IotDeviceApi.installProgress.device'],
    ['progress', 'IotDeviceApi.installProgress.preprocessor'],
    ['progress', 'IotDeviceApi.installProgress.metricTemplate'],
    ['progress', 'IotDeviceApi.installProgress.metricConfig'],
    ['progress', '安装成功'],
  ])
  observer.complete()
  assert.deepEqual(await result, { productId: 'product-1', deviceId: 'device-1' })

  const failure = restoreDeviceLibraryAlarms_api({ templateId: 'cap-1', version: '1.0.0' }, {
    onProgress: (event) => progress.push(event),
  })
  await new Promise(resolve => setImmediate(resolve))
  const rejection = assert.rejects(failure, /指标安装失败/)
  observer.next({ type: 'progress', message: '安装成功', extra: product })
  observer.next({ type: 'error', message: '指标安装失败', extra: { type: 'metric-config', dataId: 'metric-1' } })
  observer.complete()
  await rejection
  assert.equal(progress.at(-1).message, '指标安装失败')
  assert.equal(unsubscribeCount, 1)
})

function mockDeviceLibraryInstall(privateDeployment = false, runtimeProjectId = 'project-1') {
  const requests = []
  const deviceLookups = []
  const dependencies = {
    '@jetlinks-web/core': {
      createNdJson: () => ({ post: (url, body) => ({ subscribe: (observer) => {
        const request = { url, body, observer, unsubscribed: false }
        requests.push(request)
        return { unsubscribe() { request.unsubscribed = true } }
      } }) }),
      request: {
        get: async () => [{ version: '1.0.0' }],
        post: async () => [],
      },
    },
    '@jetlinks-web/constants': { TOKEN_KEY: 'token' },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => runtimeProjectId },
    '@jetlinks-web-core/utils/request-context': { getRequestBaseApi: () => '', getRequestHeaders: () => ({ token: 'test' }) },
    '@jetlinks-web-core/utils/project-storage': { getProjectStorage: () => runtimeProjectId
      ? { apiUrl: 'https://runtime.example', token: 'storage-token', id: runtimeProjectId }
      : undefined },
    '@jetlinks-web-core/utils/consts': { langKey: 'lang' },
    '@jetlinks-web-core/utils/deployment': { isPrivateDeployment: () => privateDeployment },
    '@jetlinks-web-core/locales': { default: { global: { t: (key) => key } } },
    '../device': {
      queryDeviceProducts_api: async () => [{ id: 'product-1' }],
      getDeviceDetail_api: async (id) => {
        deviceLookups.push(id)
        return { id }
      },
    },
  }
  const exports = {}
  const js = ts.transpileModule(source.replaceAll('import.meta.env', '{}'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  new Function('require', 'exports', js)(id => {
    assert.ok(Object.hasOwn(dependencies, id), `Known dependency ${id}`)
    return dependencies[id]
  }, exports)
  return { install: exports.installDeviceLibraryAndCreateDevice_api, requests, deviceLookups }
}

const createInput = { projectId: '', template: { id: 'cap-1', name: 'Device library' }, device: { name: 'Sensor' } }
const installationResource = (type, dataId) => ({ type: 'progress', extra: { type, dataId } })
const waitForRequest = () => new Promise(resolve => setImmediate(resolve))

for (const failure of ['metric error', 'connection lost']) {
  test(`device-library retry reuses the committed device after ${failure}`, async () => {
    const { install, requests, deviceLookups } = mockDeviceLibraryInstall()
    let recovery
    const first = install(createInput, { onBaseInstalled: (installed) => { recovery = installed } })
    await waitForRequest()
    const firstRequest = requests[0]
    assert.equal(firstRequest.url, '/marketplace/capabilities/cap-1/1.0.0/_install')
    assert.equal(firstRequest.body.configuration.device.name, 'Sensor')
    firstRequest.observer.next(installationResource('device-template', 'product-1'))
    firstRequest.observer.next(installationResource('device-instance', 'device-1'))
    const firstFailure = assert.rejects(first, failure === 'metric error' ? /metric failed/ : /installConnectionLost/)
    if (failure === 'metric error') firstRequest.observer.next({ type: 'error', message: 'metric failed' })
    else firstRequest.observer.error(new Error('network timeout'))
    await firstFailure
    assert.deepEqual(recovery, { projectId: 'project-1', capabilityId: 'cap-1', version: '1.0.0', productId: 'product-1', deviceId: 'device-1' })
    assert.equal(firstRequest.unsubscribed, true)
    assert.deepEqual(deviceLookups, [])

    const second = install(createInput, { recovery })
    await waitForRequest()
    const secondRequest = requests[1]
    assert.equal(secondRequest.url, '/marketplace/capabilities/cap-1/1.0.0/_upgrade')
    assert.deepEqual(secondRequest.body, {
      configuration: { projectId: 'project-1', updateProduct: false, requiredProductId: 'product-1' },
      upgrade: { targetDataIds: ['product-1'] },
    })
    secondRequest.observer.next(installationResource('device-template', 'product-1'))
    secondRequest.observer.next(installationResource('metric-template', 'template-1'))
    secondRequest.observer.next(installationResource('metric-config', 'metric-1'))
    secondRequest.observer.complete()
    assert.deepEqual(await second, { product: { id: 'product-1' }, device: { id: 'device-1' } })
    assert.deepEqual(deviceLookups, ['device-1'])
  })
}

test('private deployment without a project context does not treat raw progress as committed', async () => {
  const { install, requests } = mockDeviceLibraryInstall(true)
  let committed = false
  const result = install(createInput, { onBaseInstalled: () => { committed = true } })
  await waitForRequest()
  assert.equal(requests[0].url, '/marketplace/capabilities/cap-1/1.0.0/_install')
  const { observer } = requests[0]
  observer.next(installationResource('device-template', 'product-1'))
  observer.next(installationResource('device-instance', 'device-1'))
  observer.complete()
  assert.equal(committed, false)
  assert.deepEqual(await result, { product: { id: 'product-1' }, device: { id: 'device-1' } })
  assert.match(source, /const projectInstall = !isPrivateDeployment\(\) && Boolean\(context\.projectId\)/)
})

test('aborting a device-library session unsubscribes the NDJSON stream', async () => {
  const { install, requests } = mockDeviceLibraryInstall()
  const controller = new AbortController()
  const pending = install(createInput, { signal: controller.signal })
  await waitForRequest()
  controller.abort()
  await assert.rejects(pending, /installConnectionLost/)
  assert.equal(requests[0].unsubscribed, true)
})

test('device creation does not assume commitment from a device ID in an action log', async () => {
  const { install, requests } = mockDeviceLibraryInstall()
  let baseInstalled = false
  let unconfirmed = false
  const result = install(createInput, {
    onBaseInstalled: () => { baseInstalled = true },
    onUnconfirmed: () => { unconfirmed = true },
  })
  await waitForRequest()
  const { observer } = requests[0]
  const rejection = assert.rejects(result, /installResultUnknown/)
  observer.next({ type: 'log', attributes: { deviceId: 'not-yet-confirmed' } })
  observer.next(installationResource('device-template', 'product-1'))
  observer.error(new Error('network timeout'))
  await rejection
  assert.equal(baseInstalled, false)
  assert.equal(unconfirmed, true)
})

test('device library uses the marketplace command service as its availability probe', () => {
  const probe = exportedFunctionBody('probeDeviceLibraryCapability_api')
  assert.match(probe, /command-supports\/service\/\$\{MARKETPLACE_SERVICE_ID\}\/exists/)
  assert.match(probe, /hiddenError:\s*true/)
  assert.match(probe, /unwrapResult<boolean>\(response\)\s*===\s*true/)
})

test('marketplace reads are short-circuited before their marketplace request', () => {
  const expectations = [
    ['queryProjectInstalledDeviceLibrary_api', 'new Map()', '/marketplace/'],
    ['queryDeviceLibraryTags_api', '[]', 'queryMarketplaceTagClassifiers()'],
    ['queryDeviceLibraryProductFilterOptions_api', '[]', '/marketplace/'],
    ['queryDeviceLibraryTemplates_api', 'total: 0', '/marketplace/'],
    ['queryDeviceLibraryTemplateById_api', 'null', '/marketplace/'],
  ]

  expectations.forEach(([name, fallback, marketplaceCall]) => {
    const body = exportedFunctionBody(name)
    const guardIndex = body.indexOf('await probeDeviceLibraryCapability_api()')
    const marketplaceIndex = body.indexOf(marketplaceCall)
    assert.ok(guardIndex >= 0, `${name} checks marketplace support`)
    assert.ok(marketplaceIndex > guardIndex, `${name} probes before accessing marketplace`)
    assert.ok(body.slice(guardIndex, marketplaceIndex).includes(fallback), `${name} returns its private-deployment fallback`)
  })
})

test('a missing marketplace service keeps device creation on project products', () => {
  assert.match(addDrawerSource, /const available = await probeDeviceLibraryCapability_api\(\)/)
  assert.match(addDrawerSource, /if \(!available\) \{[\s\S]*?creationSource\.value = 'product'[\s\S]*?loadProductCandidates\(true\)/)
  assert.match(addDrawerSource, /creationSource\.value = 'product'; marketplaceCapability\.value = 'checking'/)
})

test('gateway business identifier belongs to the parent configuration instead of composite children', () => {
  assert.match(bizKeyPickerSource, /const isCompositeChild = computed\(\(\) => Boolean\(route\.query\.provider\)\)/)
  assert.match(bizKeyPickerSource, /<a-form-item v-if="!isCompositeChild"/)
  assert.doesNotMatch(bizKeyPickerSource, /probeDeviceLibraryCapability_api/)
})

test('network gateway submits the current business identifier', () => {
  const saveDataStart = networkAccessConfigSource.indexOf('const saveData = () => {')
  const saveDataEnd = networkAccessConfigSource.indexOf('const next = async () => {', saveDataStart)
  assert.ok(saveDataStart >= 0 && saveDataEnd > saveDataStart, 'Network gateway save handler exists')
  const saveDataSource = networkAccessConfigSource.slice(saveDataStart, saveDataEnd)
  assert.match(saveDataSource, /bizKey:\s*formData\.value\.bizKey/)
  assert.match(saveDataSource, /if \(route\.query\.provider\) \{[\s\S]*?delete params\.bizKey;/)
})

test('device library reads card display type from version resources returned by the marketplace search', () => {
  const templates = exportedFunctionBody('queryDeviceLibraryTemplates_api')
  const templateMapperStart = source.indexOf('const toDeviceLibraryTemplateInput =')
  const templateMapperEnd = source.indexOf('\nconst getMarketplaceCapabilityVersions', templateMapperStart)
  const templateMapper = source.slice(templateMapperStart, templateMapperEnd)
  assert.match(templateMapper, /const resourceMetadata = isRecord\(resource\.metadata\) \? resource\.metadata : \{\}/)
  assert.match(templateMapper, /const versionMetadata = isRecord\(versionResource\?\.metadata\) \? versionResource\.metadata : \{\}/)
  assert.match(source, /deviceType:\s*deviceTypeValueOf\(source\.deviceType\)\s*\|\|\s*'device'/)
  assert.match(source, /displayDeviceType:\s*deviceTypeValueOf\(source\.deviceType\)\s*\|\|\s*undefined/)
  assert.match(templates, /includeVersionResources:\s*true/)
  assert.match(templates, /capabilities\/version\/_query/)
  assert.match(templates, /unwrapPage<MarketplaceResource>\(response, pageIndex, pageSize\)/)
  assert.match(templates, /return toDeviceLibraryTemplateInput\(resource, version, templateResourceOf\(version\), tagLookup\)/)
  assert.doesNotMatch(templates, /resource,\s*template:\s*toDeviceLibraryTemplateInput/)
  assert.doesNotMatch(source, /resolveDeviceLibraryTemplateDisplayType/)
  assert.doesNotMatch(source, /deviceLibraryTemplateDisplayTypeCache/)
  assert.match(templateOptionSource, /deviceType: normalizeDeviceTypeValue\(template\.deviceType\)/)
  assert.match(templateOptionSource, /displayDeviceType: template\.displayDeviceType/)
  const { useDeviceLibraryCard } = runtimeModules().load('views/device/list/hooks/device-library/useDeviceLibraryCard.ts')
  const props = vue.reactive({ template: { displayDeviceType: 'gateway', deviceType: 'device', accessName: 'MQTT' }, compactMeta: false })
  const { cardData } = useDeviceLibraryCard(props)
  props.template.photoUrl = 'https://catalog.example/api/file/device.png'
  props.imageSource = 'external'
  assert.equal(cardData.value.avatar.src, props.template.photoUrl)
  assert.equal(cardData.value.avatar.imageSource, 'external')
  props.imageSource = 'platform'
  assert.equal(cardData.value.avatar.imageSource, 'platform')
  assert.equal(cardData.value.subtitle, 'IotDeviceList.deviceType.gateway')
  props.compactMeta = true
  assert.equal(cardData.value.subtitle, 'IotDeviceList.deviceType.gateway · MQTT')
  delete props.template.displayDeviceType
  assert.equal(cardData.value.subtitle, 'IotDeviceList.deviceType.device · MQTT')
  assert.doesNotMatch(librarySelectionSource, /if \(!template\.deviceType\) return true/)
})


test('SaaS add-device drawer requests six templates or eight products per page independently', async () => {
  const requests = []
  const templates = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, name: `Template ${i}` }))
  const products = Array.from({ length: 11 }, (_, i) => ({ id: `p${i}`, name: `Product ${i}` }))
  const list = (source, entries) => async ({ pageIndex, pageSize, keyword }) => {
    requests.push([source, pageIndex, pageSize, keyword || ''])
    const matching = keyword ? entries.filter(entry => entry.name.includes(keyword)) : entries
    return { data: matching.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize), total: matching.length, pageIndex, pageSize }
  }
  const noop = () => {}
  const modules = {
    vue,
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@device-manager-ui/api/device': {
      queryDeviceProductPage_api: list('product', products),
      queryDeviceProductCategoryTree_api: async () => ({ categories: [], total: products.length, unclassified: products.length }),
    },
    '@device-manager-ui/api/device-library': {
      DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE: Number(exportedFunctionBody('DEVICE_LIBRARY_TEMPLATE_PAGE_SIZE').match(/=\s*(\d+)/)?.[1]),
      probeDeviceLibraryCapability_api: async () => true,
      queryDeviceLibraryTags_api: async () => [],
      queryDeviceLibraryTemplates_api: list('library', templates),
    },
    '@jetlinks-web-core/store': { useMenuStore: () => ({ siderMenus: [{ name: 'device/Product' }] }) },
    './useIotDeviceImageUpload': { useIotDeviceImageUpload: () => ({ clearImage: noop }) },
    './iotAddDeviceProductOptions': { toTemplateProductOption: value => value },
  }
  const exports = {}
  const js = ts.transpileModule(addDrawerSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('exports', 'require', js)(exports, path => modules[path] ?? {})
  const scope = vue.effectScope()
  const drawer = scope.run(() => exports.useIotAddDeviceDrawer({ open: true, projectId: 'project' }, { updateOpen: noop, created: noop }))
  const flush = () => new Promise(setImmediate)
  try {
    await flush()
    assert.equal(drawer.creationSource.value, 'library')
    assert.equal(drawer.libraryProducts.value.length, 6)
    assert.equal(drawer.productCandidates.value.length, 8)
    await drawer.loadDeviceLibraryTemplates(true, { pageIndex: 1 })
    assert.deepEqual(drawer.libraryProducts.value.map(({ id }) => id), ['t6', 't7'])
    drawer.selectSource('product')
    await flush()
    assert.equal(drawer.productCandidates.value.length, 8)
    await drawer.loadProductCandidates(true, { pageIndex: 1 })
    assert.deepEqual(drawer.productCandidates.value.map(({ id }) => id), ['p8', 'p9', 'p10'])
    assert.equal(drawer.libraryPageIndex.value, 1)
    drawer.selectSource('library')
    await flush()
    await drawer.loadDeviceLibraryTemplates(true, { pageIndex: 0, keyword: '0' })
    assert.deepEqual(drawer.libraryProducts.value.map(({ id }) => id), ['t0'])
    assert.deepEqual(requests, [
      ['product', 0, 8, ''], ['library', 0, 6, ''], ['library', 1, 6, ''],
      ['product', 0, 8, ''], ['product', 1, 8, ''], ['library', 1, 6, ''], ['library', 0, 6, '0'],
    ])
  } finally {
    scope.stop()
  }
})
