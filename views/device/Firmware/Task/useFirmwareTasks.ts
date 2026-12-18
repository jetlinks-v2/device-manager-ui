import { computed, onScopeDispose, reactive, ref, watch, type ExtractPropTypes, type SetupContext } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { queryTaskPaginateNot, deleteTask } from '../../../../api/firmware'
import { onlyMessage } from '@jetlinks-web-core/utils/comm'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import type { FirmwareTaskRecord, FirmwareTaskState, FirmwareQuery } from './firmwareTaskTypes'
export const FirmwareTasksProps = { firmwareId: { type: String, default: '' }, productId: { type: String, default: '' }, showPosition: String, deviceId: String, type: { type: String, default: 'product' } } as const
export type FirmwareTasksProps = ExtractPropTypes<typeof FirmwareTasksProps>
export type FirmwareTasksEvents = ['closeDrawer']

/** 固件任务列表固定固件范围，搜索与刷新共用读取代次，任务操作后只刷新当前列表。 */
export function useFirmwareTasks(props: Readonly<FirmwareTasksProps>, _emit: SetupContext<FirmwareTasksEvents>['emit']) {
  const { t: $t } = useI18n(), searchItem = reactive({ name: '', state: 'all' })
  const stateOptions = computed(() => [{ label: $t('log.index.741299-3'), value: 'all' }, { label: $t('log.index.741299-7'), value: 'waiting' }, { label: $t('log.index.741299-4'), value: 'successful' }, { label: $t('log.index.741299-5'), value: 'processing' }, { label: $t('log.index.741299-6'), value: 'canceled' }])
  const colorMap: Partial<Record<FirmwareTaskState, string>> = { waiting: 'primary', processing: 'warning', failed: 'error', success: 'success' }
  const iconMap: Record<FirmwareTaskState, string> = { processing: 'ClockCircleFilled', success: 'CheckCircleFilled', canceled: 'PauseCircleFilled', waiting: 'icon-paiduizhong', failed: 'InfoCircleFilled' }
  const taskState = computed(() => [
    { label: $t('Detail.index.805835-20'), value: 'canceled' as const }, { label: $t('Detail.index.805835-17'), value: 'success' as const },
    { label: $t('Detail.index.805835-18'), value: 'failed' as const }, { label: $t('Detail.index.805835-19'), value: 'processing' as const }, { label: $t('Detail.index.805835-21'), value: 'waiting' as const },
  ])
  function options(value: FirmwareTaskRecord) { return taskState.value.filter(item => value[item.value]).map(item => ({ label: item.label, type: item.value, value: value[item.value], icon: iconMap[item.value], per: (value.total || 0) > 0 ? Number(value[item.value] || 0) / value.total! * 100 : 0, bgc: colorMap[item.value], color: colorMap[item.value] })) }
  const taskList = ref<FirmwareTaskRecord[]>([]), params = ref<FirmwareQuery>({}), visible = ref(false), detailVisible = ref(false), current = ref<FirmwareTaskRecord>({}), currentTask = ref<FirmwareTaskRecord>({})
  const loading = ref(false), failed = ref(false)
  let generation = 0, disposed = false
  async function queryTaskList() {
    const id = props.firmwareId, current = ++generation
    if (!id) { taskList.value = []; return }
    loading.value = true; failed.value = false
    try {
      const response = await queryTaskPaginateNot({ paging: false, sorts: [{ name: 'createTime', order: 'desc' }], terms: [{ terms: [{ column: 'firmwareId', value: id }] }, ...(params.value.terms || [])] })
      if (disposed || current !== generation) return
      if (response.status !== 200) throw new Error('firmware-tasks')
      const rows: FirmwareTaskRecord[] = response.result || []
      taskList.value = props.deviceId ? rows.filter(task => !task.deviceId || task.deviceId.includes(props.deviceId!)) : rows
      if (currentTask.value.id) currentTask.value = taskList.value.find(task => task.id === currentTask.value.id) || {}
    } catch { if (!disposed && current === generation) failed.value = true }
    finally { if (!disposed && current === generation) loading.value = false }
  }
  function handleSearch() {
    const terms: NonNullable<FirmwareQuery['terms']> = []
    if (searchItem.state !== 'all') terms.push({ column: 'state', value: searchItem.state, type: 'and' })
    if (searchItem.name) terms.push({ column: 'name', value: `%${searchItem.name}%`, termType: 'like' })
    params.value = { terms: terms.length ? [{ terms, type: 'and' }] : undefined }; void queryTaskList()
  }
  function handleAdd() { visible.value = true; current.value = {} }
  function saveChange(saved: boolean) { visible.value = false; current.value = {}; if (saved) { onlyMessage($t('Task.index.219743-10'), 'success'); void queryTaskList() } }
  function taskDetail(task: FirmwareTaskRecord) { currentTask.value = task; detailVisible.value = true }
  async function handleDeleteTask(id: string | undefined) {
    if (!id) return
    const current = generation
    try { const response = await deleteTask(id); if (!disposed && current === generation && response.status === 200) { detailVisible.value = false; onlyMessage($t('Task.index.219743-10')); await queryTaskList() } }
    catch { if (!disposed && current === generation) failed.value = true }
  }
  function closeDetail() { detailVisible.value = false; void queryTaskList() }
  watch(() => [props.firmwareId, props.deviceId], () => { void queryTaskList() }, { immediate: true })
  onScopeDispose(() => { disposed = true; generation++ })
  const [DefineEmptyCreate, EmptyCreateButton] = createReusableTemplate()
  return { dayjs, $t, searchItem, stateOptions, colorMap, taskState, options, taskList, params, visible, detailVisible, current, currentTask, queryTaskList, handleSearch, handleAdd, saveChange, taskDetail, handleDeleteTask, closeDetail, DefineEmptyCreate, EmptyCreateButton, loading, failed }
}
