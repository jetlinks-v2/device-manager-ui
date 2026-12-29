import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('..', import.meta.url))
const drawerView = readFileSync(resolve(directory, 'views/device/list/components/IotAddDeviceDrawer.vue'), 'utf8')
const drawerSource = drawerView + readFileSync(resolve(directory, 'views/device/list/components/useIotDeviceCreationDialog.ts'), 'utf8')
const addDrawerHookSource = readFileSync(resolve(directory, 'views/device/list/hooks/useIotAddDeviceDrawer.ts'), 'utf8')
const extensionSource = readFileSync(resolve(directory, 'deviceCreationExtension.ts'), 'utf8')
const mediaSaveSource = readFileSync(resolve(directory, '../jetlinks-media-ui/views/Device/Save/index.vue'), 'utf8')
const mediaProviderSource = readFileSync(resolve(directory, '../jetlinks-media-ui/deviceListProvider.ts'), 'utf8')
const basicFieldsSource = readFileSync(resolve(directory, 'views/device/list/components/IotDeviceBasicFields.vue'), 'utf8')
const productStepView = readFileSync(resolve(directory, 'views/device/list/components/IotAddDeviceProductStep.vue'), 'utf8')
const productStepSource = productStepView + readFileSync(resolve(directory, 'views/device/list/components/useIotAddDeviceProductStep.ts'), 'utf8')
const searchBarSource = readFileSync(resolve(directory, 'views/device/list/components/IotDeviceAssetSearchBar.vue'), 'utf8')

test('generic device drawer delegates specialized creation through a public extension contract', () => {
  assert.match(drawerView, /useIotDeviceCreationDialog\(props, emit\)/)
  assert.match(mediaSaveSource, /return formRef\.value\s*\?\.validate\(\)/)
  assert.match(extensionSource, /matches:\s*\(accessProvider\?: string\)/)
  assert.match(drawerSource, /getResource\(moduleId, 'deviceCreationExtensions'\)/)
  assert.match(drawerSource, /selectedProductKey, selectedProduct, selectedTemplateKey/)
  assert.match(drawerSource, /bindCreatedDevice\(payload.deviceId, selectedProduct.value, draft\)/)
  assert.doesNotMatch(drawerSource, /media\/device|fixed-media|gb28181-2016|media-plugin|onvif/)
})

