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

/** 接入配置列吸收宽屏余量，拆列与横向滚动阈值按它的最小可读宽度预留。 */
const accessMinWidth = 192

export function productDisplayName(product: ProductDirectoryItem): string {
  return getI18nText(product, 'name') || product.id
}

export function productAccessName(product: ProductDirectoryItem): string {
  return getI18nText(product, 'accessName') || product.transportProtocol || ''
}

export function productProtocolName(product: ProductDirectoryItem): string {
  return getI18nText(product, 'protocolName') || ''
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
  return columns.reduce(
    (sum, column) => sum + (column.key === 'access' ? accessMinWidth : Number(column.width || 0)),
    0
  )
}

/**
 * 与统一设备列表一致的渐进拆列策略：
 * 先保留核心识别、状态、接入、汇总属性、关联设备与操作列，再随容器宽度依次拆分设备类型、分类与品牌/型号。
 */
export function productDirectoryColumns(
  t: (key: string) => string,
  availableWidth = 0
): TableColumnsType<ProductDirectoryItem> {
  const leading: TableColumnsType<ProductDirectoryItem> = [
    { title: t('Product.index.660348-7'), key: 'name', width: 268, fixed: 'left' },
    { title: t('Product.index.660348-9'), key: 'state', width: 112 },
  ]
  const accessColumn = { title: t('Product.directory.accessColumn'), key: 'access' }
  const mergedAttributes = { title: t('Product.directory.productInfo'), key: 'attributes', width: 176 }
  const trailing: TableColumnsType<ProductDirectoryItem> = [
    { title: t('Product.directory.devicesColumn'), key: 'devices', width: 116 },
    { title: t('Product.index.660348-11'), key: 'action', width: 80, fixed: 'right' },
  ]

  const baseWidth = productDirectoryTableWidth([...leading, accessColumn, mergedAttributes, ...trailing])
  const splitDeviceType = availableWidth >= baseWidth + 124
  const afterDeviceType = baseWidth + (splitDeviceType ? 124 : 0)
  // 合并属性列 176px 拆为 品牌型号(168) + 产品分类(136)，净增 128px。
  const splitClassification = availableWidth >= afterDeviceType + 128
  const afterClassification = afterDeviceType + (splitClassification ? 128 : 0)
  // 品牌型号 168px 进一步拆为 品牌(120) + 型号(120)，净增 72px。
  const splitBrandModel = splitClassification && availableWidth >= afterClassification + 72

  const columns: TableColumnsType<ProductDirectoryItem> = [...leading]
  if (splitDeviceType) {
    columns.push({ title: t('Product.index.660348-4'), key: 'deviceType', width: 124 })
  }
  columns.push(accessColumn)
  if (splitBrandModel) {
    columns.push(
      { title: t('UnifiedDeviceList.manufacturer'), key: 'manufacturer', width: 120 },
      { title: t('UnifiedDeviceList.model'), key: 'model', width: 120 }
    )
  } else if (splitClassification) {
    columns.push({ title: t('Product.index.660348-40'), key: 'brandModel', width: 168 })
  } else {
    columns.push(mergedAttributes)
  }
  if (splitClassification) {
    columns.push({ title: t('Product.index.660348-33'), key: 'classification', width: 136 })
  }
  return [...columns, ...trailing]
}
