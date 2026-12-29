import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { defaultCondition, validateAlarmConditions } from '../conditions'
import { buildMetricAlarmPayload, createMetricAlarmForm, metricAlarmForm, metricAlarmProperty,
  type MetricAlarmConfigOption, type MetricAlarmOutput, type MetricAlarmRule } from '../metricAlarm'
import { saveMetricAlarm } from '../../../../api/metricAlarm'
import { queryMetricAlarmConfigs, queryMetricAlarmDevices, queryMetricAlarmOutputs } from '../metricAlarmCatalog'
import type { IotAlarmTargetSelectOption, IotAlarmTargetSelectQuery } from '../components/IotAlarmTargetSelect.vue'
import type { EditorPanel } from '../components/editor/useDeviceAlarmEditor'
import type { AlarmLevelOption, DeviceAlarmFormModel, DeviceAlarmSource } from '../types'

export interface MetricAlarmConfigTarget {
  id: string
  name?: string
  ownerType: DeviceAlarmSource
  ownerId: string
  ownerLabel?: string
}

interface MetricAlarmEditorOptions {
  canAdd: () => boolean
  canUpdate: () => boolean
  levels: () => AlarmLevelOption[]
  validateNotification: (form: DeviceAlarmFormModel) => string
}

/**
 * 编辑会话独占指标草稿、目录和输出选项，选设备/指标或打开已有配置时读取。
 * 切换和关闭使旧目录、输出请求失效；父级在作用域切换时关闭，卸载时会话自行清理。
 */
