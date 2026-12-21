export type DeviceAlarmSource = 'product' | 'device'
export type DeviceAlarmTrigger = 'outside' | 'inside' | 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq' | 'in' | 'nin'
export type DeviceAlarmValue = string | number | boolean
export interface DeviceAlarmCondition {
  trigger: DeviceAlarmTrigger
  limit: DeviceAlarmLimit
  value?: DeviceAlarmValue | null
  values?: DeviceAlarmValue[]
}
export type DeviceAlarmLevel = number

export type EnumLike = string | {
  value?: string
  text?: string
  label?: string
  name?: string
}

export interface DeviceAlarmLimit {
  lower?: number
  upper?: number
}

export interface DeviceAlarmNotifyMethod {
  id: string
  providerId: string
  key: 'inbox' | 'sms' | 'email' | 'wechat' | 'dingtalk' | 'phone' | 'webhook' | 'telegram'
  label: string
  desc: string
  icon: string
  /** Accessible channel IDs are read only for persisted legacy selections. */
  channelIds?: string[]
  templates?: Record<'trigger' | 'relieve', 'ready' | 'missing' | 'unknown' | 'unneeded'>
  personnelChannels?: { providerId: string; trigger: string[]; relieve: string[] }
  /** Only confirmed notifier configurations narrow the selectable target kinds. */
  recipientKinds?: DeviceAlarmDimensionKind[]
  fixedReceiver?: DeviceAlarmFixedReceiver
}

export type DeviceAlarmDimensionKind = 'org' | 'role'
export interface DeviceAlarmRecipientSelection {
  channelId: string
  userId?: string
  dimension?: { type: string; id: string }
}

/** 固定接收方按通道实例保存，触发和解除各自绑定消息模板。 */
export interface DeviceAlarmFixedReceiver {
  channelId: string
  templateId: string
  relieveChannelId?: string
  relieveTemplateId?: string
}

export interface DeviceAlarmNotifyUser {
  id: string
  name: string
  username: string
  desc: string
  tag: string
}

/** Each personnel channel owns its recipient set; explicit IDs retain unmapped legacy selections. */
export interface DeviceAlarmChannelRecipients {
  providerId: string
  userIds: string[]
  dimensions?: Array<Record<string, unknown>>
  notifyChannelIds?: string[]
}

export interface DeviceAlarmNotificationConfig {
  enabled: boolean
  includeRelieve?: boolean
  /** Persisted legacy rules may still use the trigger provider for recovery. */
  relieveTopicProvider?: 'alarm-device' | 'alarm-device-relieve'
  userIds: string[]
  channelRecipients?: DeviceAlarmChannelRecipients[]
  dimensions?: Array<Record<string, unknown>>
  channelProviders: string[]
  notifyChannelIds?: string[]
  fixedReceiverChannels?: DeviceAlarmFixedReceiver[]
  personnelChannels?: Array<{ providerId: string; trigger: string[]; relieve: string[] }>
  parameters: Record<string, unknown>
}

export interface DeviceAlarmFormModel extends DeviceAlarmCondition {
  id?: string
  name: string
  source: DeviceAlarmSource
  targetId: string
  targetName?: string
  productId?: string
  productName?: string
  deviceId?: string
  property: string
  propertyName?: string
  propertyUnit?: string
  level: DeviceAlarmLevel
  autoRelieve: boolean
  relieveCondition?: DeviceAlarmCondition
  notification: DeviceAlarmNotificationConfig
}

export interface DeviceAlarmRow extends DeviceAlarmFormModel {
  key: string
  notificationConfigured?: boolean
  notificationEnabled?: boolean
  raw?: ThingPropertyPreprocess
}

export interface ThingModelValueType {
  type?: string
  unit?: string
  unitName?: string
  unitText?: string
  unitLabel?: string
  scale?: number
  maxLength?: number
  bodyType?: string
  format?: string
  trueText?: string
  falseText?: string
  elements?: Array<{ text?: string; value: string | number | boolean }>
  elementType?: ThingModelValueType
  properties?: ThingModelProperty[]
}

export interface ThingModelProperty {
  id?: string
  identifier?: string
  key?: string
  name?: string
  expands?: { groupId?: string; groupName?: string }
  alarmConfigured?: boolean
  dataType?: string
  valueType?: ThingModelValueType
  type?: string
}

export interface AlarmLevelOption {
  label: string
  value: DeviceAlarmLevel
}

export interface DeviceAlarmTargetOption {
  label: string
  value: string
  source: DeviceAlarmSource
  productId?: string
  productName?: string
  deviceId?: string
  metadata?: unknown
}

export interface DeviceAlarmTargetPage {
  data: DeviceAlarmTargetOption[]
  total: number
}

export interface ThingPropertyPreprocess {
  /** Missing persisted values retain the historical enabled behavior. */
  enabled?: boolean | null
  id?: string
  name?: string
  source?: DeviceAlarmSource | EnumLike
  targetId?: string
  targetName?: string
  productId?: string
  productName?: string
  deviceId?: string
  deviceName?: string
  templateId?: string
  thingId?: string
  property?: string
  propertyName?: string
  propertyUnit?: string
  notificationConfigured?: boolean
  notificationEnabled?: boolean
  notifyConfig?: Record<string, any>
  provider?: string
  configuration?: Record<string, any>
  state?: EnumLike | number
}

export interface DeviceAlarmPageResult {
  data: ThingPropertyPreprocess[]
  total: number
}

export interface DeviceAlarmLibraryTemplate {
  id: string
  name: string
  resourceId?: string
  version?: string
  manufacturer?: string
  model?: string
  productId?: string
  propertyPreprocessors: ThingPropertyPreprocess[]
}
