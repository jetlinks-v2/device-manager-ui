import { useI18n } from 'vue-i18n'
import { getTypeMap } from '../Metadata/components/Type/data'
import { getEventLevels } from '../../views/device/data'
import type { MetadataItem, MetadataType } from '../../views/device/Product/typings'

/** 四类物模型共用的阅读摘要，不读取宿主状态或发起请求。 */
export function useReadonlyMetadata(type: () => MetadataType | undefined) {
  const { t } = useI18n()

  function readonlyValue(record: MetadataItem, field: string): string {
    const value = record[field]
    switch (field) {
      case 'valueType':
      case 'output':
        return getTypeMap(t)[value?.type] || value?.type || t('ThingModelEditor.typeUnset')
      case 'inputs':
        return (Array.isArray(value) ? value : []).map((item: { name?: string; id?: string }) => item.name || item.id).filter(Boolean).join(', ') || t('ThingModelEditor.functionNoInputs')
      case 'async':
        return t(value === true ? 'ThingModelEditor.responseAsync' : value === false ? 'ThingModelEditor.responseSync' : 'ThingModelEditor.responseUnset')
      case 'expands':
        if (type() === 'events') {
          return getEventLevels(t).find(item => item.value === value?.level)?.label || value?.level || t('ThingModelEditor.eventLevelUnset')
        }
        const sources: Record<string, string> = {
          device: t('DetailModal.PropertiesModal.254343-15'),
          manual: t('DetailModal.PropertiesModal.254343-16'),
          rule: t('DetailModal.PropertiesModal.254343-17'),
        }
        return sources[value?.source] || '-'
      default:
        return value === undefined || value === null || value === '' ? '-' : String(value)
    }
  }

  return { readonlyValue }
}
