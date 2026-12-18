import type { DeviceLogRecord, DevicePageResponse } from './deviceDetailRecords'
import { toDeviceLogRow, toFallbackLogRow, type DeviceLogRow } from './deviceLogPresentation'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { logDirectionGroups, type LogDirection } from '../../../deviceLogTypes'
import {
  buildQueryFilter,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows } from '../../../../../utils/managementRecords'
import type { IotDevice, IotDeviceLog } from '../../types'
type LogRow = DeviceLogRow & { direction: 'up' | 'down' }

export type IotDeviceLogsSearchTableTabProps = {
  device: IotDevice
  logs: IotDeviceLog[]
}

/** 管理设备LogsSearchTableTab的响应式展示状态与交互。 */
export function useIotDeviceLogsSearchTableTab(props: Readonly<IotDeviceLogsSearchTableTabProps>) {
  const { t: $t } = useI18n()
  const tableRef = ref()
  const directionGroups = ref(logDirectionGroups([]))
  const logTypeOptions = ref<Array<{ label: string; value: string }>>([])
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const submittedTerms = ref<ConditionFilterTerm[]>([])
  const detailOpen = ref(false)
  const selectedLog = ref<LogRow | null>(null)
  const filterCommonFields = ['typeText', 'direction', 'happenedAt', 'message']
  const filterFields = computed<ConditionFilterField[]>(() => [
    {
      title: $t('IotDeviceDetail.logs.column.type'),
      dataIndex: 'type',
      search: {
        type: 'select',
        options: logTypeOptions.value,
      },
    },
    {
      title: $t('IotDeviceDetail.logs.column.direction'),
      dataIndex: 'direction',
      search: {
        type: 'select',
        options: [
          { label: $t('IotDeviceDetail.logs.direction.up'), value: 'up' },
          { label: $t('IotDeviceDetail.logs.direction.down'), value: 'down' },
        ],
        handleParamsItem: (term) => ({
          ...term,
          column: 'type',
          termType: 'in',
          value: directionGroups.value[term.value as LogDirection] ?? [],
        }),
      },
    },
    { title: $t('IotDeviceDetail.logs.column.time'), dataIndex: 'timestamp', search: { type: 'date' } },
    {
      title: $t('IotDeviceDetail.logs.column.content'),
      dataIndex: 'content',
      search: { type: 'string', termTypeOptions: ['like', 'eq'] },
    },
  ])
  const columns = computed(() => [
    { title: $t('IotDeviceDetail.logs.column.type'), dataIndex: 'type', key: 'type', scopedSlots: true, width: 160 },
    {
      title: $t('IotDeviceDetail.logs.column.direction'),
      dataIndex: 'direction',
      key: 'direction',
      scopedSlots: true,
      width: 100,
    },
    { title: $t('IotDeviceDetail.logs.column.time'), dataIndex: 'time', key: 'time', scopedSlots: true, width: 180 },
    { title: $t('IotDeviceDetail.logs.column.content'), dataIndex: 'content', key: 'content', scopedSlots: true },
    {
      title: $t('IotDeviceDetail.common.action'),
      dataIndex: 'action',
      key: 'action',
      scopedSlots: true,
      width: 90,
      align: 'center',
    },
  ])
  const tableParams = computed(() => ({
    terms: buildQueryTerms(),
  }))
  onMounted(() => {
    void loadLogTypes()
  })
  watch(
    () => props.device.id,
    () => {
      filterTerms.value = []
      submittedTerms.value = []
      tableRef.value?.reload?.()
    },
    { immediate: true },
  )
  async function loadLogTypes() {
    const resp: DevicePageResponse<DeviceLogRecord> = await iotDeviceDetailRealApi.queryLogsType()
    const items = extractRows(resp?.result ?? resp)
    directionGroups.value = logDirectionGroups(items)
    logTypeOptions.value = items
      .map((item: { text?: string; label?: string; value?: string }) => ({
        label: item.text || item.label || item.value || '',
        value: String(item.value),
      }))
      .filter((item) => item.label && item.value)
  }
  async function queryLogs(params: Record<string, unknown>) {
    if (!props.device.id) return fallbackLogResponse(params)
    const resp: any = await iotDeviceDetailRealApi.queryLog(props.device.id, params)
    const result = resp?.result ?? {}
    return {
      ...resp,
      result: {
        ...result,
        data: extractRows<DeviceLogRecord>(result).map(mapApiLog),
      },
    }
  }
  function fallbackLogResponse(params: Record<string, unknown>) {
    const pageIndex = Number(params.pageIndex ?? 0)
    const pageSize = Number(params.pageSize ?? 12)
    const rows = props.logs.map(mapFallbackLog)
    return {
      success: true,
      result: {
        data: rows.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize),
        pageIndex,
        pageSize,
        total: rows.length,
      },
    }
  }
  function handleSearch(payload?: { terms?: ConditionFilterTerm[] }) {
    submittedTerms.value = payload?.terms ?? filterTerms.value
    tableRef.value?.reload?.()
  }
  function buildQueryTerms() {
    return buildQueryFilter(submittedTerms.value, filterFields.value).terms ?? []
  }
  function mapApiLog(item: DeviceLogRecord, index: number): LogRow {
    const labels = { defaultType: $t('IotDeviceDetail.logs.defaultType'), empty: $t('comm.table.empty-2') }
    const row = toDeviceLogRow(item, index, labels)
    return { ...row, direction: inferDirection(row.type, row.typeText, row.message) }
  }

  function mapFallbackLog(log: IotDeviceLog): LogRow {
    const labels = { defaultType: $t('IotDeviceDetail.logs.defaultType'), empty: $t('comm.table.empty-2') }
    const row = toFallbackLogRow(log, labels)
    return { ...row, direction: inferDirection(row.type, row.typeText, row.message) }
  }

  function inferDirection(type = '', typeText = '', content = ''): LogDirection {
    if (directionGroups.value.down.includes(type)) return 'down'
    if (directionGroups.value.up.includes(type)) return 'up'
    // Keep the existing content-based fallback for local or unknown log rows.
    return /下发|调用|WRITE|INVOKE|down/i.test(`${typeText} ${content}`) ? 'down' : 'up'
  }
  function openDetail(row: LogRow) {
    selectedLog.value = row
    detailOpen.value = true
  }
  return {
    $t,
    tableRef,
    filterTerms,
    detailOpen,
    selectedLog,
    filterCommonFields,
    filterFields,
    columns,
    tableParams,
    queryLogs,
    handleSearch,
    openDetail,
  }
}
