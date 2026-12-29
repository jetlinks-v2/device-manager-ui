import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { SetupContext } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { computed, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { type ConditionFilterChangePayload } from '@jetlinks-web-core/components/ConditionFilter'
import { iotDeviceDetailRealApi } from '@device-manager-ui/api/deviceDetail'
import { extractRows, formatApiTime } from '../../../../../utils/managementRecords'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import { formatPropertyValueWithUnit, isStructuredPropertyType, selectPropertyHistoryValue } from './iotDevicePropertyDisplay'
import { useIotDevicePropertyHistoryFilter } from './useIotDevicePropertyHistoryFilter'

type DetailRange = 'today' | 'week' | 'month' | ''
interface DetailRow {
  id: string
  time: string
  value: unknown
  rawValue: unknown
  raw?: Record<string, unknown>
}
export type IotDevicePropertyDetailModalProps = {
  open: boolean
  deviceId: string
  property: RealtimePropertyRow | null
  initialMode?: 'list' | 'chart'
  tone: string
}
export type IotDevicePropertyDetailModalEvents = {
  'update:open': [value: boolean]
}

/**
 * 外窗控制开关，本会话写入范围、分页、历史行及唯一展开项，筛选草稿和提交快照归 Filter。
 * 设备/属性身份、时间、模式、分页或提交变化同步撤销旧代，同一轮状态写完再查询一次。
 * 关闭、停用、销毁释放行和焦点引用，Session 拦截迟到响应；恢复仅加载仍打开的当前模式。
 */
export function useIotDevicePropertyDetailModal(
  props: Readonly<IotDevicePropertyDetailModalProps>,
  emit: SetupContext<IotDevicePropertyDetailModalEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const detailMode = ref<'list' | 'chart' | 'trajectory'>(props.initialMode ?? 'list')
  const detailRange = ref<DetailRange>('today')
  const detailTimeRange = ref<[Dayjs, Dayjs]>(getShortcutRange('today'))
  const detailRows = ref<DetailRow[]>([])
  const request = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const { loading, error } = request
  const pageCurrent = ref(1)
  const pageSize = ref(8)
  const pageTotal = ref(0)
  const pageSizeOptions = ['8', '12', '24', '48']
  const active = ref(true)
  const visible = computed(() => active.value && props.open && !!props.deviceId && !!props.property?.identifier)
  const selection = shallowRef<{ row: DetailRow; trigger?: HTMLElement; preview: boolean } | null>(null)
  const selectedDetailRow = computed(() => selection.value?.row ?? null)
  // 图标查看的是格式列本身，行操作则继续使用历史详情的候选优先级。
  const detailValue = computed(() => {
    const selected = selection.value
    if (!selected) return ''
    return selected.preview ? selected.row.value
      : selectPropertyHistoryValue(selected.row, props.property?.valueType, props.property?.dataType)
  })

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
    detailRange.value = next
    detailTimeRange.value = getShortcutRange(next)
    pageCurrent.value = 1
  }
  function onTimeRangeChange(value: [Dayjs, Dayjs] | [string, string] | null) {
    const start = value?.[0] != null ? dayjs(value[0]) : null
    const end = value?.[1] != null ? dayjs(value[1]) : null
    if (start?.isValid() && end?.isValid()) {
      detailTimeRange.value = [start, end]
    } else {
      // 清空时即使同一毫秒内回落到相同端点，也要结束当前查看并刷新。
      detailTimeRange.value = getShortcutRange('today')
      invalidateList()
    }
    detailRange.value = ''
    pageCurrent.value = 1
  }
  async function loadRows() {
    if (!visible.value || detailMode.value !== 'list' || !props.property) return
    const id = props.deviceId,
      propertyId = props.property.identifier
    const terms = buildListTerms()
    await request.run<{
      result?: { total?: number; totalElements?: number; totalCount?: number; data?: Record<string, unknown>[] }
    }>(
      () =>
        iotDeviceDetailRealApi.queryPropertyData(id, propertyId, {
          pageSize: pageSize.value,
          pageIndex: pageCurrent.value - 1,
          sorts: [{ name: 'timestamp', order: 'desc' }],
          terms,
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
      id: `${props.property?.identifier || 'property'}-${row?.id ?? timestamp ?? index}-${index}`,
      time: formatApiTime(timestamp, '--'),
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
  // === 展开项与键盘焦点 ===
  function openRowDetail(row: DetailRow, event?: MouseEvent, preview = false) {
    if (!visible.value || detailMode.value !== 'list' || loading.value || !detailRows.value.includes(row)) return
    selection.value = selectedDetailRow.value === row
      ? null
      : { row, trigger: event?.currentTarget as HTMLElement | undefined, preview }
  }
  function collapseDetail(row: DetailRow, event: KeyboardEvent) {
    if (selectedDetailRow.value !== row || event.defaultPrevented || event.isComposing) return
    event.stopPropagation()
    event.preventDefault()
    const trigger = selection.value?.trigger
    selection.value = null
    if (trigger?.isConnected) trigger.focus()
  }

  // === 查询边界 ===
  // 代次而非拼接查询串作为调度源，保证同一轮 A→B→A 或重新提交相同条件也有新请求。
  const revision = ref(0)
  function clearList() {
    request.invalidate()
    error.value = ''
    selection.value = null
    detailRows.value = []
  }
  function invalidateList() {
    clearList()
    revision.value++
  }
  function searchListRows(payload: ConditionFilterChangePayload) {
    submitListFilter(payload.filter.terms)
    pageTotal.value = 0
    pageCurrent.value = 1
    invalidateList()
  }
  function onPageChange(page: number, size: number) {
    pageCurrent.value = page
    pageSize.value = size
  }
  function updateOpen(open: boolean) {
    if (!open) clearList()
    emit('update:open', open)
  }

  // 只监听身份字段，实时 value/updatedAt 替换整行时不丢失已展开的历史记录。
  watch(
    [() => props.open, () => props.deviceId, () => props.property?.id, () => props.property?.identifier],
    () => {
      invalidateList()
      pageTotal.value = 0
      pageCurrent.value = 1
      resetHistoryFilter()
      if (!props.open) return
      detailRange.value = 'today'
      detailTimeRange.value = getShortcutRange('today')
      if (!isGeoPointProperty.value && detailMode.value === 'trajectory') detailMode.value = 'list'
    },
    { immediate: true, flush: 'sync' },
  )
  watch(
    [detailMode, () => detailTimeRange.value[0].valueOf(), () => detailTimeRange.value[1].valueOf()],
    () => {
      pageCurrent.value = 1
      pageTotal.value = 0
      invalidateList()
    },
    { flush: 'sync' },
  )
  watch([pageCurrent, pageSize], invalidateList, { flush: 'sync' })
  watch(revision, loadRows, { immediate: true })

  function release() {
    active.value = false
    clearList()
    pageTotal.value = 0
  }
  onDeactivated(release)
  onScopeDispose(release)
  onActivated(() => {
    if (active.value) return
    active.value = true
    revision.value++
  })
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
    visible,
    detailValue,
    updateOpen,
    collapseDetail,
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