export function useMetricAlarmEditor({ canAdd, canUpdate, levels, validateNotification }: MetricAlarmEditorOptions) {
  const { t } = useI18n()
  const form = ref(createMetricAlarmForm())
  const active = ref(false)
  const saving = ref(false)
  const lockedScope = ref(false)
  const editingRule = ref<MetricAlarmRule>()
  const editingId = computed(() => editingRule.value?.id)
  const config = ref<MetricAlarmConfigOption>()
  const configOptions = ref<MetricAlarmConfigOption[]>([])
  const outputOptions = ref<MetricAlarmOutput[]>([])
  const output = computed(() => outputOptions.value.find(item => item.id === form.value.property))
  const loadingConfigs = ref(false), loadingOutputs = ref(false)
  const deviceError = ref(false), configError = ref(false), outputError = ref(false)
  const failure = ref<{ panel: EditorPanel; key: string }>()
  let configRequest = 0, outputRequest = 0
  watch(form, () => { failure.value = undefined }, { deep: true })

  async function requestDevices(query: IotAlarmTargetSelectQuery) {
    const productId = form.value.productId
    const empty = { data: [], total: 0 }
    if (!productId || form.value.source !== 'device') return empty
    const current = form.value
    deviceError.value = false
    try {
      const page = await queryMetricAlarmDevices(productId, query)
      return active.value && current === form.value && productId === current.productId ? page : empty
    } catch {
      if (active.value && current === form.value && productId === current.productId) deviceError.value = true
      return empty
    }
  }
  function pickProduct(id?: string, option?: IotAlarmTargetSelectOption) {
    if (lockedScope.value || editingId.value || id === form.value.productId) return
    Object.assign(form.value, { productId: id, productName: option?.label })
    deviceError.value = false
    if (form.value.source === 'product') void pickAllDevices()
    else void pickDevice()
  }
  function pickScope(scope: DeviceAlarmSource) {
    if (lockedScope.value || editingId.value || form.value.source === scope) return
    deviceError.value = false
    if (scope === 'product') void pickAllDevices()
    else void pickDevice()
  }
  function pickAllDevices(preserveConfigId?: string) {
    const { productId, productName } = form.value
    Object.assign(form.value, { source: 'product', targetId: productId ?? '', deviceId: undefined,
      targetName: [productName, t('DeviceAlarm.metric.allDevices')].filter(Boolean).join(' / ') })
    return loadConfigs('product', productId, preserveConfigId)
  }
  function pickOutput(id?: string) {
    const next = outputOptions.value.find(item => item.id === id)
    Object.assign(form.value, { ...defaultCondition(next ? metricAlarmProperty(next) : {}),
      property: next?.id ?? '', propertyName: next?.name, propertyUnit: next?.valueType.unit,
      value: undefined, values: undefined, autoRelieve: false, relieveCondition: undefined })
  }
  async function pickConfig(id?: string, preserveOutput = false) {
    const version = ++outputRequest
    config.value = configOptions.value.find(item => item.id === id)
    outputOptions.value = []
    if (!preserveOutput) pickOutput()
    outputError.value = false
    loadingOutputs.value = Boolean(config.value)
    if (!config.value) return
    try {
      const values = await queryMetricAlarmOutputs(config.value, t)
      if (version !== outputRequest) return
      outputOptions.value = values
      if (preserveOutput && output.value) {
        form.value.propertyName = output.value.name
        form.value.propertyUnit = output.value.valueType.unit
      }
    } catch { if (version === outputRequest) outputError.value = true }
    finally { if (version === outputRequest) loadingOutputs.value = false }
  }
  function pickDevice(id?: string, option?: IotAlarmTargetSelectOption, preserveConfigId?: string) {
    Object.assign(form.value, { source: 'device',
      targetId: id ?? '', targetName: id ? option?.label : undefined, deviceId: id })
    return loadConfigs('device', id, preserveConfigId)
  }
  async function loadConfigs(ownerType: DeviceAlarmSource, id?: string, preserveConfigId?: string) {
    const version = ++configRequest
    configOptions.value = []
    void pickConfig(undefined, Boolean(preserveConfigId))
    configError.value = false
    loadingConfigs.value = Boolean(id)
    if (!id) return
    try {
      const values = await queryMetricAlarmConfigs(ownerType, id, t)
      if (version !== configRequest) return
      configOptions.value = values
      if (preserveConfigId) await pickConfig(preserveConfigId, true)
    } catch { if (version === configRequest) configError.value = true }
    finally { if (version === configRequest) loadingConfigs.value = false }
  }
  function retryConfigs() {
    const { targetId, targetName } = form.value
    const saved = editingRule.value
    if (form.value.source === 'product') void pickAllDevices(saved?.configId)
    else if (targetId) void pickDevice(targetId, { value: targetId, label: targetName ?? targetId }, saved?.configId)
  }
  function closeEditor() {
    configRequest++
    outputRequest++
    active.value = false
    lockedScope.value = false
    editingRule.value = undefined
    config.value = undefined
    configOptions.value = []
    outputOptions.value = []
    loadingConfigs.value = loadingOutputs.value = false
    deviceError.value = configError.value = outputError.value = false
    failure.value = undefined
  }
  function openEditor(current: DeviceAlarmFormModel) {
    if (!canAdd()) return false
    closeEditor()
    const { name, level, notification } = current
    form.value = { ...createMetricAlarmForm(), name, level, notification }
    active.value = true
    return true
  }
  async function openForConfig(current: DeviceAlarmFormModel, target: MetricAlarmConfigTarget, rule?: MetricAlarmRule) {
    if (rule ? !canUpdate() || !rule.output : !canAdd()) return false
    closeEditor()
    editingRule.value = rule
    lockedScope.value = true
    const product = target.ownerType === 'product'
    form.value = rule ? metricAlarmForm(rule, t) : { ...createMetricAlarmForm(),
      name: current.name, level: current.level, notification: current.notification, source: target.ownerType,
      targetId: target.ownerId, deviceId: product ? undefined : target.ownerId,
      productId: product ? target.ownerId : undefined, productName: product ? target.ownerLabel : undefined,
      targetName: product ? [target.ownerLabel, t('DeviceAlarm.metric.allDevices')].filter(Boolean).join(' / ') : target.ownerLabel }
    configOptions.value = [{ id: target.id, name: target.name || t('DeviceAlarm.metric.unnamedConfig') }]
    active.value = true
    await pickConfig(target.id, Boolean(rule))
    return true
  }

  async function edit(rule: MetricAlarmRule) {
    if (!canUpdate() || !rule.configId || !rule.output) return
    closeEditor()
    editingRule.value = rule
    form.value = metricAlarmForm(rule, t)
    active.value = true
    const { targetId, targetName } = form.value
    if (form.value.source === 'product') await pickAllDevices(rule.configId)
    else await pickDevice(targetId, { value: targetId, label: targetName ?? targetId }, rule.configId)
  }
  async function save() {
    if (saving.value || !active.value || !(editingId.value ? canUpdate() : canAdd())) return false
    if (!form.value.name.trim()) failure.value = { panel: 'level', key: 'DeviceAlarm.validation.name' }
    else if (levels().length && !levels().some(level => level.value === form.value.level)) failure.value = { panel: 'level', key: 'DeviceAlarm.metric.levelRequired' }
    else if ((!lockedScope.value && !editingId.value && !form.value.productId) || !form.value.targetId || !config.value || !output.value) failure.value = { panel: 'target', key: 'DeviceAlarm.metric.requireTarget' }
    else {
      const error = validateAlarmConditions(form.value, metricAlarmProperty(output.value))
      failure.value = error ? { panel: 'trigger', key: error } : undefined
    }
    if (failure.value || !config.value || !output.value) return false
    const notificationError = validateNotification(form.value)
    if (notificationError) { message.warning(notificationError); return false }
    saving.value = true
    try {
      return await saveMetricAlarm(buildMetricAlarmPayload(form.value, config.value.id), editingId.value)
    } finally {
      saving.value = false
    }
  }

  onBeforeUnmount(closeEditor)
  return { active, saving, lockedScope, form, config, configOptions, output, outputOptions, editingId,
    loadingConfigs, loadingOutputs, deviceError, configError, outputError, failure, requestDevices, pickProduct, pickScope, pickDevice, pickConfig,
    pickOutput, retryConfigs, openEditor, openForConfig, closeEditor, edit, save }
}
