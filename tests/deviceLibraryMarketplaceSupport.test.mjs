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


test('SaaS add-device drawer requests six templates or four products per page independently', async () => {
  const requests = []
  const templates = Array.from({ length: 8 }, (_, i) => ({ id: `t${i}`, name: `Template ${i}` }))
  const products = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, name: `Product ${i}` }))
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
    assert.equal(drawer.productCandidates.value.length, 4)
    await drawer.loadDeviceLibraryTemplates(true, { pageIndex: 1 })
    assert.deepEqual(drawer.libraryProducts.value.map(({ id }) => id), ['t6', 't7'])
    drawer.selectSource('product')
    await flush()
    assert.equal(drawer.productCandidates.value.length, 4)
    await drawer.loadProductCandidates(true, { pageIndex: 1 })
    assert.deepEqual(drawer.productCandidates.value.map(({ id }) => id), ['p4', 'p5', 'p6'])
    assert.equal(drawer.libraryPageIndex.value, 1)
    drawer.selectSource('library')
    await flush()
    await drawer.loadDeviceLibraryTemplates(true, { pageIndex: 0, keyword: '0' })
    assert.deepEqual(drawer.libraryProducts.value.map(({ id }) => id), ['t0'])
    assert.deepEqual(requests, [
      ['product', 0, 4, ''], ['library', 0, 6, ''], ['library', 1, 6, ''],
      ['product', 0, 4, ''], ['product', 1, 4, ''], ['library', 1, 6, ''], ['library', 0, 6, '0'],
    ])
  } finally {
    scope.stop()
  }
})
