import type { SetupContext } from 'vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DevicePropertyValue } from '../../services/iotDeviceDetailReal.service'
import type { PropertySnapshotState, RealtimeEventRow, RealtimePropertyRow } from './iotDeviceDetail.types'
import {
  getImageFileSource,
  getPropertyDisplayUnit,
  getPropertyDisplayValue,
  isStructuredPropertyType,
} from './iotDevicePropertyDisplay'
import { useIotDevicePropertyOperation } from './useIotDevicePropertyOperation'
import { useIotDevicePropertyPagination } from './useIotDevicePropertyPagination'
import { useIotDevicePropertySparklineData } from './useIotDevicePropertySparklineData'

export type IotDeviceDataTableTabProps = {
  deviceId: string
  properties: RealtimePropertyRow[]
  events: RealtimeEventRow[]
  canWrite?: boolean
  propertySnapshotState?: (row: RealtimePropertyRow) => PropertySnapshotState
  initialPane?: 'property' | 'event'
}
export type IotDeviceDataTableTabEvents = {
  'property-value': [value: DevicePropertyValue]
  'visible-keys-change': [keys: string[]]
  'property-snapshot-retry': [identifier: string]
}

/** 管理设备DataTableTab的响应式展示状态与交互。 */
export function useIotDeviceDataTableTab(
  props: Readonly<IotDeviceDataTableTabProps>,
  emit: SetupContext<IotDeviceDataTableTabEvents>['emit'],
) {
  const activePane = ref<'property' | 'event'>(props.initialPane === 'event' ? 'event' : 'property')
  watch(() => props.initialPane, pane => {
    if (pane === 'event' || pane === 'property') activePane.value = pane
  }, { immediate: true })
  const propertyTimeRange = ref<'1h' | '24h' | '7d'>('1h')
  const eventTimeRange = ref<'all' | '1h' | '24h' | '7d'>('all')
  const propertyFilter = ref<'all' | 'keyMetric'>('all')
  const propertyGroup = ref('__all__')
  const propertyGroupsRef = ref<HTMLElement | null>(null)
  const propertyGroupsExpanded = ref(false)
  const propertyGroupsOverflow = ref(false)
  const detailOpen = ref(false)
  const { t } = useI18n()
  const propertyGroups = computed(() => {
    const groups = new Map<string, { key: string; label: string; count: number }>()
    props.properties.forEach((item) => {
      const group = groups.get(item.groupId)
      if (group) {
        group.count += 1
        return
      }
      groups.set(item.groupId, {
        key: item.groupId,
        label: item.groupName,
        count: 1,
      })
    })
    return [...groups.values()]
  })
  const propertyGroupOptions = computed(() => [
    {
      key: '__all__',
      label: t('IotDeviceDetail.dataTable.propertyGroupCount', {
        label: t('IotDeviceDetail.dataTable.allProperties'),
        count: props.properties.length,
      }),
    },
    ...propertyGroups.value.map((group) => ({
      key: group.key,
      label: t('IotDeviceDetail.dataTable.propertyGroupCount', group),
    })),
  ])
  const showPropertyGroupSwitch = computed(() => propertyGroups.value.length > 1)
  const paneOptions = computed(() => [
    {
      value: 'property',
      payload: { title: t('IotStandardModel.thingModel.kind.properties'), icon: 'EnvironmentOutlined' },
    },
    { value: 'event', payload: { title: t('IotStandardModel.thingModel.kind.events'), icon: 'BellOutlined' } },
  ])
  const propertyTimeRangeOptions = computed(() => [
    { label: t('IotDeviceDetail.dataTable.range.lastHour'), value: '1h' },
    { label: t('IotDeviceDetail.dataTable.range.last24Hours'), value: '24h' },
    { label: t('IotDeviceDetail.dataTable.range.last7Days'), value: '7d' },
  ])
  const eventTimeRangeOptions = computed(() => [
    { label: t('IotDeviceDetail.dataTable.range.all'), value: 'all' },
    ...propertyTimeRangeOptions.value,
  ])
  const propertyFilterOptions = computed(() => [
    { label: t('IotDeviceDetail.dataTable.allProperties'), value: 'all' },
    { label: t('Properties.OtherSetting.237457-36'), value: 'keyMetric' },
  ])
  const {
    selectedProperty,
    readOpen,
    writeOpen,
    reading,
    writing,
    openRead,
    openWrite,
    readSelectedProperty,
    writeSelectedProperty,
  } = useIotDevicePropertyOperation({
    deviceId: () => props.deviceId,
    onValue: (value) => emit('property-value', value),
  })
  const propertyByIdentifier = computed(
    () => new Map(props.properties.map((item) => [item.identifier.toLowerCase(), item])),
  )
  const selectedLiveProperty = computed(() => (selectedProperty.value ? liveProperty(selectedProperty.value) : null))
  const selectedTone = computed(() =>
    selectedLiveProperty.value
      ? cardTone(selectedLiveProperty.value, propertyCardIndex(selectedLiveProperty.value))
      : 'primary',
  )
  const {
    propertyPaginationOptions,
    filteredPropertyCards,
    visiblePropertyCards,
    propertyTableParams,
    propertyDisplayUnit,
    propertyCardIndex,
    requestPropertyCards,
  } = useIotDevicePropertyPagination(
    computed(() => props.properties),
    propertyFilter,
    propertyGroup,
  )
  const activePropertyCards = computed(() => (activePane.value === 'property' ? visiblePropertyCards.value : []))
  const { getSparklineRows } = useIotDevicePropertySparklineData(
    computed(() => props.deviceId),
    activePropertyCards,
    propertyTimeRange,
  )
  const visiblePropertyKeys = computed(() => activePropertyCards.value.map((item) => item.identifier).filter(Boolean))
  watch(visiblePropertyKeys, (keys) => emit('visible-keys-change', keys), { immediate: true })
  function updatePropertyGroupsOverflow() {
    void nextTick(() => {
      const element = propertyGroupsRef.value
      if (!element) {
        propertyGroupsOverflow.value = false
        return
      }
      propertyGroupsOverflow.value = element.scrollHeight > 26
      if (!propertyGroupsOverflow.value) propertyGroupsExpanded.value = false
    })
  }
  watch(
    [propertyGroups, activePane],
    ([groups]) => {
      if (propertyGroup.value !== '__all__' && !groups.some((group) => group.key === propertyGroup.value)) {
        propertyGroup.value = '__all__'
      }
      updatePropertyGroupsOverflow()
    },
    { immediate: true },
  )
  onMounted(() => {
    updatePropertyGroupsOverflow()
    window.addEventListener('resize', updatePropertyGroupsOverflow)
  })
  onUnmounted(() => {
    window.removeEventListener('resize', updatePropertyGroupsOverflow)
  })
  function cardTone(item: RealtimePropertyRow, index: number) {
    if (item.tone === 'critical') return 'danger'
    if (item.tone === 'warning') return 'warning'
    return ['primary', 'cyan', 'success', 'warning', 'slate', 'slate', 'primary'][index % 7]
  }
  function liveProperty(item: RealtimePropertyRow) {
    return propertyByIdentifier.value.get(item.identifier.toLowerCase()) ?? item
  }
  function openDetail(item: RealtimePropertyRow) {
    selectedProperty.value = item
    detailOpen.value = true
  }
  function canReadProperty(item: RealtimePropertyRow) {
    return item.accessMode === 'read' || item.accessMode === 'readwrite'
  }
  function canWriteProperty(item: RealtimePropertyRow) {
    return item.accessMode === 'write' || item.accessMode === 'readwrite'
  }
  function propertyPreviewValue(item: RealtimePropertyRow) {
    if (isStructuredPropertyType(item.valueType, item.dataType) || getImageFileSource(item.value, item.valueType, item.dataType)) {
      return item.value
    }
    return getPropertyDisplayValue(item)
  }
  function propertyCardUnit(item: RealtimePropertyRow) {
    if (isStructuredPropertyType(item.valueType, item.dataType) || getImageFileSource(item.value, item.valueType, item.dataType)) {
      return ''
    }
    const displayValue = getPropertyDisplayValue(item)
    const unit = getPropertyDisplayUnit(item)
    return unit && !displayValue.endsWith(unit) ? unit : ''
  }
  function propertyReportTime(item: RealtimePropertyRow) {
    return item.updatedAt && item.updatedAt !== '--'
      ? t('IotDeviceDetail.detail.lastReportAt', { time: item.updatedAt })
      : t('IotDeviceDetail.detail.noReport')
  }
  return {
    activePane,
    propertyTimeRange,
    eventTimeRange,
    propertyFilter,
    propertyGroup,
    propertyGroupsRef,
    propertyGroupsExpanded,
    propertyGroupsOverflow,
    detailOpen,
    propertyGroupOptions,
    showPropertyGroupSwitch,
    paneOptions,
    propertyTimeRangeOptions,
    eventTimeRangeOptions,
    propertyFilterOptions,
    readOpen,
    writeOpen,
    reading,
    writing,
    openRead,
    openWrite,
    readSelectedProperty,
    writeSelectedProperty,
    selectedLiveProperty,
    selectedTone,
    propertyPaginationOptions,
    filteredPropertyCards,
    propertyTableParams,
    propertyDisplayUnit,
    propertyPreviewValue,
    propertyCardUnit,
    propertyCardIndex,
    requestPropertyCards,
    getSparklineRows,
    cardTone,
    liveProperty,
    openDetail,
    canReadProperty,
    canWriteProperty,
    propertyReportTime,
  }
}
