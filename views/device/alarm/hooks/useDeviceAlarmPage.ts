import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { cloneDeep } from 'lodash-es'
import { message } from 'ant-design-vue'
import { useDeviceAlarmPermissions } from './useDeviceAlarmPermissions'
import { useDeviceAlarmRuleSearch } from './useDeviceAlarmRuleSearch'
import { usePropertyUnits } from './usePropertyUnits'
import {
  queryAlarmProperties,
  queryAlarmTargetPage,
  queryDefaultAlarmLevels,
  queryDeviceAlarmPage,
  queryDeviceAlarmNotifyMethods,
} from '../service'
import type {
  AlarmLevelOption,
  DeviceAlarmFormModel,
  DeviceAlarmNotifyMethod,
  DeviceAlarmRow,
  DeviceAlarmTargetOption,
  ThingModelProperty,
} from '../types'
import {
  createEmptyNotification,
  DEVICE_ALARM_NOTIFICATION_MESSAGE_MAX_LENGTH,
  formatPropertyUnit,
  normalizeNotification,
  propertyIdOf,
  propertyNameOf,
  toDeviceAlarmPageRow,
  validateNotificationMessage,
  hasFixedNotification, hasPersonnelNotification, hasNotificationRecipients,
} from '../utils'
import type { IotAlarmTargetSelectOption, IotAlarmTargetSelectQuery } from '../components/IotAlarmTargetSelect.vue'
import { parseRule } from '../../components/PropertyRules/codec'
import { defaultCondition, validateAlarmConditions } from '../conditions'
import { changeAlarmRule } from '../../components/PropertyRules/service'

/**
 * 本会话写入属性规则列表、弹窗草稿与候选项。搜索/翻页/写后刷新触发列表读取，打开与选目标才加载编辑资源。
 * 列表、物模型与编辑会话独立计代。切目标、另开草稿、关闭或卸载后，旧结果不能写入新表单或继续提交。
 * 组件作用域负责释放观察器，停用时不再接收旧编辑请求；共享单位字典不持有本页引用。
 */
