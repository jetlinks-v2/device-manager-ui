import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { DeviceAlarmRecord, DevicePageResponse } from './deviceDetailRecords'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows, formatApiTime } from '../../../../../utils/managementRecords'

export type IotDeviceAlarmLogDrawerProps = {
  open: boolean
  record?: DeviceAlarmRecord | null
}
export type IotDeviceAlarmLogDrawerEvents = {
  (event: 'update:open', value: boolean): void
  (event: 'handle', record?: DeviceAlarmRecord | null): void
}

/** 管理设备AlarmLogDrawer的响应式展示状态与交互。 */
export function useIotDeviceAlarmLogDrawer(
  props: Readonly<IotDeviceAlarmLogDrawerProps>,
  emit: IotDeviceAlarmLogDrawerEvents,
) {
  const { t: $t } = useI18n()
  const request = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const { loading, error } = request
  const rows = ref<DeviceAlarmRecord[]>([])
  const detailOpen = ref(false)
  const currentLog = ref<DeviceAlarmRecord | null>(null)
  const stateValue = computed(() => enumValue(props.record?.state))
  const columns = computed(() => [
    { title: $t('DeviceAlarm.record.alarmTime'), dataIndex: 'alarmTime', key: 'alarmTime', width: 180 },
    { title: $t('DeviceAlarm.record.condition'), dataIndex: 'triggerDesc', key: 'triggerDesc', ellipsis: true },
    { title: $t('DeviceAlarm.record.sourceDevice'), dataIndex: 'sourceName', key: 'sourceName', width: 220 },
    { title: $t('DeviceAlarm.record.reason'), dataIndex: 'actualDesc', key: 'actualDesc', ellipsis: true },
    { title: $t('DeviceAlarm.column.action'), dataIndex: 'actions', key: 'actions', width: 80 },
  ])
  const parsedAlarmInfo = computed(() => parseAlarmInfo(currentLog.value?.alarmInfo))
  watch(
    () => [props.open, props.record?.id] as const,
    ([open]) => {
      request.invalidate()
      rows.value = []
      currentLog.value = null
      detailOpen.value = false
      if (open) void loadRows()
    },
    { immediate: true },
  )
  async function loadRows() {
    const recordId = String(props.record?.id ?? '')
    if (!recordId) {
      rows.value = []
      return
    }
    await request.run<DevicePageResponse<DeviceAlarmRecord>>(
      () =>
        iotDeviceDetailRealApi.queryAlarmRecordLogs(recordId, {
          pageIndex: 0,
          pageSize: 50,
          sorts: [{ name: 'alarmTime', order: 'desc' }],
        }),
      (response) => {
        rows.value = extractRows<DeviceAlarmRecord>(response?.result)
      },
    )
  }

  function openDetail(row: DeviceAlarmRecord) {
    currentLog.value = row
    detailOpen.value = true
  }
  function parseAlarmInfo(
    value: unknown,
  ): { isJson: true; value: object | string | number | boolean | undefined } | { isJson: false; value: string } {
    if (value && typeof value === 'object') return { isJson: true, value }
    const text = displayText(value)
    if (text === '--') return { isJson: false, value: text }
    try {
      const parsed: unknown = JSON.parse(text)
      return {
        isJson: true,
        value:
          parsed !== null &&
          (typeof parsed === 'object' ||
            typeof parsed === 'string' ||
            typeof parsed === 'number' ||
            typeof parsed === 'boolean')
            ? parsed
            : undefined,
      }
    } catch {
      return { isJson: false, value: text }
    }
  }
  function enumValue(value: unknown) {
    if (value && typeof value === 'object') return String((value as { value?: unknown; text?: unknown }).value ?? '')
    return String(value ?? '')
  }
  function enumText(value: unknown, fallback = '--') {
    if (value && typeof value === 'object')
      return String(
        (value as { value?: unknown; text?: unknown }).text ??
          (value as { value?: unknown; text?: unknown }).value ??
          fallback,
      )
    return String(value || fallback)
  }
  function displayText(value: unknown) {
    return value === undefined || value === null || value === '' ? '--' : String(value)
  }
  return {
    error,
    formatApiTime,
    $t,
    loading,
    rows,
    detailOpen,
    currentLog,
    stateValue,
    columns,
    parsedAlarmInfo,
    openDetail,
    enumText,
    displayText,
  }
}
