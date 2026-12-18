import i18n from '@jetlinks-web-core/locales'

/** 来源标识保持兼容，文案在读取时使用当前语言。 */
export const sourceType = [
  { value: 'device', get label() { return i18n.global.t('device.data.751276-13') } },
  { value: 'manual', get label() { return i18n.global.t('device.data.751276-14') } },
  { value: 'rule', get label() { return i18n.global.t('device.data.751276-15') } },
]
export const getSourceMap = (): Record<string, string> => Object.fromEntries(sourceType.map(item => [item.value, item.label]))
// updata 为历史调用键，保留既有权限特征匹配契约。
export const limitsMap = new Map<string, string>([
  ['events-add', 'eventNotInsertable'], ['events-updata', 'eventNotModifiable'],
  ['properties-add', 'propertyNotInsertable'], ['properties-updata', 'propertyNotModifiable'],
])
export { getMetadataItemByType } from '../../../../../components/Metadata/defaults'
/** @deprecated 新消费方从 hooks/useStorageType 导入，旧路径保留兼容。 */
export { useStoreType } from './hooks/useStorageType'
