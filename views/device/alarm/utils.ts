// 告警协议与展示转换。外部传入翻译函数和单位字典，解析过程不访问页面、Store 或网络。
import type {
  AlarmLevelOption,
  DeviceAlarmFormModel,
  DeviceAlarmLevel,
  DeviceAlarmNotificationConfig,
  DeviceAlarmNotifyMethod,
  DeviceAlarmRow,
  DeviceAlarmSource,
  EnumLike,
  ThingModelProperty,
  ThingPropertyPreprocess,
} from './types'
import { isEqual } from 'lodash-es'
import { buildCondition, invertCondition, readCondition, recoveryCondition, conditionSymbols } from './conditions'
import type { DeviceAlarmCondition } from './types'
import { notificationDateVariables, notificationDateFormat } from './notificationMessageVariables'
import { formatPropertyValue } from '../components/PropertyRules/values/metadata'
import { normalizeChannelRecipients, notificationRecipientGroups, groupHasChannel, groupHasRecipients, notificationIsConfigured, withNotificationRecipientGroups } from './notificationRecipients'

export type PropertyUnitSymbols = ReadonlyMap<string, string>

/**
 * 输入是单位 ID 或物模型值类型，输出仅用于展示，绝不缩放或舍入原值。0、false 和空白不能作为单位。
 * 未加载时保留未知 ID，字典中的空符号表示明确无单位。调用方显式传入本次渲染的字典。
 */
export function formatPropertyUnit(value: unknown, symbols?: PropertyUnitSymbols): string | undefined {
  if (!value) return undefined
  if (typeof value === 'object' && !Array.isArray(value)) {
    const unit = value as Record<string, unknown>
    // 展示字段优先，即使与字典 ID 同名也不能再次映射。
    for (const key of ['unitName', 'unitText', 'unitLabel', 'name', 'text', 'label', 'symbol']) {
      if (typeof unit[key] === 'string' && unit[key].trim()) return unit[key].trim()
    }
    return formatPropertyUnit(unit.unit ?? unit.id, symbols)
  }
  const unit = String(value).trim()
  return symbols?.get(unit) ?? (unit || undefined)
}

const DEVICE_ALARM_PROCESSOR = 'device-alarm'
const DEVICE_ALARM_RELIEVE_PROCESSOR = 'device-alarm-relieve'
const NOTIFY_PROCESSOR = 'notify'
const SIMPLE_PROCESSOR = 'simple'
const COMPOSITE_PROCESSOR = 'composite'

interface DeviceAlarmConfiguration {
  alarmProcessor: Record<string, any>
  matcher: Record<string, any>
  notifyProcessor?: Record<string, any>
  relieveProcessor?: Record<string, any>
  relieveMatcher?: Record<string, any>
  relieveNotifyProcessor?: Record<string, any>
}

/** Display notification types; saved channel IDs are mapped for legacy readback only. */
export function matchesAlarmNotifyMethod(notification: DeviceAlarmNotificationConfig, method: DeviceAlarmNotifyMethod) {
  if (method.fixedReceiver) return Boolean(notification.fixedReceiverChannels?.some(channel => channel.channelId === method.id))
  if (notification.channelRecipients !== undefined) return notificationRecipientGroups(notification).some(group => group.providerId === method.providerId
    || group.notifyChannelIds?.some(id => method.channelIds?.includes(id)))
  return notification.channelProviders.includes(method.providerId)
    || Boolean(notification.notifyChannelIds?.some(id => method.channelIds?.includes(id)))
}

/** Explicit user selection removes obsolete channel bindings; simply opening a rule never migrates it. */
export function selectAlarmNotificationTypes(notification: DeviceAlarmNotificationConfig, selections: string[], methods: DeviceAlarmNotifyMethod[] = []) {
  const fixed = selections.flatMap(id => {
    const method = methods.find(item => item.id === id)
    const channel = method?.fixedReceiver ?? notification.fixedReceiverChannels?.find(item => item.channelId === id)
    return channel ? [{ ...channel }] : []
  })
  const providers = selections.filter(id => !fixed.some(channel => channel.channelId === id))
  const bindings = new Set([...notification.channelProviders, ...providers])
  const next = {
    ...notification,
    channelProviders: [...new Set(providers)],
    userIds: providers.length ? notification.userIds : [],
    notifyChannelIds: [],
    fixedReceiverChannels: fixed,
    personnelChannels: providers.flatMap(id => {
      const binding = methods.find(method => method.id === id)?.personnelChannels
        ?? notification.personnelChannels?.find(binding => binding.providerId === id)
      return binding ? [{ ...binding, trigger: [...binding.trigger], relieve: [...binding.relieve] }] : []
    }),
    relieveTopicProvider: 'alarm-device-relieve' as const,
    parameters: Object.fromEntries(Object.entries(notification.parameters ?? {}).filter(([key]) => !bindings.has(key))),
  }
  return notification.channelRecipients === undefined ? next : withNotificationRecipientGroups(next,
    providers.map(id => notificationRecipientGroups(notification).find(group => group.providerId === id)
      ?? { providerId: id, userIds: [] }))
}

