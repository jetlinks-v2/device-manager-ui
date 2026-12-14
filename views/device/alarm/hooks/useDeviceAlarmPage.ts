import { computed, onBeforeUnmount, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useDeviceAlarmPermissions } from './useDeviceAlarmPermissions'
import { useDeviceAlarmRuleSearch } from './useDeviceAlarmRuleSearch'
import { usePropertyUnits } from './usePropertyUnits'
import {
  deviceAlarmApi,
  queryAlarmTargets,
  queryAlarmTargetPage,
  queryDefaultAlarmLevels,
  queryDeviceAlarmPage,
  queryDeviceAlarmNotifyMethods,
  queryDeviceMetadata,
  queryProductMetadata,
} from '../api'
import type {
  AlarmLevelOption,
  DeviceAlarmFormModel,
  DeviceAlarmNotifyMethod,
  DeviceAlarmRow,
  DeviceAlarmSource,
  DeviceAlarmTargetOption,
  ThingModelProperty,
} from '../types'
import {
  createEmptyNotification,
  DEVICE_ALARM_NOTIFICATION_MESSAGE_MAX_LENGTH,
  formatTriggerText,
  formatPropertyUnit,
  isDeviceAlarmPreprocess,
  normalizeNotification,
  parseMetadata,
  propertyIdOf,
  propertyNameOf,
  toDeviceAlarmPageRow,
  validateNotificationMessage,
  hasFixedNotification, hasPersonnelNotification, hasNotificationRecipients,
} from '../utils'
import type { IotAlarmTargetSelectOption, IotAlarmTargetSelectQuery } from '../components/IotAlarmTargetSelect.vue'
import { parseRule, replaceAlarm } from '../../components/PropertyRules/codec'
import { defaultCondition, isAlarmProperty, validateAlarmConditions } from '../conditions'
import { loadRules, saveRule } from '../../components/PropertyRules/service'