test('guided product preselection enters basic device information while manual selection waits for next step', () => {
  assert.match(drawerSource, /watch\(\s*selectedProduct,\s*async \(product\) => \{[\s\S]*pendingInitialGuideAdvance\.value[\s\S]*product !== null[\s\S]*product\.id === props\.initialProductId[\s\S]*pendingInitialGuideAdvance\.value = false[\s\S]*enterConfigurationStep\(\)/)
  assert.match(drawerSource, /watch\(\s*\[\(\) => props\.open,[^\]]+\],\s*\(\[open\]\) => \{[\s\S]*pendingInitialGuideAdvance\.value = Boolean\(open && !isEditMode\.value && props\.initialProductId\)/)
  const productSelectionHandler = drawerSource.slice(drawerSource.indexOf('function handleProductSelect'), drawerSource.indexOf('function handleTemplateSelect'))
  const selectedProductWatchIndex = drawerSource.search(/watch\(\s*selectedProduct\s*,/)
  assert.ok(selectedProductWatchIndex > drawerSource.indexOf('function handleTemplateSelect'))
  const templateSelectionHandler = drawerSource.slice(drawerSource.indexOf('function handleTemplateSelect'), selectedProductWatchIndex)
  assert.doesNotMatch(productSelectionHandler, /enterConfigurationStep\(\)/)
  assert.doesNotMatch(templateSelectionHandler, /enterConfigurationStep\(\)/)
  assert.match(drawerSource, /currentStep\.value === 0\) return initialTemplateLoading\.value \|\| !selectedSource\.value/)
  assert.match(drawerSource, /if \(currentStep\.value === 0\) \{[\s\S]*enterConfigurationStep\(\)/)
  assert.match(drawerSource, /:show-close="isEditMode \|\| showInstallProgress \|\| currentStep === 0"/)
})

test('embedded media creation keeps common fields and the dialog footer in the device module', () => {
  assert.match(drawerSource, /IotDeviceBasicFields[\s\S]*stack-fields[\s\S]*:on-area-change="onAreaChange"/)
  assert.match(drawerSource, /creationExtensionRef\.value\?\.submit\?\.\(\)/)
  assert.match(mediaSaveSource, /v-if="!embedded"[\s\S]*name="channel"/)
  assert.match(mediaSaveSource, /v-if="!embedded"[\s\S]*name="id"/)
  assert.match(mediaSaveSource, /v-if="!embedded"[\s\S]*:span="12"/)
  assert.match(mediaSaveSource, /v-if="embedded"[\s\S]*name="id"[\s\S]*required:\s*formData\.channel === 'gb28181-2016'/)
  assert.match(drawerSource, /:show-group="false"[\s\S]*:show-description="false"[\s\S]*creationExtensionRef/)
  assert.match(drawerSource, /#after-configuration[\s\S]*:show-area="spaceAreaSupported !== false"[\s\S]*:show-group="true"[\s\S]*group-multiple[\s\S]*:show-description="true"/)
  assert.match(drawerSource, /#identity-icon[\s\S]*#identity-name[\s\S]*#after-configuration/)
  assert.match(mediaSaveSource, /name="identity-icon"[\s\S]*name="identity-name"[\s\S]*name="after-configuration"/)
  assert.match(mediaSaveSource, /embedded \? 'div' : 'a-card'/)
})

test('video deletion follows the unified disabled-only device rule', () => {
  assert.match(mediaProviderSource, /canDelete:\s*device\s*=>\s*device\.connectionStatus\s*===\s*'disabled'/)
})

test('device basics expose group by default and restore product search conditions after changing product', () => {
  assert.match(basicFieldsSource, /v-if="props\.showGroup !== false"/)
  assert.match(drawerSource, /:filter-terms="productFilterTerms"/)
  assert.match(productStepView, /useIotAddDeviceProductStep\(props,\s*emit\)/)
  assert.match(productStepView, /:filter-terms="filterTerms"[\s\S]*@update:filter-terms="handleFilterTermsUpdate"[\s\S]*@search="handleFilterSearch"/)
  assert.match(productStepSource, /watch\(\s*\(\) => props\.filterTerms,\s*\(terms\) => \{[\s\S]*filterTerms\.value = \[\.\.\.terms\]/)
  assert.match(productStepSource, /type: 'select'[\s\S]*options: async \(\) => accessConfigTypeFilter/)
})

test('device creation and editing keep group bindings multi-select while preserving a single selected space', () => {
  assert.match(drawerSource, /:width="isEditMode \? 640 : 960"/)
  assert.match(drawerSource, /:group-multiple="true"[\s\S]*show-icon/)
  assert.match(drawerSource, /stack-fields[\s\S]*group-multiple[\s\S]*:on-area-change="onAreaChange"/)
  assert.match(addDrawerHookSource, /groupId:\s*\[\]\s*as string\[\]/)
  assert.match(addDrawerHookSource, /groupId:\s*form\.groupId\[0\][\s\S]*scenario:[\s\S]*form\.groupId\[0\]/)
  assert.match(addDrawerHookSource, /groupIds:\s*\[\.\.\.form\.groupId\]/)
})

test('closing an unconfirmed or recoverable install refreshes the list and keeps bindings', () => {
  assert.match(drawerSource, /\(event: 'refresh'\): void/)
  assert.match(drawerSource, /const shouldRefresh = Boolean\(installRecovery\.value \|\| installUnconfirmed\.value\)/)
  assert.match(drawerSource, /await onClose\(\)[\s\S]*if \(shouldRefresh\) emit\('refresh'\)/)
  assert.match(addDrawerHookSource, /const recovery = installRecovery\.value[\s\S]*saveIotDeviceAreaGroupBindings\(/)
  assert.match(addDrawerHookSource, /deviceId: recovery\.deviceId[\s\S]*groupIds: \[\.\.\.form\.groupId\]/)
})

test('device icons reuse product-style upload and searches preserve raw editor terms', () => {
  assert.match(basicFieldsSource, /<pro-upload\s+v-model="props\.form\.imageUrl"/)
  assert.match(basicFieldsSource, /props\.showName !== false[\s\S]*props\.showArea !== false[\s\S]*props\.showGroup !== false/)
  assert.match(basicFieldsSource, /showName: true,[\s\S]*showArea: true,[\s\S]*showGroup: true,[\s\S]*showDescription: true/)
  assert.match(basicFieldsSource, /props\.stackFields/)
  assert.doesNotMatch(basicFieldsSource, /presetIcon|MARKETPLACE_FONT_ICON_TYPES|a-tab-pane key="preset"/)
  assert.match(searchBarSource, /:modelValue="editorTerms"/)
  assert.match(searchBarSource, /emit\('search', \{ terms: latestRawTerms\.value \}\)/)
  assert.match(searchBarSource, /value\.startsWith\('%'\) && value\.endsWith\('%'\)/)
})