export function hasPersonnelNotification(notification: DeviceAlarmNotificationConfig) {
  return notificationRecipientGroups(notification).some(groupHasChannel)
}

export function hasFixedNotification(notification: DeviceAlarmNotificationConfig) {
  return Boolean(notification.fixedReceiverChannels?.some(channel => channel.channelId && channel.templateId))
}

/** 人员名单只约束人员通道；纯机器人配置无需虚构接收人。 */
export function hasNotificationRecipients(notification: DeviceAlarmNotificationConfig) {
  return notificationRecipientGroups(notification).filter(groupHasChannel).every(groupHasRecipients)
}

export const DEVICE_ALARM_NOTIFICATION_MESSAGE_MAX_LENGTH = 1024
export type DeviceAlarmNotificationMessageMode = 'default' | 'custom'

export function enumValue(value: EnumLike | number | undefined): string {
  if (value && typeof value === 'object') return String(value.value ?? value.name ?? '')
  return value == null ? '' : String(value)
}

export function enumText(value: EnumLike | number | undefined, fallback = ''): string {
  if (value && typeof value === 'object') {
    const raw = String(value.value ?? value.name ?? '')
    return String(value.text ?? value.label ?? (fallback || raw))
  }
  return value == null || value === '' ? fallback : String(value)
}

export function parseMetadata(value: unknown): { properties: ThingModelProperty[] } {
  if (!value) return { properties: [] }
  if (typeof value === 'string') {
    try {
      return parseMetadata(JSON.parse(value))
    } catch {
      return { properties: [] }
    }
  }
  if (typeof value !== 'object' || Array.isArray(value)) return { properties: [] }
  const metadata = value as Record<string, any>
  return {
    properties: Array.isArray(metadata.properties) ? metadata.properties : [],
  }
}

export function propertyIdOf(property: ThingModelProperty): string {
  return String(property.id ?? property.identifier ?? property.key ?? '')
}

export function propertyNameOf(property: ThingModelProperty): string {
  return String(property.name ?? propertyIdOf(property))
}

export function isNumberProperty(property: ThingModelProperty): boolean {
  const type = String(property.valueType?.type ?? property.type ?? property.dataType ?? '').toLowerCase()
  return ['int', 'long', 'float', 'double', 'number'].includes(type)
}

export function getAlarmProcessor(row?: ThingPropertyPreprocess) {
  return findAlarmConfiguration(row)?.alarmProcessor
}

export function getNotifyProcessor(row?: ThingPropertyPreprocess) {
  return findAlarmConfiguration(row)?.notifyProcessor
}

export function getAlarmMatcher(row?: ThingPropertyPreprocess) {
  return findAlarmConfiguration(row)?.matcher
}

export function hasAlarmRelieveProcessor(row?: ThingPropertyPreprocess): boolean {
  return Boolean(parseDeviceAlarmConfiguration(row)?.relieveProcessor)
}

/** 复合属性链只提取唯一告警单元，其他处理段仍由完整配置编解码器保护。 */
function findAlarmConfiguration(row?: ThingPropertyPreprocess, depth = 0): DeviceAlarmConfiguration | undefined {
  if (!row || depth > 16) return undefined
  const direct = parseDeviceAlarmConfiguration(row)
  if (direct) return direct
  const processors = row.configuration?.processors
  if (row.provider !== COMPOSITE_PROCESSOR || !Array.isArray(processors)) return undefined
  // 解除分支必须与告警组成已识别的单元，不能把未知平铺复合链误读成普通告警。
  if (processors.some(child => child?.provider === SIMPLE_PROCESSOR
    && directProcessors(child.configuration ?? {})?.some(item => item.provider === DEVICE_ALARM_RELIEVE_PROCESSOR))) return undefined
  let result: DeviceAlarmConfiguration | undefined
  for (const child of processors) {
    const found = findAlarmConfiguration(child, depth + 1)
    if (!found) continue
    if (result) return undefined
    result = found
  }
  return result
}

