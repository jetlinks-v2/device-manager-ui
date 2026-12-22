import type { DeviceAlarmRecord, DevicePageResponse } from './deviceDetailRecords'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import {
  buildQueryFilter,
  type ConditionFilterField,
  type ConditionFilterTerm,
} from '@jetlinks-web-core/components/ConditionFilter'
import { queryDefaultAlarmLevels } from '@device-manager-ui/views/device/alarm/service'
import type { AlarmLevelOption } from '@device-manager-ui/views/device/alarm/types'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows, formatApiTime } from '../../../../../utils/managementRecords'
import type { IotDevice } from '../../types'

export type IotDeviceAlarmsTabProps = {
  device: IotDevice
}

/**
 * 历史设备页签拥有筛选、记录弹窗和级别，挂载时读取级别，切设备重置查询。
 * 分页请求和旧页隔离归表格，页签无常驻订阅，卸载后丢弃未完成的级别响应。
 */
export function useIotDeviceAlarmsTab(props: Readonly<IotDeviceAlarmsTabProps>) {
  const { t: $t } = useI18n()
  const tableRef = ref()
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const submittedTerms = ref<ConditionFilterTerm[]>([])
  const currentRecord = ref<DeviceAlarmRecord | null>(null)
  const handleOpen = ref(false)
  const logOpen = ref(false)
  const handleMode = ref<'handle' | 'view'>('handle')
  const levelOptions = ref<AlarmLevelOption[]>([])
  const commonFilterFields = ['alarmName', 'triggerDesc', 'actualDesc']
  const stateOptions = computed(() => [
    { label: $t('DeviceAlarm.record.alarming'), value: 'warning' },
    { label: $t('DeviceAlarm.record.handled'), value: 'normal' },
  ])
  const filterFields = computed<ConditionFilterField[]>(() => [
    {
      title: $t('DeviceAlarm.record.alarmTime'),
      dataIndex: 'alarmTime',
      search: { type: 'date' },
    },
    {
      title: $t('DeviceAlarm.record.alarmName'),
      dataIndex: 'alarmName',
      search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] },
    },
    {
      title: $t('DeviceAlarm.record.condition'),
      dataIndex: 'triggerDesc',
      search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] },
    },
    {
      title: $t('DeviceAlarm.record.reason'),
      dataIndex: 'actualDesc',
      search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] },
    },
    {
      title: $t('DeviceAlarm.record.handleTime'),
      dataIndex: 'handleTime',
      search: { type: 'date' },
    },
    {
      title: $t('DeviceAlarm.record.handleType'),
      dataIndex: 'handleType',
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: [
          { label: $t('DeviceAlarm.record.handleTypeUser'), value: 'user' },
          { label: $t('DeviceAlarm.record.handleTypeSystem'), value: 'system' },
        ],
        optionPanel: { multiple: false, showSearch: false },
      },
    },
    {
      title: $t('DeviceAlarm.record.status'),
      dataIndex: 'state',
      search: {
        type: 'select',
        defaultTermType: 'eq',
        options: stateOptions.value,
        optionPanel: { multiple: false, showSearch: false },
      },
    },
  ])
  const columns = computed(() => [
    {
      title: $t('DeviceAlarm.record.alarmTime'),
      dataIndex: 'alarmTime',
      key: 'alarmTime',
      scopedSlots: true,
      width: 180,
    },
    { title: $t('DeviceAlarm.record.duration'), dataIndex: 'duration', key: 'duration', scopedSlots: true, width: 130 },
    {
      title: $t('DeviceAlarm.record.alarmName'),
      dataIndex: 'alarmName',
      key: 'alarmName',
      scopedSlots: true,
      ellipsis: true,
      width: 160,
    },
    { title: $t('DeviceAlarm.record.level'), dataIndex: 'level', key: 'level', scopedSlots: true, width: 110 },
    {
      title: $t('DeviceAlarm.record.condition'),
      dataIndex: 'triggerDesc',
      key: 'triggerDesc',
      scopedSlots: true,
      ellipsis: true,
      width: 180,
    },
    {
      title: $t('DeviceAlarm.record.reason'),
      dataIndex: 'actualDesc',
      key: 'actualDesc',
      scopedSlots: true,
      ellipsis: true,
    },
    {
      title: $t('DeviceAlarm.record.handleTime'),
      dataIndex: 'handleTime',
      key: 'handleTime',
      scopedSlots: true,
      width: 180,
    },
    {
      title: $t('DeviceAlarm.record.handleType'),
      dataIndex: 'handleType',
      key: 'handleType',
      scopedSlots: true,
      width: 130,
    },
    { title: $t('DeviceAlarm.record.status'), dataIndex: 'state', key: 'state', scopedSlots: true, width: 130 },
    {
      title: $t('DeviceAlarm.column.action'),
      dataIndex: 'actions',
      key: 'actions',
      scopedSlots: true,
      fixed: 'right',
      width: 160,
    },
  ])
  const tableParams = computed(() => ({ terms: buildRecordTerms() }))
  let disposed = false
  onBeforeUnmount(() => { disposed = true })
  onMounted(async () => {
    const levels = await queryDefaultAlarmLevels().catch(() => [])
    if (!disposed) levelOptions.value = levels
  })
  watch(() => props.device.id, resetSearch)
  async function queryRecords(params: Record<string, unknown>) {
    if (!props.device.id) return emptyResponse(params)
    const resp: DevicePageResponse<DeviceAlarmRecord> = await iotDeviceDetailRealApi.queryAlarmByDevice(params)
    const result = resp?.result ?? {}
    return {
      ...resp,
      result: {
        ...result,
        data: extractRows(result),
      },
    }
  }
  function handleSearch() {
    // ConditionFilter 的 change 事件已将 like 值转换为 %关键词%；保留原始条件，避免请求前再次包装通配符。
    submittedTerms.value = filterTerms.value
  }
  function resetSearch() {
    filterTerms.value = []
    submittedTerms.value = []
    reloadTable()
  }
  function reloadTable() {
    tableRef.value?.reload?.()
  }
  function buildRecordTerms() {
    const filter = buildQueryFilter(submittedTerms.value, filterFields.value)
    return [
      {
        // 设备告警记录后端按 sourceId + targetType 限定设备范围，保持与标准版设备详情一致。
        terms: [
          { column: 'sourceId', value: props.device.id, termType: 'eq' },
          { column: 'targetType', value: 'device', termType: 'eq' },
        ],
        type: 'and',
      },
      ...(Array.isArray(filter.terms) ? filter.terms : []),
    ]
  }
  function emptyResponse(params: Record<string, unknown>) {
    return {
      success: true,
      result: {
        data: [],
        total: 0,
        pageIndex: Number(params.pageIndex ?? 0),
        pageSize: Number(params.pageSize ?? 10),
      },
    }
  }
  function openHandle(record?: DeviceAlarmRecord | null) {
    currentRecord.value = record ?? null
    handleMode.value = 'handle'
    handleOpen.value = true
  }
  function openView(record: DeviceAlarmRecord) {
    currentRecord.value = record
    handleMode.value = 'view'
    handleOpen.value = true
  }
  function openLog(record: DeviceAlarmRecord) {
    currentRecord.value = record
    logOpen.value = true
  }
  function enumValue(value: unknown) {
    return value && typeof value === 'object'
      ? String((value as { value?: unknown; text?: unknown }).value ?? '')
      : String(value ?? '')
  }
  function enumText(value: unknown, fallback = $t('comm.table.empty-2')) {
    if (value && typeof value === 'object')
      return String(
        (value as { value?: unknown; text?: unknown }).text ??
          (value as { value?: unknown; text?: unknown }).value ??
          fallback,
      )
    return displayText(value || fallback)
  }
  function stateLabel(value: unknown) {
    const text = enumText(value, '')
    if (text) return text
    return enumValue(value) === 'normal' ? $t('DeviceAlarm.record.handled') : $t('DeviceAlarm.record.alarming')
  }
  function levelLabel(value: unknown) {
    const level = Number(enumValue(value))
    const option = levelOptions.value.find((item) => item.value === level)
    return option?.label || enumText(value, $t('comm.table.empty'))
  }
  function displayText(value: unknown, emptyText = $t('comm.table.empty')) {
    return value === undefined || value === null || value === '' ? emptyText : String(value)
  }
  function formatDuration(record: DeviceAlarmRecord) {
    const start = dayjs(record.alarmTime)
    const end = enumValue(record.state) === 'warning' ? dayjs() : dayjs(record.handleTime)
    if (!start.isValid() || !end.isValid()) return $t('comm.table.empty-2')
    const seconds = end.diff(start, 'second')
    if (seconds < 0) return $t('comm.table.empty-2')
    if (seconds < 60) return `${seconds.toFixed(1)} s`
    if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`
    return `${(seconds / 3600).toFixed(1)} h`
  }

  return {
    resetSearch,
    formatApiTime,
    $t,
    tableRef,
    filterTerms,
    currentRecord,
    handleOpen,
    logOpen,
    handleMode,
    commonFilterFields,
    filterFields,
    columns,
    tableParams,
    queryRecords,
    handleSearch,
    reloadTable,
    openHandle,
    openView,
    openLog,
    enumValue,
    enumText,
    stateLabel,
    levelLabel,
    displayText,
    formatDuration,
  }
}
