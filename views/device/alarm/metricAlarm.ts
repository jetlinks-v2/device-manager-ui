import { buildCondition, readCondition, recoveryCondition } from './conditions'
import { areComplementaryMatchers, buildNotifyConfig, createEmptyNotification, formatTriggerText, normalizeNotification } from './utils'
import type { DeviceAlarmFormModel, DeviceAlarmRow, ThingModelProperty, ThingModelValueType } from './types'

// 暂缓发布指标告警，保留配置组件以便后续接入。
export const metricAlarmEnabled: boolean = false
export const METRIC_ALARM_SOURCE = 'metric-config'

export interface MetricAlarmOption { id: string; name: string }
export interface MetricAlarmConfigOption extends MetricAlarmOption { catalog?: MetricAlarmCatalog }
export interface MetricAlarmOutput extends MetricAlarmOption { valueType: ThingModelValueType }
export interface MetricAlarmCatalog { name?: string; primaryOutput?: string; outputs: MetricAlarmOutput[] }

export interface MetricAlarmRule {
  id: string
  name: string
  level: number
  enabled: boolean
  target?: { scope: 'single' | 'children'; type: string; id: string; name?: string;
    ownerType: string; ownerId: string; ownerName?: string } | null
  configId?: string
  output?: MetricAlarmOutput
  reference: 'ready' | 'inactive' | 'unavailable'
  trigger?: ReturnType<typeof buildCondition>
  recovery?: ReturnType<typeof buildCondition>
  notification?: unknown
}

export function matchesMetricAlarmScope(config: { id?: string; ownerType?: string; ownerId?: string;
  targetType?: string; targetId?: string; scope?: string }, ownerType: 'device' | 'product', ownerId: string) {
  return Boolean(config.id) && config.ownerType === ownerType && config.ownerId === ownerId && config.targetType === 'device'
    && (ownerType === 'product' ? config.scope === 'children' && config.targetId === '*'
      : (config.scope ?? 'single') === 'single' && config.targetId === ownerId)
}

export function metricAlarmProperty(output: MetricAlarmOutput): ThingModelProperty {
  return { id: output.id, name: output.name, valueType: output.valueType }
}

export function readableMetricName(name: string | undefined, id: string) {
  const text = typeof name === 'string' ? name.trim() : ''
  return text && text !== id ? text : undefined
}

export function readMetricAlarmConfigSummary(config: MetricAlarmConfigOption) {
  const outputs = config.catalog?.outputs ?? []
  return { primary: outputs.find(output => output.id === config.catalog?.primaryOutput)?.name,
    names: outputs.map(output => output.name) }
}

export function createMetricAlarmForm(): DeviceAlarmFormModel {
  return { name: '', level: 4, source: 'device', targetId: '', property: '', trigger: 'eq', limit: {}, autoRelieve: false,
    notification: createEmptyNotification() }
}

export function metricAlarmForm(rule: MetricAlarmRule, t: (key: string) => string): DeviceAlarmFormModel {
  const condition = readCondition(rule.trigger)
  const recovery = readCondition(rule.recovery)
  const target = rule.target
  const product = target?.scope === 'children' ? target : undefined
  const targetName = product ? [product.ownerName ?? product.ownerId, t('DeviceAlarm.metric.allDevices')].join(' / ')
    : target?.name ?? target?.id
  return { ...createMetricAlarmForm(), ...condition, id: rule.id, name: rule.name, level: rule.level,
    source: product ? 'product' : 'device', targetId: (product ? product.ownerId : target?.id) ?? '',
    targetName, deviceId: product ? undefined : target?.id, productId: product?.ownerId,
    productName: product?.ownerName,
    property: rule.output?.id ?? '', propertyName: rule.output && metricOutputName(rule.output, t),
    propertyUnit: rule.output?.valueType.unit, autoRelieve: Boolean(recovery),
    relieveCondition: rule.trigger && rule.recovery && !areComplementaryMatchers(rule.trigger, rule.recovery) ? recovery : undefined,
    notification: normalizeNotification(rule.notification) }
}

export function metricAlarmRow(rule: MetricAlarmRule, t: (key: string) => string): DeviceAlarmRow {
  return { ...metricAlarmForm(rule, t), key: `metric:${rule.id}` }
}

export function metricRuleSummary(rule: MetricAlarmRule, row: DeviceAlarmRow, t: (key: string) => string) {
  return [t('DeviceAlarm.metric.metric'), row.targetName,
    rule.output && formatTriggerText(row, metricAlarmProperty(rule.output), t)].filter(Boolean).join(' · ')
}

export function buildMetricAlarmPayload(form: DeviceAlarmFormModel, configId: string) {
  const notification = buildNotifyConfig(form)
  return { name: form.name.trim(), level: form.level, configId, outputId: form.property, trigger: buildCondition(form),
    recovery: form.autoRelieve ? buildCondition(recoveryCondition(form)) : undefined,
    notification: notification ? { ...notification, relieveTopicProvider: form.notification.relieveTopicProvider } : undefined }
}

export function metricOutputName(output: MetricAlarmOutput, t: (key: string) => string) {
  return readableMetricName(output.name, output.id) ?? t('DeviceAlarm.metric.unnamedOutput')
}