export function isDeviceAlarmPreprocess(row?: ThingPropertyPreprocess): boolean {
  return Boolean(findAlarmConfiguration(row))
}

export function normalizeAlarmSource(row?: ThingPropertyPreprocess): DeviceAlarmSource {
  const raw = enumValue(row?.source).toLowerCase()
  if (raw === 'device') return 'device'
  if (raw === 'product') return 'product'
  const thingId = String(row?.deviceId ?? row?.thingId ?? '')
  return thingId && thingId !== '@all' ? 'device' : 'product'
}

export function toDeviceAlarmRow(
  row: ThingPropertyPreprocess,
  source: DeviceAlarmSource,
  targetName: string,
  property?: ThingModelProperty,
  symbols?: PropertyUnitSymbols,
): DeviceAlarmRow | null {
  const alarmConfiguration = findAlarmConfiguration(row)
  if (!alarmConfiguration) return null
  const processorConfig = alarmConfiguration.alarmProcessor.configuration ?? {}
  const notifyConfig = normalizeNotification(row.notifyConfig ?? alarmConfiguration.notifyProcessor?.configuration)
  // Read the persisted recovery branch before applying the default for newly created notifications.
  notifyConfig.relieveTopicProvider = alarmConfiguration.relieveNotifyProcessor
    ? alarmConfiguration.relieveNotifyProcessor.configuration?.topicProvider ?? 'alarm-device'
    : 'alarm-device-relieve'
  const propertyId = String(row.property ?? propertyIdOf(property ?? {}))
  const propertyName = String(row.propertyName ?? propertyNameOf(property ?? { id: propertyId }))
  const productId = String(row.templateId ?? '')
  const thingId = String(row.thingId ?? '')
  const deviceId = source === 'device' ? thingId : undefined

  return {
    key: String(row.id ?? `${source}:${productId}:${thingId}:${propertyId}`),
    id: row.id,
    name: String(processorConfig.alarmName ?? row.name ?? propertyName),
    source,
    targetId: source === 'product' ? productId : thingId,
    targetName,
    productId,
    productName: source === 'product' ? targetName : String(row.productName ?? ''),
    deviceId,
    property: propertyId,
    propertyName,
    propertyUnit: formatPropertyUnit(property?.valueType, symbols),
    level: normalizeLevel(processorConfig.alarmLevel),
    ...readCondition(alarmConfiguration.matcher)!,
    autoRelieve: Boolean(alarmConfiguration.relieveProcessor),
    relieveCondition: alarmConfiguration.relieveMatcher && !areComplementaryMatchers(alarmConfiguration.matcher, alarmConfiguration.relieveMatcher)
      ? readCondition(alarmConfiguration.relieveMatcher) : undefined,
    notificationConfigured: Boolean(row.notificationConfigured ?? isNotificationConfigured(notifyConfig)),
    notificationEnabled: Boolean(row.notificationEnabled ?? isNotificationEnabled(notifyConfig)),
    notification: notifyConfig,
    raw: row,
  }
}

export function toDeviceAlarmPageRow(row: ThingPropertyPreprocess, symbols?: PropertyUnitSymbols): DeviceAlarmRow | null {
  const source = normalizeAlarmSource(row)
  const productId = String(row.productId ?? row.templateId ?? '')
  const thingId = String(row.deviceId ?? row.thingId ?? '')
  const targetId = String(row.targetId ?? (source === 'product' ? productId : thingId))
  const targetName = String(
    row.targetName
    ?? (source === 'product' ? row.productName : row.deviceName)
    ?? targetId,
  )
  return toDeviceAlarmRow(
    {
      ...row,
      templateId: productId,
      thingId,
    },
    source,
    targetName,
    row.propertyName || row.propertyUnit
      ? { id: row.property, name: row.propertyName, valueType: { unit: row.propertyUnit } }
      : undefined,
    symbols,
  )
}

