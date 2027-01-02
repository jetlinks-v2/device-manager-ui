import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { h, nextTick, ref } from 'vue'
import { createComponentLoader, createComponentRenderer, textContent } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('..', import.meta.url))
const drawerSource = readFileSync(resolve(directory, 'views/device/list/components/IotAddDeviceDrawer.vue'), 'utf8') + readFileSync(resolve(directory, 'views/device/list/components/useIotDeviceCreationDialog.ts'), 'utf8')
const footerSource = readFileSync(resolve(directory, 'views/device/list/components/IotAddDeviceModalFooter.vue'), 'utf8')
const hookSource = readFileSync(resolve(directory, 'views/device/list/hooks/useIotAddDeviceDrawer.ts'), 'utf8')

test('device configuration returns to source selection without overwriting entered basic fields', () => {
  assert.match(footerSource, /v-if="showClose"/)
  assert.match(drawerSource, /:show-close="isEditMode \|\| showInstallProgress \|\| currentStep === 0"/)
  assert.match(drawerSource, /:show-previous="!isEditMode && !showInstallProgress && currentStep > 0"/)
  assert.match(drawerSource, /@previous="backToSource"/)
  assert.match(drawerSource, /:template="selectedSource"\s+:creation-source="creationSource"/)
  assert.match(drawerSource, /function backToSource\(\) \{[\s\S]*preserveFormOnSourceSelection\.value = true[\s\S]*pendingInitialGuideAdvance\.value = false/)
  assert.doesNotMatch(drawerSource, /function backToSource\(\) \{[\s\S]*clearSelectedSource\(\)/)
  assert.doesNotMatch(drawerSource, /function backToSource\(\) \{[\s\S]*clearBasicFields\(\)/)
  assert.match(drawerSource, /selectProduct\(productId, preserveFormOnSourceSelection\.value\)/)
  assert.match(drawerSource, /selectTemplate\(templateId, preserveFormOnSourceSelection\.value\)/)
  assert.match(hookSource, /function selectProduct\(productId: string, preserveForm = false\)[\s\S]*if \(!preserveForm\) applySourceDefaults/)
  assert.match(hookSource, /function selectTemplate\(templateId: string, preserveForm = false\)[\s\S]*if \(!preserveForm\) applySourceDefaults/)
})

test('guided product selection remains visible before entering device basics', () => {
  assert.match(drawerSource, /const advanceVersion = \+\+guidedProductAdvanceVersion[\s\S]*(?:window\.)?setTimeout\(resolve, 450\)[\s\S]*selectedProduct\.value\?\.id !== product\.id[\s\S]*enterConfigurationStep\(\)/)
  assert.match(drawerSource, /function backToSource\(\) \{[\s\S]*guidedProductAdvanceVersion\+\+/)
})

test('the same selection shows its actual product or library origin without losing model details', async t => {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@jetlinks-web-core/hooks/useFileReadImage': { useFileReadImage: () => ({ src: ref('') }) },
    '../hooks/device-library/useDeviceLibraryCard': { deviceLibraryCategoryIcon: () => 'ApiOutlined' },
  })
  const card = load(resolve(directory, 'views/device/list/components/IotAddDeviceSelectedTemplate.vue')).default
  const { renderer, root } = createComponentRenderer()
  const creationSource = ref('product')
  const template = { name: 'Example', manufacturer: 'Acme', model: 'M1' }
  const app = renderer.createApp({ render: () => h(card, { template, creationSource: creationSource.value }) })
  app.component('AIcon', { render: () => null })
  app.component('a-button', { render: () => null })
  app.mount(root)
  t.after(() => app.unmount())
  assert.ok(textContent(root).includes('IotDeviceList.add.existingProduct · Acme · M1'))
  creationSource.value = 'library'
  await nextTick()
  assert.ok(textContent(root).includes('IotDeviceList.add.librarySource · Acme · M1'))
  assert.doesNotMatch(textContent(root), /existingProduct/)
})
