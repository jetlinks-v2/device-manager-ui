import { computed } from 'vue'
import { get } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { fileList, getType, imgList, imgMap, videoList } from '../Property/index'
import { emptyEventValue, eventObject, eventBoolean, eventDate, eventEnum, eventGeoPoint, eventJson, eventText, eventFileExtension } from './eventValueFormat'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
export interface EventValueProps { record: Record<string, unknown>; field: MetadataItem & { dataIndex?: string } }

/** 事件字段的展示投影不修改原记录，文件类型沿用已有运行数据字典。 */
export function useEventValueDisplay(props: EventValueProps) {
  const { t } = useI18n()
  const fieldId = computed(() => props.field.id || props.field.dataIndex || 'value')
  const valueType = computed(() => props.field.valueType?.type || 'string')
  const bodyType = computed<string | undefined>(() => typeof props.field.valueType?.bodyType === 'string' ? props.field.valueType.bodyType : undefined)
  const rawValue = computed<unknown>(() => get(props.record, fieldId.value))
  const formatValue = computed<unknown>(() => { const value: unknown = get(props.record, `${fieldId.value}_format`); return emptyEventValue(value) ? rawValue.value : value })
  const detailValue = computed(() => ['object', 'array', 'geoPoint'].includes(valueType.value) && rawValue.value !== null && typeof rawValue.value === 'object' ? rawValue.value : formatValue.value)
  const fileSource = computed(() => {
    if (typeof rawValue.value === 'string' && rawValue.value) return rawValue.value
    if (typeof formatValue.value === 'string' && formatValue.value) return formatValue.value
    if (eventObject(rawValue.value)) return [rawValue.value.url, rawValue.value.value, rawValue.value.base64].find((value): value is string => typeof value === 'string' && !!value) || ''
    return ''
  })
  const fileCategory = computed(() => {
    if (valueType.value !== 'file') return ''
    if (bodyType.value === 'base64') return getType(fileSource.value)
    const value = fileSource.value.toLowerCase()
    if (imgList.some(item => value.includes(item))) return 'img'
    if (videoList.some(item => value.includes(item))) return 'video'
    if (value.includes('.pdf')) return 'pdf'
    if (['.json', '.txt', '.log', '.csv', '.xml', '.html', '.md'].some(item => value.includes(item))) return 'txt'
    return fileList.find(item => value.includes(item))?.slice(1) || 'other'
  })
  const fileName = computed(() => {
    const fallback = `${props.field.name || fieldId.value}.${eventFileExtension(fileCategory.value)}`
    if (!fileSource.value) return props.field.name || t('comm.table.empty')
    if (bodyType.value === 'base64') return fallback
    try { return decodeURIComponent(new URL(fileSource.value).pathname.split('/').pop() || '') || fallback } catch { return fallback }
  })
  const displayText = computed(() => {
    if (emptyEventValue(formatValue.value)) return t('comm.table.empty-2')
    switch (valueType.value) {
      case 'boolean': return eventBoolean(rawValue.value, props.field.valueType)
      case 'enum': return eventEnum(rawValue.value, props.field.valueType)
      case 'date': return eventDate(rawValue.value)
      case 'geoPoint': return eventGeoPoint(detailValue.value)
      case 'object': case 'array': return eventJson(detailValue.value)
      case 'file': return fileName.value
      default: return eventText(rawValue.value)
    }
  })
  const viewerValue = computed(() => detailValue.value === null ? 'null' : ['string', 'number', 'boolean', 'object', 'undefined'].includes(typeof detailValue.value) ? detailValue.value as string | number | boolean | object | undefined : eventText(detailValue.value))
  return { fieldId, valueType, bodyType, rawValue, detailValue, viewerValue, displayText, fileSource, fileCategory, fileName,
    isEnumLike: computed(() => ['boolean', 'enum'].includes(valueType.value) && !emptyEventValue(formatValue.value)),
    isComplexValue: computed(() => ['object', 'array', 'geoPoint'].includes(valueType.value)),
    isFile: computed(() => valueType.value === 'file' && !!fileSource.value),
    fileIcon: computed(() => imgMap.get(fileCategory.value || 'other') || imgMap.get('other')),
    canPreview: computed(() => ['img', 'video', 'pdf'].includes(fileCategory.value)), isImageFile: computed(() => fileCategory.value === 'img'),
    tagColor: computed(() => valueType.value === 'boolean' ? rawValue.value === props.field.valueType?.trueValue ? 'success' : 'default' : 'processing'),
    detailText: computed(() => typeof detailValue.value === 'string' ? detailValue.value : eventJson(detailValue.value)),
    modalTitle: computed(() => props.field.name || fieldId.value || t('Event.index.277611-0')) }
}