export function useDeviceAlarmPage(t: (key: string, params?: Record<string, unknown>) => string) {
  const permissions = useDeviceAlarmPermissions()
  const { symbols } = usePropertyUnits()
  const saving = ref(false)
  const loading = ref(false)
  const rows = ref<DeviceAlarmRow[]>([])
  const total = ref(0)
  const pageIndex = ref(0)
  const pageSize = ref(10)
  // 搜索必须回到第一页；编辑/删除只重取已加载页范围，两个信号分开避免丢失滚动上下文。
  const searchKey = ref(0)
  const reloadKey = ref(0)
  const ruleSearch = useDeviceAlarmRuleSearch(() => {
    pageIndex.value = 0
    searchKey.value += 1
  })
  const propertyOptions = ref<ThingModelProperty[]>([])
  const levelOptions = ref<AlarmLevelOption[]>(createDefaultLevelOptions(t))
  const notifyMethods = ref<DeviceAlarmNotifyMethod[]>([])
  const levelLoaded = ref(false)
  const notifyLoading = ref(false)
  const notifyFailed = ref(false)
  const editorOpen = ref(false)
  // The editor stays mounted after close; use this key to refresh product options for every open.
  const productReloadKey = ref(0)
  const editingRow = ref<DeviceAlarmRow | null>(null)
  // 新增和编辑共用弹窗，提交时按当前会话重新校验各自的按钮授权。
  const canSave = computed(() => editingRow.value ? permissions.canUpdate.value : permissions.canAdd.value)
  const selectedProductOption = ref<DeviceAlarmTargetOption>()
  const selectedDeviceOption = ref<DeviceAlarmTargetOption>()

  const form = ref<DeviceAlarmFormModel>(createEmptyForm())
  let editorSequence = 0
  let resourceSequence = 0
  let saveSequence = 0
  let disposed = false

  // === 1. 目标与候选属性 ===

  let propertyRequestSequence = 0
  async function loadProperties(target?: DeviceAlarmTargetOption, excludeConfigured = false) {
    const sequence = ++propertyRequestSequence
    propertyOptions.value = []
    if (!target) return
    const current = () => sequence === propertyRequestSequence
    const properties = await queryAlarmProperties(target, excludeConfigured, current)
    if (current()) propertyOptions.value = properties
  }

  const defaultAlarmLevelLabels = new Set(['超紧急', '紧急', '严重', '一般', '提醒', 'Severity'])

  async function loadAlarmLevels() {
    if (levelLoaded.value) return
    const defaults = new Map(createDefaultLevelOptions(t).map((item) => [item.value, item.label]))
    const levels = await queryDefaultAlarmLevels().catch(() => [])
    if (disposed) return
    if (levels.length) {
      levelOptions.value = levels.map((item) => ({
        ...item,
        label: defaultAlarmLevelLabels.has(String(item.label || '').trim())
          ? (defaults.get(item.value) || item.label)
          : item.label,
      }))
    }
    levelLoaded.value = true
  }

  async function refresh() {
    reloadKey.value += 1
  }

  let requestSequence = 0
  function invalidateEditor() {
    editorSequence++
    propertyRequestSequence++
    resourceSequence++
    saveSequence++
    notifyLoading.value = false
    saving.value = false
  }
  watch(editorOpen, open => { if (!open) invalidateEditor() }, { flush: 'sync' })
  onDeactivated(invalidateEditor)
  onBeforeUnmount(() => { disposed = true; requestSequence++; invalidateEditor() })

  // === 2. 搜索、滚动加载与写后原位刷新 ===

  /** 只读请求单页规则，是否替换或追加列表由调用方决定。 */
  async function fetchRulePage(index: number, size: number) {
    const query = buildPageQuery(index, size)
    const page = await queryDeviceAlarmPage({ ...query, terms: [{ terms: query.terms }] })
    const data = page.data
      .map(row => toDeviceAlarmPageRow(row, symbols.value))
      .filter((item): item is DeviceAlarmRow => Boolean(item))
    return { data, total: page.total }
  }

  function mergeRuleRows(pages: DeviceAlarmRow[][]) {
    const seen = new Set<string>()
    const merged: DeviceAlarmRow[] = []
    pages.forEach(rows => rows.forEach((row) => {
      // 偏移分页在增删期间可能重复返回同一条规则，按稳定 key 去重。
      if (seen.has(row.key)) return
      seen.add(row.key)
      merged.push(row)
    }))
    return merged
  }

  async function tableRequest(params: { pageIndex?: number; pageSize?: number }) {
    const sequence = ++requestSequence
    const nextPageIndex = Number(params.pageIndex ?? pageIndex.value)
    const nextPageSize = Number(params.pageSize ?? pageSize.value)
    pageIndex.value = nextPageIndex
    pageSize.value = nextPageSize
    loading.value = true
    try {
      await loadAlarmLevels()
      const page = await fetchRulePage(nextPageIndex, nextPageSize)
      // 搜索与分页可能交错返回，仅最新请求更新列表和总数。
      if (sequence === requestSequence) {
        rows.value = page.data
        total.value = page.total
      }
      return {
        success: true,
        result: { data: page.data, total: page.total, pageIndex: nextPageIndex, pageSize: nextPageSize },
      }
    } finally {
      if (sequence === requestSequence) loading.value = false
    }
  }

  /** 滚动加载：追加下一页，返回本次真正新增的规则用于增量查询告警数量。 */
  async function appendRulePage() {
    const nextPageIndex = pageIndex.value + 1
    const sequence = ++requestSequence
    const page = await fetchRulePage(nextPageIndex, pageSize.value)
    if (sequence !== requestSequence) return { data: [] as DeviceAlarmRow[], received: 0, stale: true }
    const loaded = new Set(rows.value.map(row => row.key))
    const data = page.data.filter(row => !loaded.has(row.key))
    rows.value = [...rows.value, ...data]
    pageIndex.value = nextPageIndex
    total.value = page.total
    return { data, received: page.data.length, stale: false }
  }

  /** 编辑/删除后重取已加载页范围，避免列表回退到第一页丢失滚动上下文。 */
  async function reloadRuleRange() {
    const pages = pageIndex.value + 1
    const sequence = ++requestSequence
    loading.value = true
    try {
      await loadAlarmLevels()
      const results: Awaited<ReturnType<typeof fetchRulePage>>[] = []
      // 顺序请求，避免一次性打满服务端；页数等于用户已滚动加载的深度。
      for (let index = 0; index < pages; index += 1) {
        results.push(await fetchRulePage(index, pageSize.value))
      }
      if (sequence !== requestSequence) return { stale: true }
      rows.value = mergeRuleRows(results.map(result => result.data))
      total.value = results[results.length - 1]?.total ?? total.value
      return { stale: false }
    } finally {
      if (sequence === requestSequence) loading.value = false
    }
  }

  // === 3. 新增与编辑共享草稿，身份切换隔离异步回填 ===
  async function openCreate() {
    if (saving.value || !permissions.canAdd.value) return
    invalidateEditor()
    const sequence = editorSequence
    editingRow.value = null
    form.value = createEmptyForm()
    await Promise.all([loadAlarmLevels(), loadNotifyResources()])
    if (sequence !== editorSequence || !permissions.canAdd.value) return
    selectedProductOption.value = undefined
    selectedDeviceOption.value = undefined
    propertyOptions.value = []
    editorOpen.value = true
    productReloadKey.value += 1
  }

  async function openEdit(row: DeviceAlarmRow) {
    if (saving.value || !permissions.canUpdate.value) return
    if (!parseRule(row.raw).editable) { message.warning(t('PropertyRules.readonly')); return }
    invalidateEditor()
    const sequence = editorSequence
    editingRow.value = row
    form.value = {
      ...row,
      limit: { ...row.limit },
      values: row.values?.slice(),
      relieveCondition: row.relieveCondition ? { ...row.relieveCondition, limit: { ...row.relieveCondition.limit }, values: row.relieveCondition.values?.slice() } : undefined,
      notification: normalizeNotification(row.notification),
    }
    selectedProductOption.value = {
      label: row.source === 'product' ? row.targetName || row.productId || '' : row.productName || row.productId || '',
      value: row.productId || '', source: 'product', productId: row.productId,
    }
    selectedDeviceOption.value = row.source === 'device'
      ? { label: row.targetName || row.deviceId || '', value: row.deviceId || '', source: 'device', productId: row.productId, deviceId: row.deviceId }
      : undefined
    await loadNotifyResources()
    if (sequence !== editorSequence || !permissions.canUpdate.value) return
    const target = row.source === 'device' ? selectedDeviceOption.value : selectedProductOption.value
    await loadProperties(target)
    if (sequence !== editorSequence || !permissions.canUpdate.value) return
    editorOpen.value = true
    productReloadKey.value += 1
  }

  function onPropertyChange(propertyId: string) {
    const property = propertyOptions.value.find((item) => propertyIdOf(item) === propertyId)
    form.value.property = propertyId
    form.value.propertyName = property ? propertyNameOf(property) : propertyId
    form.value.propertyUnit = formatPropertyUnit(property?.valueType, symbols.value)
    Object.assign(form.value, defaultCondition(property ?? {}), { value: undefined, values: undefined, relieveCondition: undefined })
  }

  // === 4. 提交与授权复核 ===
  async function save() {
    if (saving.value || !canSave.value) return
    const current = form.value
    const error = validateForm(current)
    if (error) {
      message.warning(error)
      return
    }
    // 查重属于本次写操作，首次 await 前上锁。异步等待期间丢失授权或更换目标均放弃旧操作。
    const sequence = editorSequence
    const editing = editingRow.value
    const snapshot = cloneDeep(current)
    const saveToken = ++saveSequence
    const isCurrent = () => saveToken === saveSequence && sequence === editorSequence && form.value === current && editingRow.value === editing
      && current.targetId === snapshot.targetId && current.productId === snapshot.productId
      && current.deviceId === snapshot.deviceId && current.property === snapshot.property && current.source === snapshot.source
      && JSON.stringify(current) === JSON.stringify(snapshot)
    saving.value = true
    try {
      const result = await changeAlarmRule(editing ? 'edit' : 'create', snapshot, () => isCurrent() && canSave.value)
      if (!isCurrent() || result === 'cancelled') return
      if (result === 'duplicate') { message.warning(t('DeviceAlarm.validation.duplicate')); return }
      if (result === 'readonly') { message.warning(t('PropertyRules.readonly')); return }
      message.success(t('DeviceAlarm.message.saveSuccess', { name: snapshot.name }))
      editorOpen.value = false
      await refresh()
    } finally {
      if (saveToken === saveSequence) saving.value = false
    }
  }

  async function loadNotifyResources() {
    if (notifyLoading.value) return
    const sequence = ++resourceSequence
    notifyLoading.value = true
    notifyFailed.value = false
    notifyMethods.value = []
    try {
      const methods = await queryDeviceAlarmNotifyMethods()
      if (sequence === resourceSequence) notifyMethods.value = methods
    } catch {
      if (sequence !== resourceSequence) return
      notifyFailed.value = true
      message.warning(t('PropertyRules.resourcesFailed'))
    } finally {
      if (sequence === resourceSequence) notifyLoading.value = false
    }
  }

  async function remove(row: DeviceAlarmRow) {
    if (!permissions.canDelete.value) return
    const sequence = editorSequence
    const result = await changeAlarmRule('remove', row, () => sequence === editorSequence && permissions.canDelete.value)
    if (sequence !== editorSequence || result === 'cancelled') return
    if (result === 'readonly') { message.warning(t('PropertyRules.readonly')); return }
    message.success(t('DeviceAlarm.message.deleteSuccess', { name: row.name }))
    await refresh()
  }

  function buildPageQuery(currentPageIndex = pageIndex.value, currentPageSize = pageSize.value) {
    return {
      pageSize: currentPageSize,
      pageIndex: currentPageIndex,
      terms: ruleSearch.terms.value,
      sorts: [{ name: 'id', order: 'desc' }],
    }
  }

  function validateForm(current: DeviceAlarmFormModel) {
    if (!current.name.trim()) return t('DeviceAlarm.validation.name')
    if (!current.targetId) return t('DeviceAlarm.validation.target')
    if (!current.property) return t('DeviceAlarm.validation.property')
    const conditionError = validateAlarmConditions(current, propertyOptions.value.find(item => propertyIdOf(item) === current.property))
    if (conditionError) return t(conditionError)
    return validateNotification(current)
  }

  function validateNotification(current: DeviceAlarmFormModel) {
    const hasChannel = Boolean(hasPersonnelNotification(current.notification) || hasFixedNotification(current.notification))
    const hasRecipient = hasNotificationRecipients(current.notification)
    if (current.notification.enabled && !hasChannel) {
      return t('DeviceAlarm.validation.notifyChannel')
    }
    if (current.notification.enabled && !hasRecipient) return t('DeviceAlarm.validation.notifyUser')
    if (current.source === 'device' && current.notification.enabled) {
      const messageError = validateNotificationMessage(current.notification)
      if (messageError === 'required') return t('DeviceAlarm.validation.notifyMessage')
      if (messageError === 'maxLength') {
        return t('DeviceAlarm.validation.notifyMessageMaxLength', {
          max: DEVICE_ALARM_NOTIFICATION_MESSAGE_MAX_LENGTH,
        })
      }
    }
    return ''
  }

  // === 5. 产品与设备远程分页，切换选择后重置下游字段 ===
  async function requestProducts(query: IotAlarmTargetSelectQuery) {
    const page = await queryAlarmTargetPage('product', query)
    return toPagedSelectPage(page)
  }

  async function requestDevices(query: IotAlarmTargetSelectQuery) {
    if (!form.value.productId) return { data: [], total: 0 }
    const page = await queryAlarmTargetPage('device', { ...query, productId: form.value.productId })
    return toPagedSelectPage(page)
  }

  async function onProductChange(option?: IotAlarmTargetSelectOption) {
    const target = option?.data as DeviceAlarmTargetOption | undefined
    if (!target) {
      propertyRequestSequence += 1
      selectedProductOption.value = undefined
      selectedDeviceOption.value = undefined
      form.value.targetId = ''
      form.value.targetName = ''
      form.value.productId = undefined
      form.value.deviceId = undefined
      form.value.source = 'product'
      form.value.property = ''
      form.value.propertyName = ''
      form.value.propertyUnit = ''
      propertyOptions.value = []
      return
    }
    selectedProductOption.value = target
    selectedDeviceOption.value = undefined
    form.value.source = 'product'
    form.value.targetId = target.value
    form.value.targetName = target.label
    form.value.productId = target.productId
    form.value.productName = target.label
    form.value.deviceId = undefined
    form.value.property = ''
    form.value.propertyName = ''
    form.value.propertyUnit = ''
    await loadProperties(target, true)
  }

  async function onDeviceChange(value?: string, option?: IotAlarmTargetSelectOption) {
    form.value.property = ''
    form.value.propertyName = ''
    form.value.propertyUnit = ''
    if (!value || value === '__all__') {
      const target = selectedProductOption.value
      if (!target) return
      selectedDeviceOption.value = undefined
      form.value.source = 'product'
      form.value.targetId = target.value
      form.value.targetName = target.label
      form.value.deviceId = undefined
      await loadProperties(target, true)
      return
    }
    const target = option?.data as DeviceAlarmTargetOption | undefined
    if (!target) return
    selectedDeviceOption.value = target
    form.value.source = 'device'
    form.value.targetId = target.value
    form.value.targetName = target.label
    form.value.deviceId = target.deviceId
    // 设备规则可覆盖产品规则，但同一设备已配置的属性不能重复新增。
    await loadProperties(target, true)
  }

  return {
    invalidateList: () => { requestSequence += 1 },
    rows,
    loading,
    pageIndex,
    pageSize,
    buildPageQuery,
    total,
    searchKey,
    reloadKey,
    keyword: ruleSearch.keyword,
    submittedKeyword: ruleSearch.submitted,
    levelOptions,
    loadAlarmLevels,
    propertyOptions,
    selectedProductOption,
    selectedDeviceOption,
    ...permissions,
    canSave,
    validateNotification,
    notifyMethods,
    notifyLoading,
    notifyFailed,
    loadNotifyResources,
    editorOpen,
    saving,
    productReloadKey,
    editingRow,
    form,
    refresh,
    tableRequest,
    appendRulePage,
    reloadRuleRange,
    updateKeyword: ruleSearch.updateKeyword,
    handleSearch: ruleSearch.submit,
    openCreate,
    openEdit,
    requestProducts,
    requestDevices,
    onProductChange,
    onDeviceChange,
    onPropertyChange,
    save,
    remove,
  }
}

function toPagedSelectPage(page: { data: DeviceAlarmTargetOption[]; total: number }) {
  return {
    data: page.data.map((item) => ({ label: item.label, value: item.value, data: item })),
    total: page.total,
  }
}

function createEmptyForm(): DeviceAlarmFormModel {
  return {
    name: '',
    source: 'product',
    targetId: '',
    property: '',
    level: 4,
    trigger: 'outside',
    limit: {},
    autoRelieve: false,
    notification: createEmptyNotification(),
  }
}

function createDefaultLevelOptions(t: (key: string, params?: Record<string, unknown>) => string): AlarmLevelOption[] {
  return [
    { label: t('DeviceAlarm.level.emergency'), value: 1 },
    { label: t('DeviceAlarm.level.urgent'), value: 2 },
    { label: t('DeviceAlarm.level.severity'), value: 3 },
    { label: t('DeviceAlarm.level.ordinary'), value: 4 },
    { label: t('DeviceAlarm.level.warn'), value: 5 },
  ]
}