export function buildPreprocessPayload(form: DeviceAlarmFormModel) {
  const notification = buildNotifyConfig(form)
  const alarmProcessorConfiguration = {
    alarmName: form.name,
    alarmLevel: form.level,
  }
  const processors: Array<Record<string, any>> = [
    {
      provider: DEVICE_ALARM_PROCESSOR,
      configuration: alarmProcessorConfiguration,
    },
  ]
  if (notification) {
    processors.push({
      provider: NOTIFY_PROCESSOR,
      configuration: notification,
    })
  }

  const alarmConfiguration = {
    matcher: buildCondition(form),
    processors,
  }
  if (!form.autoRelieve) {
    return {
      thingType: 'device',
      provider: SIMPLE_PROCESSOR,
      configuration: alarmConfiguration,
    }
  }

  return {
    thingType: 'device',
    provider: COMPOSITE_PROCESSOR,
    configuration: {
      processors: [
        {
          provider: SIMPLE_PROCESSOR,
          configuration: alarmConfiguration,
        },
        {
          provider: SIMPLE_PROCESSOR,
          configuration: {
            matcher: buildCondition(recoveryCondition(form)),
            processors: [
              {
                provider: DEVICE_ALARM_RELIEVE_PROCESSOR,
                configuration: { ...alarmProcessorConfiguration },
              },
              ...(notification?.includeRelieve ? [{ provider: NOTIFY_PROCESSOR,
                configuration: { ...notification, event: 'relieve',
                  ...(form.notification.relieveTopicProvider === 'alarm-device' ? {} : { topicProvider: 'alarm-device-relieve' }),
                } }] : []),
            ],
          },
        },
      ],
    },
  }
}

/**
 * 只解析单个告警单元：历史 simple 告警，或自动解除生成的标准 composite。
 * 混合属性链由上层查找唯一单元，未知分支的编辑由完整配置编解码器拒绝。
 */
function parseDeviceAlarmConfiguration(row?: ThingPropertyPreprocess): DeviceAlarmConfiguration | undefined {
  if (!row || !isRecord(row.configuration)) return undefined
  if (row.provider === SIMPLE_PROCESSOR) {
    return parseAlarmBranch(row.configuration)
  }
  if (row.provider !== COMPOSITE_PROCESSOR) return undefined

  const branches = directProcessors(row.configuration)
  if (!branches || branches.length !== 2 || branches.some(item => item.provider !== SIMPLE_PROCESSOR)) {
    return undefined
  }
  const parsedBranches = branches.map(item => {
    const configuration = isRecord(item.configuration) ? item.configuration : undefined
    if (!configuration) return undefined
    return {
      alarm: parseAlarmBranch(configuration),
      relieve: parseRelieveBranch(configuration),
    }
  })
  const alarmBranches = parsedBranches.filter(item => item?.alarm)
  const relieveBranches = parsedBranches.filter(item => item?.relieve)
  if (alarmBranches.length !== 1 || relieveBranches.length !== 1) return undefined

  const alarm = alarmBranches[0]!.alarm!
  const relieve = relieveBranches[0]!.relieve!
  // 只允许独立解除模板这一已知差异，其余外部通知差异保持只读。
  if (relieve.notification) {
    const { event, topicProvider, ...configuration } = relieve.notification.configuration ?? {}
    const triggerConfiguration = { ...alarm.notifyProcessor?.configuration }
    if (topicProvider !== undefined && !(topicProvider === 'alarm-device-relieve' && !triggerConfiguration.topicProvider)) {
      configuration.topicProvider = topicProvider
    }
    if (event !== 'relieve' || !alarm.notifyProcessor?.configuration?.includeRelieve
      || !isEqual(configuration, triggerConfiguration)) return undefined
  } else if (alarm.notifyProcessor?.configuration?.includeRelieve) return undefined
  // 回显只判断结构；类型与互斥性在保存时结合物模型校验，枚举的有限值域不能按无限集合推断。
  return { ...alarm, relieveProcessor: relieve.processor, relieveMatcher: relieve.matcher, relieveNotifyProcessor: relieve.notification }
}

function parseAlarmBranch(configuration: Record<string, unknown>): DeviceAlarmConfiguration | undefined {
  const matcher = supportedMatcher(configuration.matcher)
  const processors = directProcessors(configuration)
  if (!matcher || !processors) return undefined
  const alarms = processors.filter(item => item.provider === DEVICE_ALARM_PROCESSOR)
  const notifications = processors.filter(item => item.provider === NOTIFY_PROCESSOR)
  if (alarms.length !== 1 || notifications.length > 1
    || processors.some(item => ![DEVICE_ALARM_PROCESSOR, NOTIFY_PROCESSOR, 'device-record'].includes(item.provider))) {
    return undefined
  }
  return {
    alarmProcessor: alarms[0],
    matcher,
    notifyProcessor: notifications[0],
  }
}

