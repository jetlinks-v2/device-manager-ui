import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { omit } from 'lodash-es'
import { getEventList } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import type { MetadataItem, MetadataValueType } from '@jetlinks-web-core/components/Metadata/types'

interface SearchHandle { reset(): void }
interface TableHandle { reload(): void }
interface EventDefinition extends MetadataItem { valueType?: MetadataValueType }
const searchTypes: Record<string, string> = { int: 'number', long: 'number', float: 'number', double: 'number', enum: 'select', boolean: 'select', date: 'date', time: 'time' }
const width = (type = '') => ['object', 'array'].includes(type) ? 320 : type === 'file' ? 300 : type === 'geoPoint' ? 220 : ['date', 'time'].includes(type) ? 180 : ['enum', 'boolean'].includes(type) ? 140 : ['int', 'long', 'float', 'double'].includes(type) ? 160 : 240

/** 运行事件查询、筛选重置和查看状态归属页面会话，列投影保持纯计算。 */
export function useRuntimeEvents(props: { data: EventDefinition }) {
  const { t } = useI18n(), instance = useInstanceStore()
  const searchRef = ref<SearchHandle>(), eventsRef = ref<TableHandle>(), params = ref<Record<string, unknown>>({})
  const visible = ref(false), info = ref<Record<string, unknown>>({}), failed = ref(false)
  const notQueryable = computed(() => instance.current.features?.some((item: { id: string }) => item.id === 'eventNotQueryable'))
  const renderColumns = computed(() => !notQueryable.value && props.data.valueType?.type === 'object'
    ? [...(props.data.valueType.properties || [])].reverse().filter(field => field.id).map(field => ({ slotName: field.id!, field }))
    : [{ slotName: 'value', field: { id: 'value', name: t('Event.index.277611-4'), valueType: props.data.valueType || { type: 'string' } } }])
  const columns = computed(() => [...renderColumns.value.map(item => {
    const type = item.field.valueType?.type || ''
    return { key: item.slotName, title: item.field.name, dataIndex: item.slotName, scopedSlots: true, ellipsis: true, width: width(type),
      ...(!notQueryable.value ? { search: { type: searchTypes[type] || 'string', rename: item.field.id,
        options: type === 'boolean' ? [{ label: item.field.valueType.falseText, value: item.field.valueType.falseValue }, { label: item.field.valueType.trueText, value: item.field.valueType.trueValue }]
          : item.field.valueType?.elements?.map((entry: { text?: string; value: unknown }) => ({ label: entry.text, value: entry.value })) || [] } } : {}) }
  }), { title: t('Event.index.277611-2'), dataIndex: 'timestamp', key: 'timestamp', scopedSlots: true, width: 180, search: { type: 'date' } },
    { title: t('Event.index.277611-3'), dataIndex: 'action', key: 'action', scopedSlots: true, fixed: 'right', width: 72 }])
  const _getEventList = async (query: Record<string, unknown>) => {
    const id = instance.current.id, eventId = props.data.id
    if (!id || !eventId) return { status: 200, success: true, result: { data: [], total: 0 } }
    failed.value = false
    try {
      const response = await getEventList(id, eventId, query)
      if (response.status !== 200 || response.success === false) throw new Error()
      return response
    } catch (reason) { if (id === instance.current.id && eventId === props.data.id) failed.value = true; throw reason }
  }
  // 重置由字段身份变化触发，不在 computed 求值期间执行视图副作用。
  watch(renderColumns, () => { void nextTick(() => searchRef.value?.reset()) })
  watch([() => props.data.id, () => instance.current.id], () => {
    params.value = {}; failed.value = false; visible.value = false
    // params 的变更由 ProTable 负责请求，避免额外 reload 造成重复查询。
  })
  return { searchRef, eventsRef, params, visible, info, columns, renderColumns, _getEventList,
    error: computed(() => failed.value ? t('DeviceDataCapability.error.loadFailed') : ''),
    retry: () => eventsRef.value?.reload(), handleSearch: (value: Record<string, unknown>) => { params.value = value },
    detail: (value: Record<string, unknown>) => { info.value = omit(value, ['column', 'key', 'index']); visible.value = true } }
}
