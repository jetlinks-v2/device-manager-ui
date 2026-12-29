import { computed, onScopeDispose, ref, watch, type ExtractPropTypes, type PropType, type SetupContext } from 'vue'
import dayjs from 'dayjs'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { useAuthStore } from '@jetlinks-web-core/store'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { historyPaginateNot, startTask, startOneTask, stopOneTask, deleteHistory } from '../../../../../api/firmware'
import { isFirmwareApiSuccess, resolveFirmwareStatusTone } from '../../firmwareShared'
import type { FirmwareTaskRecord, FirmwareTaskState, FirmwareTaskHistory } from '../firmwareTaskTypes'

export const FirmwareTaskDetailProps = {
  data: { type: Object as PropType<FirmwareTaskRecord>, default: () => ({}) },
  deviceId: String,
  taskState: { type: Array as PropType<{ label: string; value: FirmwareTaskState }[]>, default: () => [] },
  types: { type: String, default: 'product' },
} as const
export type FirmwareTaskDetailProps = ExtractPropTypes<typeof FirmwareTaskDetailProps>
export type FirmwareTaskDetailEvents = ['closeDetail', 'refresh', 'delete']

/** 固件执行记录按当前任务读取，重试和启停共用动作锁，空任务不发起无范围查询。 */
export function useFirmwareTaskDetail(props: Readonly<FirmwareTaskDetailProps>, emit: SetupContext<FirmwareTaskDetailEvents>['emit']) {
  const { t: $t } = useI18n()
  const authStore = useAuthStore()
  const { token } = theme.useToken()

  const columns = computed(() => {
    const arr = [
      { title: $t('Status.DiagnosticAdvice.980298-4'), dataIndex: 'deviceId', key: 'deviceId', ellipsis: true, width: 150 },
      { title: $t('Detail.index.805835-10'), dataIndex: 'deviceName', key: 'deviceName', width: 150, ellipsis: true },
      { title: $t('Detail.index.805835-11'), dataIndex: 'productName', key: 'productName', width: 150, ellipsis: true },
      { title: $t('Task.index.219743-4'), key: 'responseTimeoutSeconds', dataIndex: 'responseTimeoutSeconds', width: 110 },
      { title: $t('Task.index.219743-5'), key: 'timeoutSeconds', dataIndex: 'timeoutSeconds', width: 110 },
      { title: $t('Detail.index.805835-13'), key: 'completeTime', dataIndex: 'completeTime', width: 170 },
      { title: $t('Detail.index.805835-14'), key: 'version', dataIndex: 'version', width: 100 },
      { title: $t('Detail.index.805835-15'), dataIndex: 'state', width: 240, key: 'state' },
      { title: $t('Product.index.660348-11'), key: 'action', dataIndex: 'action', width: 110, fixed: 'right' as const },
    ]
    if (props.data.mode?.value === 'pull') {
      arr.splice(3, 1)
    }
    return arr
  })

  const historyList = ref<FirmwareTaskHistory[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const busy = ref(false)
  let generation = 0
  let operationGeneration = 0
  let disposed = false

  const colorMap = computed<Record<string, string>>(() => ({
    waiting: token.value.colorPrimary,
    processing: token.value.colorWarning,
    failed: token.value.colorError,
    success: token.value.colorSuccess,
    successful: token.value.colorSuccess,
  }))

  const iconMap: Record<string, string> = {
    processing: 'ClockCircleFilled',
    success: 'CheckCircleFilled',
    canceled: 'PauseCircleFilled',
    waiting: 'icon-paiduizhong',
    failed: 'InfoCircleFilled',
  }

  function rowClassName(record: Partial<FirmwareTaskHistory>) {
    return props.deviceId && record.deviceId === props.deviceId ? 'heightLightRow' : ''
  }

  const progressStyles = computed(() => {
    const total = props.data.total || 0
    const values = [
      { count: props.data.waiting || 0, color: token.value.colorPrimary },
      { count: props.data.success || 0, color: token.value.colorSuccess },
      { count: props.data.failed || 0, color: token.value.colorError },
      { count: props.data.processing || 0, color: token.value.colorWarning },
    ]
    let cumulative = 0
    const gradient = values
      .map((value) => {
        cumulative += total ? (value.count / total) * 100 : 0
        return `${value.color} 0, ${value.color} ${cumulative}%,`
      })
      .join('')
    return {
      'background-image': `linear-gradient(270deg,${gradient}var(--line) 0, var(--line) 100%)`,
    }
  })

  async function queryHistoryList(): Promise<boolean> {
    const id = props.data.id
    const current = ++generation
    if (!id) {
      historyList.value = []
      loading.value = false
      failed.value = false
      return true
    }
    loading.value = true
    failed.value = false
    try {
      const response = (await historyPaginateNot({
        paging: false,
        sorts: [
          { name: 'createTime', order: 'desc' },
          { name: 'upgradeTime', order: 'desc' },
          { name: 'id', order: 'desc' },
        ],
        terms: [
          { terms: [{ column: 'taskId', value: id }] },
          ...(props.deviceId ? [{ terms: [{ column: 'deviceId', value: props.deviceId }] }] : []),
        ],
      })) as { status?: number; success?: boolean; result?: FirmwareTaskHistory[] }
      if (disposed || current !== generation) return false
      if (!isFirmwareApiSuccess(response)) throw new Error('firmware-history')
      historyList.value = Array.isArray(response.result) ? response.result : []
      return true
    } catch {
      if (!disposed && current === generation) failed.value = true
      return false
    } finally {
      if (!disposed && current === generation) loading.value = false
    }
  }

  async function refreshState() {
    emit('refresh')
    const ok = await queryHistoryList()
    if (!disposed && ok) {
      onlyMessage($t('Detail.index.805835-16'), 'success')
    }
  }

  async function perform(request: () => Promise<{ status?: number; success?: boolean; message?: string }>) {
    if (busy.value || !props.data.id) return
    if (!authStore.hasPermission('device/Firmware:update')) {
      onlyMessage($t('Firmware.common.noPermission'), 'error')
      return
    }
    const current = ++operationGeneration
    const isCurrent = () => !disposed && current === operationGeneration
    busy.value = true
    try {
      const response = await request()
      if (!isCurrent()) return
      if (!isFirmwareApiSuccess(response)) {
        throw new Error(response?.message || 'firmware-operation')
      }
      onlyMessage($t('Detail.index.805835-16'), 'success')
      await queryHistoryList()
      if (isCurrent()) emit('refresh')
    } catch (error) {
      if (isCurrent()) {
        failed.value = true
        const message = error instanceof Error && error.message !== 'firmware-operation' ? error.message : ''
        if (message) onlyMessage(message, 'error')
      }
    } finally {
      if (isCurrent()) busy.value = false
    }
  }

  const startAll = () => perform(() => startTask(props.data.id!, ['canceled']))
  const batchRetry = () => perform(() => startTask(props.data.id!, ['failed']))
  const stopAll = () => perform(() => stopOneTask(historyList.value.filter((row) => row.state?.value === 'waiting').map((row) => row.id)))
  const startUpgrades = (id?: string) => (id ? perform(() => startOneTask([id])) : undefined)
  const stopUpgrades = (id?: string) => (id ? perform(() => stopOneTask([id])) : undefined)

  async function deleteUpgrades(id?: string) {
    if (!id || busy.value || !props.data.id) return
    if (!authStore.hasPermission('device/Firmware:update')) {
      onlyMessage($t('Firmware.common.noPermission'), 'error')
      return
    }
    // 设备详情只查询当前设备的记录，单行不能证明整个升级任务只剩一条。
    const unfiltered = !props.deviceId && props.types !== 'device'
    if (unfiltered && historyList.value.length === 1 && (props.data.total == null || props.data.total <= 1)) {
      emit('delete', props.data.id)
      return
    }
    return perform(() => deleteHistory(id))
  }

  function formatTime(value?: number | string) {
    if (!value) return '--'
    const parsed = dayjs(value)
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : '--'
  }

  watch([() => props.data.id, () => props.deviceId], () => {
    operationGeneration++
    busy.value = false
    failed.value = false
    historyList.value = []
    void queryHistoryList()
  }, { immediate: true })

  onScopeDispose(() => {
    disposed = true
    generation++
  })

  return {
    $t,
    columns,
    historyList,
    rowClassName,
    colorMap,
    iconMap,
    progressStyles,
    queryHistoryList,
    refreshState,
    startAll,
    batchRetry,
    stopAll,
    startUpgrades,
    stopUpgrades,
    deleteUpgrades,
    formatTime,
    resolveFirmwareStatusTone,
    loading,
    failed,
    busy,
  }
}