function parseRelieveBranch(configuration: Record<string, unknown>) {
  const matcher = supportedMatcher(configuration.matcher)
  const processors = directProcessors(configuration)
  if (!matcher || !processors || processors.length < 1 || processors.length > 2) return undefined
  const processor = processors[0]
  const notification = processors[1]
  return processor.provider === DEVICE_ALARM_RELIEVE_PROCESSOR && (!notification || notification.provider === NOTIFY_PROCESSOR)
    ? { matcher, processor, notification } : undefined
}

function directProcessors(configuration: Record<string, unknown>): Array<Record<string, any>> | undefined {
  if (!Array.isArray(configuration.processors) || !configuration.processors.every(isRecord)) return undefined
  return configuration.processors as Array<Record<string, any>>
}

function supportedMatcher(value: unknown): Record<string, any> | undefined {
  if (!isRecord(value) || !readCondition(value)) return undefined
  return value as Record<string, any>
}

export function areComplementaryMatchers(left: Record<string, any>, right: Record<string, any>): boolean {
  const condition = readCondition(left), recovery = readCondition(right)
  return Boolean(condition && recovery && JSON.stringify(buildCondition(invertCondition(condition))) === JSON.stringify(buildCondition(recovery)))
}

export function formatRelieveText(row: DeviceAlarmCondition & { propertyName?: string; relieveCondition?: DeviceAlarmCondition }, property: ThingModelProperty | undefined,
  t: (key: string, values?: Record<string, string | number>) => string) {
  return formatTriggerText({ ...row, ...(row.relieveCondition ?? invertCondition(row)) }, property, t)
}

export function formatTriggerText(row: DeviceAlarmCondition & { propertyName?: string }, property: ThingModelProperty | undefined,
  t: (key: string, values?: Record<string, string | number>) => string) {
  const lower = row.limit.lower ?? '-'
  const upper = row.limit.upper ?? '-'
  const propertyName = row.propertyName ? `${row.propertyName}` : ''
  if (row.trigger !== 'inside' && row.trigger !== 'outside') {
    const label = (value: unknown) => formatPropertyValue(value, property)
    const operator = ['in', 'nin'].includes(row.trigger) ? t(`DeviceAlarm.condition.${row.trigger}`) : conditionSymbols[row.trigger]
    const expected = ['in', 'nin'].includes(row.trigger) ? (row.values ?? []).map(label).join('、') : label(row.value)
    return `${propertyName}${propertyName ? ' ' : ''}${operator} ${expected}`
  }
  return row.trigger === 'inside'
    ? t('DeviceAlarm.triggerText.inside', { propertyName, lower, upper })
    : t('DeviceAlarm.triggerText.outside', { propertyName, lower, upper })
}

export function levelTone(level: DeviceAlarmLevel): 'error' | 'warning' | 'processing' | 'default' {
  if (level <= 2) return 'error'
  if (level === 3) return 'warning'
  if (level === 4) return 'processing'
  return 'default'
}

/** Use the same localized fallback until the configured alarm levels are available. */
export function defaultAlarmLevelOptions(t: (key: string) => string): AlarmLevelOption[] {
  return ['emergency', 'urgent', 'severity', 'ordinary', 'warn']
    .map((key, index) => ({ value: index + 1, label: t(`DeviceAlarm.level.${key}`) }))
}

export function createEmptyNotification() {
  return {
    enabled: false,
    includeRelieve: false,
    relieveTopicProvider: 'alarm-device-relieve' as const,
    userIds: [],
    channelProviders: [],
    parameters: {},
  }
}

export function getNotificationMessageMode(
  notification: Pick<DeviceAlarmNotificationConfig, 'parameters'>,
): DeviceAlarmNotificationMessageMode {
  return isRecord(notification.parameters?.template) ? 'custom' : 'default'
}

export function getNotificationMessageTemplate(
  notification: Pick<DeviceAlarmNotificationConfig, 'parameters'>,
): string {
  const template = notification.parameters?.template
  return isRecord(template) && typeof template.message === 'string' ? template.message : ''
}

