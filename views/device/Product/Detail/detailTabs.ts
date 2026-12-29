import type { ProductItem } from '../typings'
import { detailMetaIcons } from '@jetlinks-web-core/components/DetailMetaItem'

export type ProductDetailTabKey =
  | 'Metadata'
  | 'Device'
  | 'Metrics'
  | 'AlarmRecord'
  | 'AlarmConfig'
  | 'DataAnalysis'
  | 'Firmware'
  | 'MetadataMap'
  | 'Invalid'
  | 'Dashboard'
  | 'Documents'

export type ProductDetailTab = {
  key: ProductDetailTabKey
  labelKey: string
  icon: string
  group: ProductDetailGroupKey
}

export type ProductDetailGroupKey = 'Access' | 'Model' | 'Processing' | 'Operations' | 'Documents'
export type ProductDetailGroup = { key: ProductDetailGroupKey; labelKey: string; icon: string }

const groups: ProductDetailGroup[] = [
  { key: 'Access', labelKey: 'Detail.index.478940-11', icon: detailMetaIcons.access },
  { key: 'Model', labelKey: 'Detail.index.478940-10', icon: 'ApartmentOutlined' },
  { key: 'Processing', labelKey: 'Product.detail.processing', icon: 'ControlOutlined' },
  { key: 'Operations', labelKey: 'Product.detail.operations', icon: 'DashboardOutlined' },
  { key: 'Documents', labelKey: 'DeviceDocuments.tab', icon: 'FolderOpenOutlined' },
]

export function buildProductDetailGroups(tabs: ProductDetailTab[]): ProductDetailGroup[] {
  return groups.filter(group => tabs.some(tab => tab.group === group.key))
}

const legacyTabMap: Record<string, ProductDetailTabKey> = {
  Info: 'Device',
  Metadata: 'Metadata',
  Device: 'Device',
  AlarmRecord: 'AlarmRecord',
  Threshold: 'AlarmConfig',
  DataAnalysis: 'DataAnalysis',
  Firmware: 'Firmware',
  MetadataMap: 'MetadataMap',
  Invalid: 'Invalid',
  Dashboard: 'Dashboard',
  documents: 'Documents',
}

export function supportsProductCodec(product: Partial<ProductItem>) {
  return product.features?.some(({ id }) => id === 'transparentCodec') ?? false
}

/** 保留叶子入口及原能力边界，分组只负责展示层级。 */
export function buildProductDetailTabs(product: Partial<ProductItem>, options: {
  showAlarm: boolean
  showRules?: boolean
  showMetrics: boolean
  showFirmware: boolean
  showDashboard: boolean
  isNoCommunity: boolean
  hasProductCodecProvider?: boolean
}): ProductDetailTab[] {
  const tabs: ProductDetailTab[] = [
    { key: 'Device', labelKey: 'Product.detail.accessConfiguration', icon: 'SettingOutlined', group: 'Access' },
    { key: 'Metadata', labelKey: 'Detail.index.478940-10', icon: 'ApartmentOutlined', group: 'Model' },
  ]
  if (options.showRules !== false) tabs.push({ key: 'AlarmConfig', labelKey: 'PropertyRules.title', icon: 'ControlOutlined', group: 'Processing' })
  if (options.showMetrics) tabs.push({ key: 'Metrics', labelKey: 'Product.detail.metricCalculation', icon: 'LineChartOutlined', group: 'Processing' })
  const features = product.features || []
  if (options.showDashboard) tabs.push({ key: 'Dashboard', labelKey: 'Detail.index.478940-20', icon: 'DashboardOutlined', group: 'Operations' })
  if (options.showAlarm) {
    tabs.push({ key: 'AlarmRecord', labelKey: 'Product.detail.alarmRecords', icon: 'AlertOutlined', group: 'Operations' })
    if (options.isNoCommunity) tabs.push({ key: 'Invalid', labelKey: 'Detail.index.478940-17', icon: 'FileTextOutlined', group: 'Operations' })
  }
  if (options.hasProductCodecProvider !== false && supportsProductCodec(product)) {
    tabs.push({ key: 'DataAnalysis', labelKey: 'Product.detail.messageParsing', icon: 'CodeOutlined', group: 'Access' })
  }
  if (features.some(item => item.id === 'supportFirmware') && options.showFirmware && options.isNoCommunity) {
    tabs.push({ key: 'Firmware', labelKey: 'Detail.index.478940-14', icon: 'CloudUploadOutlined', group: 'Operations' })
  }
  if (features.some(item => item.id === 'diffMetadataSameProduct')) {
    tabs.push({ key: 'MetadataMap', labelKey: 'Detail.index.478940-15', icon: 'SwapOutlined', group: 'Model' })
  }
  tabs.push({ key: 'Documents', labelKey: 'DeviceDocuments.tab', icon: 'FolderOpenOutlined', group: 'Documents' })
  return tabs
}

/** Converts saved legacy or current direct detail parameters into a visible entry key. */
export function resolveProductDetailTab(key: unknown, tabs: ProductDetailTab[]): ProductDetailTabKey {
  const requestedKey = String(key ?? '')
  const candidate = tabs.find((item) => item.key === requestedKey)?.key || legacyTabMap[requestedKey]
  return tabs.some((item) => item.key === candidate) ? candidate : tabs[0]?.key || 'Device'
}
