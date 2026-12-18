import { computed, onScopeDispose, ref, watch, type ExtractPropTypes } from 'vue'
import { queryLogList } from '@device-manager-ui/api/rule-engine/log'
import dayjs from 'dayjs'
import { useMenuStore } from '@jetlinks-web-core/store'
import { useI18n } from 'vue-i18n'
interface AlarmLogRow extends Record<string, unknown> { id?: string; alarmTime?: number | string; triggerDesc?: string; sourceName?: string; actualDesc?: string }
export const DeviceAlarmRecordLogsProps = { currentId: { type: String, default: '' }, configId: { type: String, default: '' }, goal: { type: String, default: '' } } as const
export type DeviceAlarmRecordLogsProps = ExtractPropTypes<typeof DeviceAlarmRecordLogsProps>

/** 当前告警最多展示50条触发记录，保留更多入口并拒绝旧告警的迟到响应。 */
export function useDeviceAlarmRecordLogs(props: Readonly<DeviceAlarmRecordLogsProps>) {
  const { t: $t } = useI18n(), menuStory = useMenuStore()
  const exceed = ref(false), visibleDetail = ref(false), dataSource = ref<AlarmLogRow[]>([]), current = ref<AlarmLogRow>({})
  const loading = ref(false), failed = ref(false)
  let version = 0, disposed = false
  const columns = computed(() => [
    { title: $t('components.Log.809848-3'), dataIndex: 'alarmTime', key: 'alarmTime' },
    { title: $t('components.Log.809848-4'), dataIndex: 'triggerDesc', key: 'triggerDesc' },
    ...(props.goal === 'product' ? [{ title: $t('components.Log.809848-5'), dataIndex: 'sourceName', key: 'sourceName' }] : []),
    { title: $t('components.Log.809848-6'), dataIndex: 'actualDesc', key: 'actualDesc' },
    { title: $t('components.Log.809848-7'), dataIndex: 'action', key: 'action', width: 100 },
  ])
  async function queryData() {
    const id = props.currentId, generation = ++version
    dataSource.value = []; exceed.value = false; loading.value = false
    if (!id) return
    loading.value = true; failed.value = false
    try {
      const response = await queryLogList(id, { pageIndex: 0, pageSize: 51, sorts: [{ name: 'alarmTime', order: 'desc' }] })
      if (disposed || generation !== version) return
      if (!response.success) throw new Error('alarm-logs')
      const rows: AlarmLogRow[] = response.result?.data || []
      exceed.value = rows.length > 50; dataSource.value = rows.slice(0, 50)
    } catch { if (!disposed && generation === version) failed.value = true }
    finally { if (!disposed && generation === version) loading.value = false }
  }
  function gotoDevice(id: string) { menuStory.jumpPage('device/Instance/Detail', { params: { id, tab: 'Running' } }) }
  function showDetail(row: AlarmLogRow) { visibleDetail.value = true; current.value = row }
  function close() { visibleDetail.value = false }
  function gotoAlarmLog() { menuStory.jumpPage('rule-engine/Alarm/Log/Detail', { params: { id: props.currentId } }) }
  watch(() => props.currentId, () => { void queryData() }, { immediate: true })
  onScopeDispose(() => { disposed = true; version++ })
  return { dayjs, $t, exceed, visibleDetail, dataSource, current, columns, gotoDevice, showDetail, close, gotoAlarmLog, loading, failed, queryData }
}
