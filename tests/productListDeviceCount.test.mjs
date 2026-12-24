import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const productListPath = new URL('../views/device/Product/hooks/useProductPage.ts', import.meta.url)
const productListSource = await readFile(productListPath, 'utf8')
const directorySource = await readFile(new URL('../views/device/Product/hooks/useProductDirectory.ts',import.meta.url),'utf8')
const cardSource = await readFile(new URL('../views/device/Product/components/ProductDirectoryCard.vue',import.meta.url),'utf8')

test('product list loads device counts through the existing product detail query', () => {
  assert.match(directorySource, /await queryDetailList\(/)
  assert.match(cardSource, /product\.deviceCount/)
})

test('product device count drill-down preserves the unified device list filter contract', () => {
  assert.match(productListSource, /menuStory\.jumpPage\(getProductDeviceListMenuCode\(accessProvider\)/)
  assert.match(productListSource, /encodeConditionFilterQuery\(/)
  assert.match(productListSource, /column: 'productId', termType: 'eq', value: productId/)
  assert.match(cardSource, /v-if="canViewDevices && product\.deviceCount > 0"/)
})