export function useDeviceAlarmPage(t: (key: string, params?: Record<string, unknown>) => string) {
  const permissions = useDeviceAlarmPermissions()
  usePropertyUnits()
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
  const targetOptions = ref<DeviceAlarmTargetOption[]>([])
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

  async function loadTargets(source?: DeviceAlarmSource) {
    const sources: DeviceAlarmSource[] = source ? [source] : ['product', 'device']
    const result = await Promise.all(sources.map((item) => queryAlarmTargets(item).catch(() => [])))
    targetOptions.value = result.flat()
  }

  let propertyRequestSequence = 0
  async function loadProperties(target?: DeviceAlarmTargetOption, excludeConfigured = false) {
    const sequence = ++propertyRequestSequence
    propertyOptions.value = []
    const metadata = target?.source === 'device'
      ? await queryDeviceMetadata(String(target.deviceId || target.value))
      : parseMetadata(target?.metadata).properties.length
        ? target?.metadata
        : await queryProductMetadata(target?.productId)
    const properties = parseMetadata(metadata).properties.filter(isAlarmProperty)
    if (sequence !== propertyRequestSequence) return
    const configuredPropertyIds = excludeConfigured && target ? await queryConfiguredPropertyIds(target) : new Set<string>()
    // 设备详情和已配置规则都可能迟到，只允许当前选择写回属性列表。
    if (sequence !== propertyRequestSequence) return
    propertyOptions.value = properties.map((property) => ({
      ...property,
      alarmConfigured: configuredPropertyIds.has(propertyIdOf(property)),
    }))
  }

  const defaultAlarmLevelLabels = new Set(['超紧急', '紧急', '严重', '一般', '提醒', 'Severity'])

  async function loadAlarmLevels() {
    if (levelLoaded.value) return
    const defaults = new Map(createDefaultLevelOptions(t).map((item) => [item.value, item.label]))
    const levels = await queryDefaultAlarmLevels().catch(() => [])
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
  onBeforeUnmount(() => { requestSequence += 1; propertyRequestSequence += 1 })

  /** 只读请求单页规则，是否替换或追加列表由调用方决定。 */
  async function fetchRulePage(index: number, size: number) {
    const query = buildPageQuery(index, size)
    const page = await queryDeviceAlarmPage({ ...query, terms: [{ terms: query.terms }] })
    const data = page.data
      .map(toDeviceAlarmPageRow)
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

  async function openCreate() {
    if (!permissions.canAdd.value) return
    propertyRequestSequence += 1
    editingRow.value = null
    form.value = createEmptyForm()
    await Promise.all([loadAlarmLevels(), loadNotifyResources()])
    selectedProductOption.value = undefined
    selectedDeviceOption.value = undefined
    propertyOptions.value = []
    editorOpen.value = true
    productReloadKey.value += 1
  }

  async function openEdit(row: DeviceAlarmRow) {
    if (!permissions.canUpdate.value) return
    if (!parseRule(row.raw).editable) { message.warning(t('PropertyRules.readonly')); return }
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
    const target = row.source === 'device' ? selectedDeviceOption.value : selectedProductOption.value
    await loadProperties(target)
    editorOpen.value = true
    productReloadKey.value += 1
  }

  async function onSourceChange(source: DeviceAlarmSource) {
    propertyRequestSequence += 1
    form.value.source = source
    form.value.targetId = ''
    form.value.productId = ''
    form.value.deviceId = ''
    form.value.property = ''
    form.value.propertyName = ''
    form.value.propertyUnit = ''
    await loadTargets(source)
    propertyOptions.value = []
  }

  async function onTargetChange(targetId: string) {
    const target = targetOptions.value.find((item) => item.value === targetId)
    form.value.targetId = targetId
    form.value.targetName = target?.label
    form.value.productId = target?.productId
    form.value.deviceId = target?.deviceId
    form.value.property = ''
    form.value.propertyName = ''
    form.value.propertyUnit = ''
    await loadProperties(target, true)
  }

  function onPropertyChange(propertyId: string) {
    const property = propertyOptions.value.find((item) => propertyIdOf(item) === propertyId)
    form.value.property = propertyId
    form.value.propertyName = property ? propertyNameOf(property) : propertyId
    form.value.propertyUnit = formatPropertyUnit(property?.valueType)
    Object.assign(form.value, defaultCondition(property ?? {}), { value: undefined, values: undefined, relieveCondition: undefined })
  }

  async function save() {
    if (saving.value || !canSave.value) return
    const current = form.value
    const error = validateForm(current)
    if (error) {
      message.warning(error)
      return
    }
    if (await isDuplicateCreate(current)) {
      message.warning(t('DeviceAlarm.validation.duplicate'))
      return
    }
    saving.value = true
    try {
      const scope = { productId: String(current.productId || current.targetId), deviceId: current.source === 'device' ? String(current.deviceId || current.targetId) : undefined }
      const loaded = await loadRules(scope, current.property)
      const raw = loaded.device[0] ?? loaded.product[0]
      if (!parseRule(raw).editable) { message.warning(t('PropertyRules.readonly')); return }
      // 规则读取期间可能刷新角色授权，写入前以最新权限为准。
      if (!canSave.value) return
      await saveRule(scope, current.property, replaceAlarm(raw, current))
      message.success(t('DeviceAlarm.message.saveSuccess', { name: current.name }))
      editorOpen.value = false
      await refresh()
    } finally { saving.value = false }
  }

  async function queryConfiguredPropertyIds(target: DeviceAlarmTargetOption) {
    const rows = target.source === 'product'
      ? await deviceAlarmApi.queryProductAlarmList(String(target.productId || target.value), { paging: false })
      : await deviceAlarmApi.queryDeviceAlarmList(String(target.productId), String(target.deviceId || target.value), { paging: false })
    return new Set(
      rows
        .filter(isDeviceAlarmPreprocess)
        .map((item) => String(item.property ?? ''))
        .filter(Boolean),
    )
  }

  async function isDuplicateCreate(current: DeviceAlarmFormModel) {
    if (editingRow.value) return false
    const target: DeviceAlarmTargetOption = {
      label: current.targetName || current.targetId,
      value: current.targetId,
      source: current.source,
      productId: current.productId || (current.source === 'product' ? current.targetId : undefined),
      deviceId: current.deviceId || (current.source === 'device' ? current.targetId : undefined),
    }
    // 后端唯一性是同一作用域下的属性预处理配置，前端新增时保持同一把尺子。
    const configuredPropertyIds = await queryConfiguredPropertyIds(target)
    return configuredPropertyIds.has(current.property)
  }

  async function loadNotifyResources() {
    if (notifyLoading.value) return
    notifyLoading.value = true
    notifyFailed.value = false
    notifyMethods.value = []
    try {
      notifyMethods.value = await queryDeviceAlarmNotifyMethods()
    } catch {
      notifyFailed.value = true
      message.warning(t('PropertyRules.resourcesFailed'))
    } finally {
      notifyLoading.value = false
    }
  }

  async function remove(row: DeviceAlarmRow) {
    if (!permissions.canDelete.value) return
    const scope = { productId: String(row.productId), deviceId: row.source === 'device' ? row.deviceId : undefined }
    const loaded = await loadRules(scope, row.property)
    const raw = loaded.device[0] ?? loaded.product[0]
    if (!parseRule(raw).editable) { message.warning(t('PropertyRules.readonly')); return }
    if (!permissions.canDelete.value) return
    await saveRule(scope, row.property, replaceAlarm(raw))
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
    targetOptions,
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
    formatTriggerText,
    updateKeyword: ruleSearch.updateKeyword,
    handleSearch: ruleSearch.submit,
    openCreate,
    openEdit,
    onSourceChange,
    onTargetChange,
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
