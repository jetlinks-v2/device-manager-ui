import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { SetupContext } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { type ConditionFilterChangePayload } from '@jetlinks-web-core/components/ConditionFilter'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows, formatApiTime } from '../../../../../utils/managementRecords'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import { formatPropertyValueWithUnit, isStructuredPropertyType } from './iotDevicePropertyDisplay'
import { useIotDevicePropertyHistoryFilter } from './useIotDevicePropertyHistoryFilter'

type DetailRange = 'today' | 'week' | 'month' | ''
interface DetailRow {
  id: string
  time: string
  reportedAt: string
  value: unknown
  rawValue: unknown
  raw?: Record<string, unknown>
}
export type IotDevicePropertyDetailModalProps = {
  open: boolean
  deviceId: string
  property: RealtimePropertyRow | null
  tone: string
}
export type IotDevicePropertyDetailModalEvents = {
  'update:open': [value: boolean]
}

/** 管理设备PropertyDetailModal的响应式展示状态与交互。 */
export function useIotDevicePropertyDetailModal(
  props: Readonly<IotDevicePropertyDetailModalProps>,
  emit: SetupContext<IotDevicePropertyDetailModalEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const detailMode = ref<'list' | 'chart' | 'trajectory'>('list')
  const detailRange = ref<DetailRange>('today')
  const detailTimeRange = ref<[Dayjs, Dayjs]>(getShortcutRange('today'))
  const detailRows = ref<DetailRow[]>([])
  const request = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const { loading, error } = request
  const pageCurrent = ref(1)
  const pageSize = ref(8)
  const pageTotal = ref(0)
  const pageSizeOptions = ['8', '12', '24', '48']
  const rowDetailOpen = ref(false)
  const selectedDetailRow = ref<DetailRow | null>(null)

  const title = computed(() =>
    props.property
      ? $t('IotDeviceDetail.propertyDetail.titleWithName', { name: props.property.name })
      : $t('IotDeviceDetail.dataTable.detail'),
  )
  const detailRangeOptions = computed(() => [
    { label: $t('IotDeviceDetail.timeFilter.today'), value: 'today' },
    { label: $t('IotDeviceDetail.timeFilter.week'), value: 'week' },
    { label: $t('IotDeviceDetail.timeFilter.month'), value: 'month' },
  ])
  const {
    filterTerms,
    filterFields,
    buildListTerms,
    submitListFilter,
    resetListFilter: resetHistoryFilter,
  } = useIotDevicePropertyHistoryFilter(
    computed(() => props.property),
    detailTimeRange,
  )
  function getShortcutRange(type: Exclude<DetailRange, ''>): [Dayjs, Dayjs] {
    const end = dayjs()
    if (type === 'today') return [dayjs().startOf('day'), end]
    if (type === 'week') return [dayjs().subtract(6, 'days'), end]
    return [dayjs().subtract(30, 'days'), end]
  }
  function onRangeShortcutChange(value: string | number) {
    const next = String(value) as Exclude<DetailRange, ''>
    detailTimeRange.value = getShortcutRange(next)
    pageCurrent.value = 1
  }
  function onTimeRangeChange(value: [Dayjs, Dayjs] | [string, string] | null) {
    detailTimeRange.value = value ? [dayjs(value[0]), dayjs(value[1])] : getShortcutRange('today')
    detailRange.value = ''
    pageCurrent.value = 1
  }
  async function loadRows() {
    if (!props.open || detailMode.value !== 'list' || !props.deviceId || !props.property?.identifier) {
      request.invalidate()
      return
    }
    const id = props.deviceId,
      propertyId = props.property.identifier
    await request.run<{
      result?: { total?: number; totalElements?: number; totalCount?: number; data?: Record<string, unknown>[] }
    }>(
      () =>
        iotDeviceDetailRealApi.queryPropertyData(id, propertyId, {
          pageSize: pageSize.value,
          pageIndex: pageCurrent.value - 1,
          sorts: [{ name: 'timestamp', order: 'desc' }],
          terms: buildListTerms(),
        }),
      (response) => {
        pageTotal.value = Number(
          response?.result?.total ?? response?.result?.totalElements ?? response?.result?.totalCount ?? 0,
        )
        detailRows.value = extractRows(response?.result).map((row: Record<string, unknown>, index) =>
          mapDetailRow(row, index),
        )
      },
    )
  }
  function mapDetailRow(row: Record<string, unknown>, index: number): DetailRow {
    const valueSource =
      row.value && typeof row.value === 'object' && !Array.isArray(row.value)
        ? (row.value as Record<string, unknown>)
        : row
    const value = getDetailValue(row, valueSource)
    const rawValue = row?.originValue ?? row?.numberValue ?? valueSource?.value ?? row?.value ?? '--'
    const timestamp = row?.timestamp ?? valueSource?.timestamp ?? row?.createTime ?? row?.time
    return {
      id: `${props.property?.identifier || 'property'}-${row?.id ?? timestamp ?? index}`,
      time: formatApiTime(timestamp, '--'),
      reportedAt: formatApiTime(timestamp, '--'),
      value: isComplexProperty.value ? (value ?? '--') : formatPropertyValueWithUnit(value, props.property?.unit),
      rawValue: rawValue === undefined || rawValue === null ? '--' : rawValue,
      raw: row,
    }
  }
  const isComplexProperty = computed(
    () =>
      isStructuredPropertyType(props.property?.valueType, props.property?.dataType) ||
      props.property?.valueType?.type === 'file' ||
      props.property?.dataType === 'file',
  )
  const isGeoPointProperty = computed(
    () => props.property?.valueType?.type === 'geoPoint' || props.property?.dataType === 'geoPoint',
  )
  function getDetailValue(row: Record<string, unknown>, valueSource: Record<string, unknown>) {
    const candidates = [valueSource?.formatValue, valueSource?.value, row?.formatValue, row?.numberValue, row?.value]
    if (!isComplexProperty.value) return candidates.find((item) => item !== undefined) ?? '--'

    return (
      candidates.find((item) => {
        if (item && typeof item === 'object') return true
        if (typeof item !== 'string') return false
        return item !== '[object Object]' && item !== '[object Array]'
      }) ?? '--'
    )
  }
  function searchListRows(payload: ConditionFilterChangePayload) {
    submitListFilter(payload.filter.terms)
    pageCurrent.value = 1
    void loadRows()
  }
  function onPageChange(page: number, size: number) {
    pageCurrent.value = page
    pageSize.value = size
    void loadRows()
  }
  function openRowDetail(row: DetailRow) {
    selectedDetailRow.value = row
    rowDetailOpen.value = true
  }
  function resetDetailStateForOpen() {
    const nextRange = getShortcutRange('today')
    const rangeChanged =
      detailTimeRange.value[0]?.valueOf() !== nextRange[0].valueOf() ||
      detailTimeRange.value[1]?.valueOf() !== nextRange[1].valueOf()

    // 弹层关闭后组件状态会保留，重新打开时需要刷新快捷时间段的结束时间。
    detailRange.value = 'today'
    detailTimeRange.value = nextRange
    detailRows.value = []
    pageTotal.value = 0
    pageCurrent.value = 1
    rowDetailOpen.value = false
    selectedDetailRow.value = null
    resetHistoryFilter()
    if (!isGeoPointProperty.value && detailMode.value === 'trajectory') {
      detailMode.value = 'list'
    }

    return rangeChanged
  }
  watch(
    [
      () => props.open,
      () => props.deviceId,
      () => props.property?.identifier,
      detailMode,
      () => detailTimeRange.value?.[0]?.valueOf(),
      () => detailTimeRange.value?.[1]?.valueOf(),
    ],
    ([open, deviceId, propertyId], prev) => {
      const opened = open && !prev?.[0]
      const deviceChanged = prev?.[1] !== deviceId
      const propertyChanged = prev?.[2] !== propertyId

      if (open && propertyId && (opened || deviceChanged || propertyChanged)) {
        if (resetDetailStateForOpen()) return
      }
      pageCurrent.value = 1
      void loadRows()
    },
    { immediate: true },
  )
  return {
    error,
    $t,
    detailMode,
    detailRange,
    detailTimeRange,
    detailRows,
    loading,
    pageCurrent,
    pageSize,
    pageTotal,
    pageSizeOptions,
    rowDetailOpen,
    selectedDetailRow,
    title,
    detailRangeOptions,
    filterTerms,
    filterFields,
    onRangeShortcutChange,
    onTimeRangeChange,
    isGeoPointProperty,
    searchListRows,
    onPageChange,
    openRowDetail,
  }
}
