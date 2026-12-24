import { computed, onScopeDispose, reactive, ref, watch, type ExtractPropTypes, type SetupContext } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { useAuthStore } from '@jetlinks-web-core/store'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import { queryTaskPaginateNot, deleteTask } from '../../../../api/firmware'
import { isFirmwareApiSuccess, resolveFirmwareStatusTone } from '../firmwareShared'
import type { FirmwareTaskRecord, FirmwareTaskState, FirmwareQuery } from './firmwareTaskTypes'

export const FirmwareTasksProps = {
  firmwareId: { type: String, default: '' },
  productId: { type: String, default: '' },
  showPosition: String,
  deviceId: String,
  type: { type: String, default: 'product' },
} as const
export type FirmwareTasksProps = ExtractPropTypes<typeof FirmwareTasksProps>
export type FirmwareTasksEvents = ['closeDrawer']

/** 固件任务列表固定固件范围，搜索与刷新共用读取代次，任务操作后只刷新当前列表。 */
export function useFirmwareTasks(props: Readonly<FirmwareTasksProps>, _emit: SetupContext<FirmwareTasksEvents>['emit']) {
  const { t: $t } = useI18n()
  const authStore = useAuthStore()
  const searchItem = reactive({ name: '', state: 'all' })

  // 后端任务级状态枚举使用 successful，明细统计使用 success，保持与后端契约一致。
  const stateOptions = computed(() => [
    { label: $t('Firmware.task.state.all'), value: 'all' },
    { label: $t('Detail.index.805835-21'), value: 'waiting' },
    { label: $t('Firmware.task.state.success'), value: 'successful' },
    { label: $t('Firmware.task.state.processing'), value: 'processing' },
    { label: $t('Firmware.task.state.canceled'), value: 'canceled' },
  ])

  const colorMap: Record<FirmwareTaskState, string> = {
    waiting: 'primary',
    processing: 'warning',
    failed: 'error',
    success: 'success',
    canceled: 'default',
  }

  const iconMap: Record<FirmwareTaskState, string> = {
    processing: 'ClockCircleFilled',
    success: 'CheckCircleFilled',
    canceled: 'PauseCircleFilled',
    waiting: 'icon-paiduizhong',
    failed: 'InfoCircleFilled',
  }

  const taskState = computed(() => [
    { label: $t('Detail.index.805835-20'), value: 'canceled' as const },
    { label: $t('Detail.index.805835-17'), value: 'success' as const },
    { label: $t('Detail.index.805835-18'), value: 'failed' as const },
    { label: $t('Detail.index.805835-19'), value: 'processing' as const },
    { label: $t('Detail.index.805835-21'), value: 'waiting' as const },
  ])

  function options(value: FirmwareTaskRecord) {
    return taskState.value
      .filter((item) => Boolean(value[item.value]))
      .map((item) => ({
        label: item.label,
        type: item.value,
        value: value[item.value],
        icon: iconMap[item.value],
        per: (value.total || 0) > 0 ? (Number(value[item.value] || 0) / value.total!) * 100 : 0,
        bgc: colorMap[item.value],
        color: colorMap[item.value],
      }))
  }

  const taskList = ref<FirmwareTaskRecord[]>([])
  const params = ref<FirmwareQuery>({})
  const visible = ref(false)
  const detailVisible = ref(false)
  const current = ref<FirmwareTaskRecord>({})
  const currentTask = ref<FirmwareTaskRecord>({})
  const loading = ref(false)
  const failed = ref(false)
  const deletingTaskId = ref<string>()
  let generation = 0
  let disposed = false

  async function queryTaskList() {
    const id = props.firmwareId
    const currentGen = ++generation
    if (!id) {
      taskList.value = []
      loading.value = false
      failed.value = false
      return
    }
    loading.value = true
    failed.value = false
    try {
      const response = (await queryTaskPaginateNot({
        paging: false,
        sorts: [{ name: 'createTime', order: 'desc' }],
        terms: [{ terms: [{ column: 'firmwareId', value: id }] }, ...(params.value.terms || [])],
      })) as { status?: number; success?: boolean; result?: FirmwareTaskRecord[] }
      if (disposed || currentGen !== generation) return
      if (!isFirmwareApiSuccess(response)) throw new Error('firmware-tasks')
      const rows: FirmwareTaskRecord[] = Array.isArray(response.result) ? response.result : []
      taskList.value = props.deviceId
        ? rows.filter((task) => !task.deviceId || task.deviceId.includes(props.deviceId!))
        : rows
      if (currentTask.value.id) {
        currentTask.value = taskList.value.find((task) => task.id === currentTask.value.id) || {}
      }
    } catch {
      if (!disposed && currentGen === generation) failed.value = true
    } finally {
      if (!disposed && currentGen === generation) loading.value = false
    }
  }

  function handleSearch() {
    const terms: NonNullable<FirmwareQuery['terms']> = []
    if (searchItem.state !== 'all') terms.push({ column: 'state', value: searchItem.state, type: 'and' })
    if (searchItem.name) terms.push({ column: 'name', value: `%${searchItem.name}%`, termType: 'like' })
    params.value = { terms: terms.length ? [{ terms, type: 'and' }] : undefined }
    void queryTaskList()
  }

  function handleAdd() {
    visible.value = true
    current.value = {}
  }

  function saveChange(saved: boolean) {
    visible.value = false
    current.value = {}
    if (saved) {
      onlyMessage($t('Task.index.219743-10'), 'success')
      void queryTaskList()
    }
  }

  function taskDetail(task: FirmwareTaskRecord) {
    currentTask.value = task
    detailVisible.value = true
  }

  async function handleDeleteTask(id: string | undefined) {
    if (!id || deletingTaskId.value) return
    if (!authStore.hasPermission('device/Firmware:update')) {
      onlyMessage($t('Firmware.common.noPermission'), 'error')
      return
    }
    deletingTaskId.value = id
    try {
      const response = (await deleteTask(id)) as { status?: number; success?: boolean; message?: string }
      if (disposed) return
      if (isFirmwareApiSuccess(response)) {
        if (currentTask.value.id === id) {
          detailVisible.value = false
          currentTask.value = {}
        }
        onlyMessage($t('Task.index.219743-10'), 'success')
        await queryTaskList()
      } else {
        onlyMessage(response?.message || $t('Save.index.912481-23'), 'error')
      }
    } catch (error) {
      if (!disposed) {
        const message = error instanceof Error ? error.message : ''
        onlyMessage(message || $t('Save.index.912481-23'), 'error')
      }
    } finally {
      if (!disposed) deletingTaskId.value = undefined
    }
  }

  function closeDetail() {
    detailVisible.value = false
    void queryTaskList()
  }

  function formatTime(value?: number | string) {
    if (!value) return '--'
    const parsed = dayjs(value)
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : '--'
  }

  watch(() => [props.firmwareId, props.deviceId], () => {
    void queryTaskList()
  }, { immediate: true })

  onScopeDispose(() => {
    disposed = true
    generation++
  })

  const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
  return {
    $t,
    searchItem,
    stateOptions,
    colorMap,
    taskState,
    options,
    taskList,
    params,
    visible,
    detailVisible,
    current,
    currentTask,
    queryTaskList,
    handleSearch,
    handleAdd,
    saveChange,
    taskDetail,
    handleDeleteTask,
    closeDetail,
    formatTime,
    resolveFirmwareStatusTone,
    DefineEmptyCreate,
    EmptyCreateButton,
    loading,
    failed,
  }
}
