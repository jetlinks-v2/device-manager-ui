import type { DeviceLogRecord, DevicePageResponse } from './deviceDetailRecords'
import { toDeviceLogRow, toFallbackLogRow, type DeviceLogRow } from './deviceLogPresentation'
import type { ExtractPropTypes } from 'vue'
import { computed, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows } from '../../../../../utils/managementRecords'
import type { IotDevice, IotDeviceLog } from '../../types'
type LogRow = DeviceLogRow

export const IotDeviceLogsTabProps = {
  device: {
    type: Object as PropType<IotDevice>,
    required: true,
  },
  logs: {
    type: Array as PropType<IotDeviceLog[]>,
    required: true,
  },
} as const
export type IotDeviceLogsTabProps = ExtractPropTypes<typeof IotDeviceLogsTabProps>

/** 管理设备LogsTab的响应式展示状态与交互。 */
export function useIotDeviceLogsTab(props: Readonly<IotDeviceLogsTabProps>) {
  const { t: $t } = useI18n()
  const apiLogs = ref<LogRow[]>([])
  const keyword = ref('')
  const typeFilter = ref('all')
  const logTypeOptions = ref<Array<{ label: string; value: string }>>([])
  const currentPage = ref(1)
  const pageSize = ref(10)
  const detailOpen = ref(false)
  const detailContent = ref('')
  const pageSizeOptions = [5, 10, 20] as const
  const antPageSizeOptions = pageSizeOptions.map(String)
  const rows = computed<LogRow[]>(() => (apiLogs.value.length ? apiLogs.value : props.logs.map(mapFallbackLog)))
  const typeFilterOptions = computed(() => [
    { label: $t('IotDeviceDetail.logs.allTypes'), value: 'all' },
    ...logTypeOptions.value,
  ])
  async function loadLogs() {
    if (!props.device.id) return
    const resp: DevicePageResponse<DeviceLogRecord> = await iotDeviceDetailRealApi.queryLog(props.device.id, {
      pageIndex: 0,
      pageSize: 200,
      sorts: [{ name: 'timestamp', order: 'desc' }],
    })
    apiLogs.value = extractRows<DeviceLogRecord>(resp?.result).map(mapApiLog)
  }
  async function loadLogTypes() {
    const resp: DevicePageResponse<{ text?: string; label?: string; value?: string }> =
      await iotDeviceDetailRealApi.queryLogsType()
    logTypeOptions.value = extractRows(resp?.result)
      .map((item: { text?: string; label?: string; value?: string }) => ({
        label: item.text || item.label || item.value || '',
        value: String(item.value),
      }))
      .filter((item) => item.label && item.value)
  }
  const filteredRows = computed(() => {
    const q = keyword.value.trim().toLowerCase()
    return rows.value.filter((row) => {
      if (typeFilter.value !== 'all' && row.type !== typeFilter.value) return false
      if (!q) return true
      return [row.typeText, row.message, row.happenedAt].join(' ').toLowerCase().includes(q)
    })
  })
  const totalPages = computed(() => Math.max(1, Math.ceil(filteredRows.value.length / pageSize.value)))
  const pagedRows = computed(() => {
    const start = (currentPage.value - 1) * pageSize.value
    return filteredRows.value.slice(start, start + pageSize.value)
  })
  watch([keyword, typeFilter, pageSize], () => {
    currentPage.value = 1
  })
  watch(
    () => props.device.id,
    () => {
      apiLogs.value = []
      void loadLogs()
      void loadLogTypes()
    },
    { immediate: true },
  )
  watch(totalPages, (nextTotalPages) => {
    if (currentPage.value > nextTotalPages) currentPage.value = nextTotalPages
  })
  function showPaginationTotal(total: number, range: [number, number]) {
    return $t('IotDeviceDetail.logs.paginationTotal', { start: range[0], end: range[1], total })
  }
  function mapApiLog(item: DeviceLogRecord, index: number): LogRow {
    const labels = { defaultType: $t('IotDeviceDetail.logs.defaultType'), empty: '--' }
    const row = toDeviceLogRow(item, index, labels)
    return row
  }

  function mapFallbackLog(log: IotDeviceLog): LogRow {
    const labels = { defaultType: $t('IotDeviceDetail.logs.defaultType'), empty: '--' }
    const row = toFallbackLogRow(log, labels)
    return row
  }

  function openDetail(row: LogRow) {
    detailContent.value = formatDetailContent(row.rawContent || row.message || row.raw)
    detailOpen.value = true
  }
  function formatDetailContent(value: unknown) {
    if (typeof value !== 'string') return JSON.stringify(value, null, 2)
    try {
      return JSON.stringify(JSON.parse(value), null, 2)
    } catch {
      return value
    }
  }
  return {
    $t,
    keyword,
    typeFilter,
    currentPage,
    pageSize,
    detailOpen,
    detailContent,
    antPageSizeOptions,
    rows,
    typeFilterOptions,
    filteredRows,
    pagedRows,
    showPaginationTotal,
    openDetail,
  }
}
