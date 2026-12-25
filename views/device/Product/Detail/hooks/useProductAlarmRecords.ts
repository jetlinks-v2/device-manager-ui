import { computed, onScopeDispose, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { useI18n } from 'vue-i18n'
import { queryByDevice } from '@device-manager-ui/api/rule-engine/log'
import { useProductStore } from '@device-manager-ui/store/product'
import { buildQueryFilter, type ConditionFilterField, type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'

interface ProductAlarmRecord {
  state?: string | number | { value?: string | number; text?: string; label?: string }
  alarmTime?: string | number
  handleTime?: string | number
  [key: string]: unknown
}
/** 产品领域的状态和请求由 hook 统一持有，组件只组合展示。 */
export function useProductAlarmRecords() {
  const { t: $t } = useI18n()
  const productStore = useProductStore()
  const tableRef = ref<{ reload?: () => void }>()
  const filterTerms = ref<ConditionFilterTerm[]>([])
  const submittedTerms = ref<ConditionFilterTerm[]>([])
  const currentRecord = ref<ProductAlarmRecord | null>(null)
  const handleOpen = ref(false)
  const logOpen = ref(false)
  const handleMode = ref<'handle' | 'view'>('handle')
  const loadedSuccessfully = ref(false)
  const error = ref(false)
  let disposed = false
  const commonFields = ['alarmName', 'triggerDesc', 'actualDesc']
  const filterFields = computed<ConditionFilterField[]>(() => [
    { title: $t('DeviceAlarm.record.alarmTime'), dataIndex: 'alarmTime', search: { type: 'date' } },
    { title: $t('DeviceAlarm.record.alarmName'), dataIndex: 'alarmName', search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] } },
    { title: $t('DeviceAlarm.record.condition'), dataIndex: 'triggerDesc', search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] } },
    { title: $t('DeviceAlarm.record.reason'), dataIndex: 'actualDesc', search: { type: 'string', defaultTermType: 'like', termTypeOptions: ['like', 'eq'] } },
    { title: $t('DeviceAlarm.record.status'), dataIndex: 'state', search: { type: 'select', defaultTermType: 'eq', options: [{ label: $t('DeviceAlarm.record.alarming'), value: 'warning' }, { label: $t('DeviceAlarm.record.handled'), value: 'normal' }] } },
  ])
  const columns = computed(() => [
    { title: $t('DeviceAlarm.record.alarmTime'), dataIndex: 'alarmTime', key: 'alarmTime', scopedSlots: true, width: 180 },
    { title: $t('DeviceAlarm.record.duration'), dataIndex: 'duration', key: 'duration', scopedSlots: true, width: 120 },
    { title: $t('DeviceAlarm.record.alarmName'), dataIndex: 'alarmName', key: 'alarmName', scopedSlots: true, width: 160 },
    { title: $t('DeviceAlarm.record.condition'), dataIndex: 'triggerDesc', key: 'triggerDesc', scopedSlots: true, ellipsis: true },
    { title: $t('DeviceAlarm.record.reason'), dataIndex: 'actualDesc', key: 'actualDesc', scopedSlots: true, ellipsis: true },
    { title: $t('DeviceAlarm.record.handleTime'), dataIndex: 'handleTime', key: 'handleTime', scopedSlots: true, width: 180 },
    { title: $t('DeviceAlarm.record.status'), dataIndex: 'state', key: 'state', scopedSlots: true, width: 130 },
    { title: $t('DeviceAlarm.column.action'), dataIndex: 'actions', key: 'actions', scopedSlots: true, fixed: 'right', width: 130 },
  ])
  const tableParams = computed(() => ({ terms: buildTerms() }))

  /**
   * 产品告警由产品下设备的阈值预处理器产生，必须同时锁定设备目标与关联产品。
   * 使用设备告警专用接口，避免通用告警查询将其他目标类型混入结果。
   */
  function buildTerms() {
    const filter = buildQueryFilter(submittedTerms.value, filterFields.value)
    const productId = productStore.current?.id
    if (!productId) return []
    return [{ terms: [
      { column: 'sourceId$dev-instance', value: [{ column: 'productId', value: productId, termType: 'eq' }] },
      { column: 'targetType', value: 'device', termType: 'eq' },
    ], type: 'and' }, ...(filter.terms || [])]
  }
  async function queryRecords(params: Record<string, unknown>, context?: { signal?: AbortSignal }) {
    // 产品摘要异步加载前不能发起无范围查询，避免短暂展示全量告警记录。
    if (!productStore.current?.id) return emptyResponse(params)
    if (!disposed && !context?.signal?.aborted) {
      error.value = false
    }
    const response = await queryByDevice(params, context?.signal ? { signal: context.signal } : undefined)
    if (response?.success === false || (response?.status !== undefined && response.status !== 200)) {
      throw new Error(response?.message || 'alarm-records-load-failed')
    }
    if (!disposed && !context?.signal?.aborted) {
      loadedSuccessfully.value = true
      error.value = false
    }
    return response
  }
  function handleRequestError() {
    if (!disposed) error.value = true
  }
  function submitSearch() {
    // change 载荷中的 like 值已带通配符；此处保存编辑态原值，交给 buildQueryFilter 统一转换一次。
    error.value = false
    submittedTerms.value = filterTerms.value
  }
  function reload() {
    error.value = false
    tableRef.value?.reload?.()
  }
  function openHandle(record?: ProductAlarmRecord | null) { if (!record) return; currentRecord.value = record; handleMode.value = 'handle'; handleOpen.value = true }
  function openView(record: ProductAlarmRecord) { currentRecord.value = record; handleMode.value = 'view'; handleOpen.value = true }
  function openLog(record: ProductAlarmRecord) { currentRecord.value = record; logOpen.value = true }
  function stateValue(record: ProductAlarmRecord) { return String(record.state && typeof record.state === 'object' ? record.state.value ?? '' : record.state ?? '') }
  function stateText(record: ProductAlarmRecord) {
    if (record.state && typeof record.state === 'object' && record.state.text) {
      return String(record.state.text)
    }
    return stateValue(record) === 'normal' ? $t('DeviceAlarm.record.handled') : $t('DeviceAlarm.record.alarming')
  }
  // 配置字段与实际触发数据使用各自的缺失提示。
  function text(value: unknown, emptyText = $t('comm.table.empty')) { return value === undefined || value === null || value === '' ? emptyText : String(value) }
  function formatTime(value: unknown) { const date = dayjs(typeof value === 'string' || typeof value === 'number' ? value : undefined); return date.isValid() ? date.format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2') }
  function formatDuration(record: ProductAlarmRecord) { const start = dayjs(record.alarmTime); const end = stateValue(record) === 'normal' ? dayjs(record.handleTime) : dayjs(); if (!start.isValid() || !end.isValid()) return $t('comm.table.empty-2'); const seconds = Math.max(0, end.diff(start, 'second')); return seconds < 60 ? `${seconds} s` : seconds < 3600 ? `${(seconds / 60).toFixed(1)} min` : `${(seconds / 3600).toFixed(1)} h` }

  function emptyResponse(params: Record<string, unknown>) {
    return {
      success: true,
      result: {
        data: [],
        total: 0,
        pageIndex: Number(params.pageIndex ?? 0),
        pageSize: Number(params.pageSize ?? 12),
      },
    }
  }

  watch(
    () => productStore.current?.id,
    () => {
      loadedSuccessfully.value = false
      error.value = false
      filterTerms.value = []
      submittedTerms.value = []
    },
  )

  onScopeDispose(() => {
    disposed = true
  })

  return {
    tableRef, filterTerms, submittedTerms, currentRecord, handleOpen, logOpen, handleMode,
    loadedSuccessfully, error, commonFields, filterFields, columns, tableParams,
    queryRecords, handleRequestError, submitSearch, reload, openHandle, openView, openLog,
    stateValue, stateText, text, formatTime, formatDuration, $t,
  }
}
