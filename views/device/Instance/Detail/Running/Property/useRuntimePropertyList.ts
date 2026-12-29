import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { cloneDeep } from 'lodash-es'
import { onlyMessage } from '@jetlinks-web/utils'
import { getProperty, queryPropertyMetric } from '../../../../../../api/instance'
import { useInstanceStore } from '../../../../../../store/instance'
import { usePropertyRealtime } from './usePropertyRealtime'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { ActionsType } from '../../../typings'

/** 属性列表持有筛选和当前页，实时 hook 只消费该页 ID，避免两份查询状态。 */
export function useRuntimePropertyList(props: { data: MetadataItem[] }) {
  const { t } = useI18n(), instanceStore = useInstanceStore()
  const dataSource = ref<MetadataItem[]>([]), value = ref(''), _params = reactive({ name: '', groupId: '__all__' })
  const tableRef = ref<{ reload(): void }>(), metric = ref<string[]>([]), currentInfo = ref<MetadataItem>({})
  const editVisible = ref(false), detailVisible = ref(false), indicatorVisible = ref(false), reading = ref(new Set<string>())
  const realtime = usePropertyRealtime(dataSource)
  const columns = computed(() => [
    { title: t('Product.index.660348-28'), dataIndex: 'name', key: 'name', ellipsis: true },
    { title: t('Properties.OtherSetting.237457-26'), dataIndex: 'value', key: 'value', scopedSlots: true },
    { title: t('BasicInfo.indev.028379-6'), dataIndex: 'time', key: 'time', scopedSlots: true },
    { title: t('Product.index.660348-11'), dataIndex: 'action', key: 'action', scopedSlots: true },
  ])
  const propertyGroup = (item: MetadataItem) => ({ id: item.expands?.groupId || '__default__', name: item.expands?.groupName || t('Running.Property.376017-3') })
  const propertyGroups = computed(() => {
    const groups = new Map<string, { label: string; value: string; count: number }>()
    props.data.forEach(item => { const group = propertyGroup(item), previous = groups.get(group.id); if (previous) previous.count++; else groups.set(group.id, { value: group.id, label: group.name, count: 1 }) })
    return [...groups.values()]
  })
  const groupOptions = computed(() => [{ label: t('Running.Property.376017-2'), value: '__all__', count: props.data.length }, ...propertyGroups.value])
  let metricRequest = 0, disposed = false
  const getMetric = async (ids: string[]) => {
    const version = ++metricRequest, deviceId = instanceStore.current.id
    if (!deviceId || !ids.length) { metric.value = []; return }
    try {
      const response = await queryPropertyMetric(deviceId, ids)
      if (!disposed && version === metricRequest && deviceId === instanceStore.current.id && response.success) metric.value = response.result.filter((item: { metrics?: unknown[] }) => item.metrics?.length).map((item: { property: string }) => item.property)
    } catch { if (!disposed && version === metricRequest) metric.value = [] }
  }
  const query = async (params: { pageIndex?: number; pageSize?: number; groupId?: string; name?: string }) => {
    const pageIndex = params.pageIndex || 0, pageSize = params.pageSize || 12
    const rows = props.data.filter(item => (!params.groupId || params.groupId === '__all__' || propertyGroup(item).id === params.groupId) && (!params.name || item.name?.includes(params.name)))
    dataSource.value = cloneDeep(rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize))
    void realtime.getDashboard().catch(() => {})
    return { result: { data: dataSource.value, pageIndex, pageSize, total: rows.length }, status: 200, success: true }
  }
  const getActions = (record: MetadataItem, metrics: string[]): ActionsType[] => {
    const actions: ActionsType[] = []
    if (record.expands?.type?.includes('write')) actions.push({ key: 'edit', tooltip: { title: t('Property.index.076208-0') }, icon: 'EditOutlined', onClick: () => { currentInfo.value = record; editVisible.value = true } })
    if (record.id && metrics.includes(record.id) && ['int', 'long', 'float', 'double', 'string', 'boolean', 'date'].includes(record.valueType?.type)) actions.push({ key: 'metrics', tooltip: { title: t('Property.index.076208-1') }, icon: 'ClockCircleOutlined', onClick: () => { currentInfo.value = record; indicatorVisible.value = true } })
    if (record.expands?.type?.includes('read')) actions.push({ key: 'read', disabled: reading.value.has(record.id || ''), tooltip: { title: t('Property.index.076208-2') }, icon: 'SyncOutlined', onClick: async () => {
      const deviceId = instanceStore.current.id, propertyId = record.id
      if (!deviceId || !propertyId || reading.value.has(propertyId)) return
      reading.value.add(propertyId)
      try { const response = await getProperty(deviceId, propertyId); if (!disposed && response.status === 200) onlyMessage(t('Product.index.660348-18')) }
      finally { reading.value.delete(propertyId) }
    } })
    actions.push({ key: 'detail', text: t('Event.index.277611-0'), tooltip: { title: t('Event.index.277611-0') }, icon: 'BarsOutlined', onClick: () => { currentInfo.value = record; detailVisible.value = true } })
    return actions
  }
  watch(() => props.data, rows => {
    const previousName = _params.name, previousGroup = _params.groupId
    _params.name = ''
    if (_params.groupId !== '__all__' && !propertyGroups.value.some(item => item.value === _params.groupId)) _params.groupId = '__all__'
    if (!rows.length) { _params.groupId = '__all__'; metric.value = [] }
    // 参数变化由 ProTable 自身刷新，其余数据变化才显式刷新，避免重复快照请求。
    if (previousName === _params.name && previousGroup === _params.groupId) tableRef.value?.reload()
  }, { immediate: true, deep: true })
  watch([() => instanceStore.current.id, () => props.data.map(item => item.id).join(',')], () => { void getMetric(props.data.map(item => item.id).filter((id): id is string => !!id)) }, { immediate: true })
  onScopeDispose(() => { disposed = true; metricRequest++ })
  return { ...realtime, columns, value, _params, tableRef, metric, currentInfo, editVisible, detailVisible, indicatorVisible, groupOptions,
    showGroupSwitch: computed(() => propertyGroups.value.length > 1), query, getActions, onSearch: () => { _params.name = value.value } }
}
