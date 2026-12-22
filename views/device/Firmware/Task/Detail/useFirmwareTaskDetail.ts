import { computed, onScopeDispose, ref, watch, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import { historyPaginateNot, startTask, startOneTask, stopOneTask, deleteHistory } from '../../../../../api/firmware'
import dayjs from 'dayjs'
import { onlyMessage } from '@jetlinks-web/utils'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import type { FirmwareTaskRecord, FirmwareTaskState, FirmwareTaskHistory } from '../firmwareTaskTypes'
export const FirmwareTaskDetailProps = { data: { type: Object as PropType<FirmwareTaskRecord>, default: () => ({}) }, deviceId: String, taskState: { type: Array as PropType<{ label: string; value: FirmwareTaskState }[]>, default: () => [] }, types: { type: String, default: 'product' } } as const
export type FirmwareTaskDetailProps = ExtractPropTypes<typeof FirmwareTaskDetailProps>
export type FirmwareTaskDetailEvents = ['closeDetail', 'refresh', 'delete']

/** 固件执行记录按当前任务读取，重试和启停共用动作锁，空任务不发起无范围查询。 */
export function useFirmwareTaskDetail(props: Readonly<FirmwareTaskDetailProps>, emit: SetupContext<FirmwareTaskDetailEvents>['emit']) {
  const { t: $t } = useI18n(), { token } = theme.useToken()
  const columns = computed(() => {
    const arr = [
      {
        title: $t('Status.DiagnosticAdvice.980298-4'),
        dataIndex: 'deviceId',
        key: 'deviceId',
        ellipsis: true,
        width: 150
      },
      {
        title: $t('Detail.index.805835-10'),
        dataIndex: 'deviceName',
        key: 'deviceName'
      },
      {
        title: $t('Detail.index.805835-11'),
        dataIndex: 'productName',
        key: 'productName'
      },
      {
        title: $t('Task.index.219743-4'),
        key: 'responseTimeoutSeconds',
        dataIndex: 'responseTimeoutSeconds'
      },
      {
        title: $t('Task.index.219743-5'),
        key: 'timeoutSeconds',
        dataIndex: 'timeoutSeconds'
      },
      {
        title: $t('Detail.index.805835-13'),
        key: 'completeTime',
        dataIndex: 'completeTime'
      },
      {
        title: $t('Detail.index.805835-14'),
        key: 'version',
        dataIndex: 'version',
        width: 100
      },
      {
        title: $t('Detail.index.805835-15'),
        dataIndex: 'state',
        width: 300,
        key: 'state'
      },
      {
        title: $t('Product.index.660348-11'),
        key: 'action',
        dataIndex: 'action'
      }
    ]
    if (props.data.mode?.value === 'pull') {
      arr.splice(3, 1)
    }
    return arr
  })
  const historyList = ref<FirmwareTaskHistory[]>([]), loading = ref(false), failed = ref(false), busy = ref(false)
  let generation = 0, disposed = false
  const colorMap = computed<Record<string, string>>(() => ({ waiting: token.value.colorPrimary, processing: token.value.colorWarning, failed: token.value.colorError, success: token.value.colorSuccess }))
  const iconMap: Record<string, string> = { processing: 'ClockCircleFilled', success: 'CheckCircleFilled', canceled: 'PauseCircleFilled', waiting: 'icon-paiduizhong', failed: 'InfoCircleFilled' }
  function rowClassName(record: Partial<FirmwareTaskHistory>) { return record.deviceId === props.deviceId ? 'heightLightRow' : '' }
  const progressStyles = computed(() => {
    const total = props.data.total || 0
    const values = [{ count: props.data.waiting || 0, color: token.value.colorPrimary }, { count: props.data.success || 0, color: token.value.colorSuccess }, { count: props.data.failed || 0, color: token.value.colorError }, { count: props.data.processing || 0, color: token.value.colorWarning }]
    let cumulative = 0
    const gradient = values.map(value => { cumulative += total ? value.count / total * 100 : 0; return `${value.color} 0, ${value.color} ${cumulative}%,` }).join('')
    return { 'background-image': `linear-gradient(270deg,${gradient}#EFF0F1 0, #EFF0F1 100%)` }
  })
  async function queryHistoryList() {
    const id = props.data.id, current = ++generation
    if (!id) { historyList.value = []; return }
    loading.value = true; failed.value = false
    try {
      const response = await historyPaginateNot({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }, { name: 'upgradeTime', order: 'desc' }, { name: 'id', order: 'desc' }], terms: [
        { terms: [{ column: 'taskId', value: id }] }, ...(props.deviceId ? [{ terms: [{ column: 'deviceId', value: props.deviceId }] }] : []),
      ] })
      if (disposed || current !== generation) return
      if (response.status !== 200) throw new Error('firmware-history')
      historyList.value = response.result || []
    } catch { if (!disposed && current === generation) failed.value = true }
    finally { if (!disposed && current === generation) loading.value = false }
  }
  async function refreshState() { emit('refresh'); await queryHistoryList(); if (!disposed) onlyMessage($t('Detail.index.805835-16')) }
  async function perform(request: () => Promise<{ success: boolean }>) {
    if (busy.value || !props.data.id) return
    const id = props.data.id
    busy.value = true
    try {
      const response = await request()
      if (disposed || id !== props.data.id) return
      if (!response.success) throw new Error('firmware-operation')
      onlyMessage($t('Detail.index.805835-16'), 'success'); await queryHistoryList(); emit('refresh')
    } catch { if (!disposed && id === props.data.id) failed.value = true }
    finally { if (!disposed) busy.value = false }
  }
  const startAll = () => perform(() => startTask(props.data.id!, ['canceled']))
  const batchRetry = () => perform(() => startTask(props.data.id!, ['failed']))
  const stopAll = () => perform(() => stopOneTask(historyList.value.filter(row => row.state?.value === 'waiting').map(row => row.id)))
  const startUpgrades = (id?: string) => id ? perform(() => startOneTask([id])) : undefined
  const stopUpgrades = (id?: string) => id ? perform(() => stopOneTask([id])) : undefined
  async function deleteUpgrades(id?: string) {
    if (!id) return
    if (historyList.value.length === 1) { emit('delete', props.data.id); return }
    return perform(() => deleteHistory(id))
  }
  watch(() => [props.data.id, props.deviceId], () => { void queryHistoryList() }, { immediate: true })
  onScopeDispose(() => { disposed = true; generation++ })
  return { dayjs, $t, columns, historyList, rowClassName, colorMap, iconMap, progressStyles, refreshState, startAll, batchRetry, stopAll, startUpgrades, stopUpgrades, deleteUpgrades, loading, failed, busy }
}
