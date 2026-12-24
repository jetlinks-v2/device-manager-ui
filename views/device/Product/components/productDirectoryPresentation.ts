import type { TableColumnsType } from 'ant-design-vue'
import { getI18nText } from '../../../../utils/i18n'
import type { ProductDirectoryItem } from '../hooks/useProductDirectory'

export type ProductDirectoryColumnKey =
  | 'name'
  | 'state'
  | 'deviceType'
  | 'access'
  | 'attributes'
  | 'brandModel'
  | 'manufacturer'
  | 'model'
  | 'classification'
  | 'devices'
  | 'action'

export function productDisplayName(product: ProductDirectoryItem): string {
  return getI18nText(product, 'name') || product.id
}

export function productAccessName(product: ProductDirectoryItem): string {
  return getI18nText(product, 'accessName') || product.transportProtocol || ''
}

export function productProtocolName(product: ProductDirectoryItem): string {
  const protocol = getI18nText(product, 'protocolName').trim()
  return protocol === productAccessName(product).trim() ? '' : protocol
}

export function productManufacturer(product: ProductDirectoryItem): string {
  return getI18nText(product, 'manufacturer') || ''
}

export function productModel(product: ProductDirectoryItem): string {
  return getI18nText(product, 'model') || ''
}

export function productBrandModel(product: ProductDirectoryItem): string {
  return [productManufacturer(product), productModel(product)].filter(Boolean).join(' / ')
}

export function productClassification(product: ProductDirectoryItem): string {
  return getI18nText(product, 'classifiedName') || ''
}

export function productDirectoryTableWidth(columns: TableColumnsType<ProductDirectoryItem>): number {
  return columns.reduce((sum, column) => sum + Number(column.width || 0), 0)
}

/** 用实际列宽决定是否拆列，桌面余量优先分给名称和接入配置。 */
export function productDirectoryColumns(
  t: (key: string) => string,
  availableWidth = 0
): TableColumnsType<ProductDirectoryItem> {
  const layouts: ProductDirectoryColumnKey[][] = [
    ['state', 'deviceType', 'access', 'manufacturer', 'model', 'classification'],
    ['state', 'deviceType', 'access', 'brandModel', 'classification'],
    ['state', 'deviceType', 'access', 'attributes'],
    ['state', 'access', 'attributes'],
  ]
  const fields: Record<ProductDirectoryColumnKey, [string, number]> = {
    name: ['Product.index.660348-7', 246],
    state: ['Product.index.660348-9', 112],
    deviceType: ['Product.index.660348-4', 186],
    access: ['Product.directory.accessColumn', 170],
    attributes: ['Product.directory.productInfo', 166],
    manufacturer: ['UnifiedDeviceList.manufacturer', 130],
    model: ['UnifiedDeviceList.model', 120],
    brandModel: ['Product.index.660348-40', 154],
    classification: ['Product.directory.categoryColumn', 158],
    devices: ['Product.directory.devicesColumn', 128],
    action: ['Product.index.660348-11', 84],
  }
  const width = Math.floor(availableWidth)
  for (const layout of layouts) {
    const keys: ProductDirectoryColumnKey[] = ['name', ...layout, 'devices', 'action']
    const merged = !layout.includes('deviceType')
    const columns: TableColumnsType<ProductDirectoryItem> = keys.map(key => ({
      key,
      title: t(fields[key][0]),
      width: key === 'state' && merged ? 165 : fields[key][1],
      fixed: key === 'name' ? 'left' : key === 'action' ? 'right' : undefined,
    }))
    let extra = width - productDirectoryTableWidth(columns)
    if (extra < 0 && !merged) continue
    if (extra > 0) {
      const weights = keys.map(key => key === 'name' ? 3 : key === 'access' ? 2 : key === 'action' ? 0 : 1)
      let remaining = weights.reduce<number>((sum, weight) => sum + weight, 0)
      columns.forEach((column, index) => {
        if (!weights[index]) return
        const add = Math.round(extra * weights[index] / remaining)
        column.width = Number(column.width) + add
        extra -= add
        remaining -= weights[index]
      })
    }
    return columns
  }
  return []
}