export function setNotificationMessageTemplate(
  notification: DeviceAlarmNotificationConfig,
  message: string,
) {
  const parameters = notification.parameters ?? {}
  const template = isRecord(parameters.template) ? parameters.template : {}
  const {
    messageTemplate: _messageTemplate,
    ...rest
  } = parameters
  const definitions = Array.isArray(parameters.variableDefinitions) ? [...parameters.variableDefinitions] : []
  for (const id of notificationDateVariables) {
    if (message.includes(`\${${id}}`) && !definitions.some(item => item?.id === id)) {
      definitions.push({ id, type: 'date', format: notificationDateFormat })
    }
  }
  notification.parameters = {
    ...rest,
    template: {
      ...template,
      message,
    },
    ...(definitions.length ? { variableDefinitions: definitions } : {}),
  }
}

export function clearNotificationMessageTemplate(notification: DeviceAlarmNotificationConfig) {
  const {
    messageTemplate: _messageTemplate,
    template: _template,
    variableDefinitions: _variableDefinitions,
    ...rest
  } = notification.parameters ?? {}
  notification.parameters = rest
}

export function validateNotificationMessage(
  notification: Pick<DeviceAlarmNotificationConfig, 'parameters'>,
): 'required' | 'maxLength' | undefined {
  if (getNotificationMessageMode(notification) !== 'custom') return undefined
  const message = getNotificationMessageTemplate(notification)
  if (!message.trim()) return 'required'
  if (message.length > DEVICE_ALARM_NOTIFICATION_MESSAGE_MAX_LENGTH) return 'maxLength'
  return undefined
}

export function normalizeNotification(value: unknown): DeviceAlarmNotificationConfig {
  const source = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {}
  return {
    ...createEmptyNotification(),
    ...source,
    // 空通知配置不能被视为已启用；已有通知沿用后端省略 enabled 时的启用语义。
    enabled: source.enabled === undefined ? isNotificationConfigured(source) : Boolean(source.enabled),
    ...(Object.prototype.hasOwnProperty.call(source, 'channelRecipients') ? { channelRecipients: normalizeChannelRecipients(source.channelRecipients) } : {}),
    includeRelieve: source.includeRelieve === true,
    relieveTopicProvider: source.relieveTopicProvider === 'alarm-device' ? 'alarm-device' as const : 'alarm-device-relieve' as const,
    userIds: Array.isArray(source.userIds) ? source.userIds.map(String).filter(Boolean) : [],
    dimensions: Array.isArray(source.dimensions) ? source.dimensions : [],
    channelProviders: Array.isArray(source.channelProviders) ? source.channelProviders.map(String).filter(Boolean) : [],
    notifyChannelIds: Array.isArray(source.notifyChannelIds) ? source.notifyChannelIds.map(String).filter(Boolean) : [],
    fixedReceiverChannels: Array.isArray(source.fixedReceiverChannels)
      ? source.fixedReceiverChannels.filter((item: any) => item && typeof item.channelId === 'string' && typeof item.templateId === 'string').map((item: any) => ({ ...item })) : [],
    parameters: source.parameters && typeof source.parameters === 'object' && !Array.isArray(source.parameters)
      ? source.parameters
      : {},
  }
}

export function normalizeLevel(value: unknown): DeviceAlarmLevel {
  const level = Number(value)
  return Number.isInteger(level) && level >= 1 && level <= 5 ? level : 4
}

function toOptionalNumber(value: unknown): number | undefined {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : undefined
}

export function buildNotifyConfig(form: DeviceAlarmFormModel) {
  const notification = normalizeNotification(form.notification)
  if (!isNotificationConfigured(notification)) {
    return undefined
  }
  return {
    enabled: notification.enabled,
    includeRelieve: Boolean(form.autoRelieve && notification.includeRelieve),
    ...(notification.channelRecipients !== undefined ? { channelRecipients: normalizeChannelRecipients(notification.channelRecipients) } : {}),
    userIds: notification.channelRecipients !== undefined ? [] : [...notification.userIds],
    dimensions: [...(notification.dimensions ?? [])],
    channelProviders: [...notification.channelProviders],
    notifyChannelIds: [...(notification.notifyChannelIds ?? [])],
    ...(notification.fixedReceiverChannels?.length ? { fixedReceiverChannels: notification.fixedReceiverChannels.map(channel => ({ ...channel })) } : {}),
    ...(notification.personnelChannels?.length ? { personnelChannels: notification.personnelChannels.map(binding => ({ ...binding })) } : {}),
    parameters: { ...(notification.parameters ?? {}) },
  }
}

function isNotificationConfigured(notification: unknown) {
  return notificationIsConfigured(notification)
}

function isNotificationEnabled(notification: ReturnType<typeof normalizeNotification>) {
  return isNotificationConfigured(notification) && notification.enabled !== false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
