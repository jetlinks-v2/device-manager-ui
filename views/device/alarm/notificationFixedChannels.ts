import type { DeviceAlarmNotifyMethod } from './types'
import { hasTemplateBinding, verifiedTemplateState } from './notificationTemplateStatus'

type RecordValue = Record<string, unknown>
const record = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {}
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const enabled = (value: unknown) => !value || (record(value).value ?? value) === 'enabled'
const binding = (channel: RecordValue) => record(channel.channelConfiguration)

// 这两类渠道的目标由配置或模板指定，钉钉还需区分工作通知与群机器人。
const fixedProviders = new Map<string, Pick<DeviceAlarmNotifyMethod, 'key' | 'icon'>>([
  ['notifier-webhook', { key: 'webhook', icon: 'ApiOutlined' }],
  ['notifier-telegram', { key: 'telegram', icon: 'SendOutlined' }],
])
export function isFixedNotificationChannel(channel: RecordValue, notifiers: ReadonlyMap<string, RecordValue>): boolean {
  if (fixedProviders.has(text(channel.channelProvider))) return true
  const config = notifiers.get(text(binding(channel).notifierId))
  return config?.type === 'dingTalk' && config.provider === 'dingTalkRobotWebHook'
}

/** 每个固定接收方保留自己的实例和主题模板，混选时不会进入人员投递分支。 */
export function fixedNotificationMethods(providers: RecordValue[], details: ReadonlyMap<string, unknown>, notifiers: ReadonlyMap<string, RecordValue>): DeviceAlarmNotifyMethod[] {
  const channels = providers.flatMap(provider => (Array.isArray(provider.channels) ? provider.channels : []).map(record)
    .filter((channel: RecordValue) => channel.id && enabled(channel.state) && hasTemplateBinding(channel))
    .map((channel: RecordValue) => ({ channel, provider })))
  const fixed = channels.filter(({ channel }) => isFixedNotificationChannel(channel, notifiers))
  return fixed.filter(({ provider }) => provider.provider === 'alarm-device').map<DeviceAlarmNotifyMethod>(({ channel, provider }) => {
    const config = binding(channel)
    const providerId = text(channel.channelProvider)
    // 只连接同一通知配置的解除模板；多个候选时按实例 key 消除歧义。
    const candidates = fixed.filter(item => item.provider.provider === 'alarm-device-relieve'
      && item.channel.channelProvider === channel.channelProvider
      && binding(item.channel).notifierId === config.notifierId)
    const recovery = candidates.length === 1 ? candidates[0]
      : candidates.find(item => channel.channelKey && item.channel.channelKey === channel.channelKey)
    return {
      id: text(channel.id), providerId,
      ...(fixedProviders.get(providerId) ?? { key: 'dingtalk', icon: 'DingdingOutlined' }),
      label: text(channel.name) || text(notifiers.get(text(config.notifierId))?.name) || text(channel.id),
      desc: '',
      templates: {
        trigger: verifiedTemplateState(details.get(text(provider.id)), channel),
        relieve: recovery ? verifiedTemplateState(details.get(text(recovery.provider.id)), recovery.channel) : 'missing',
      },
      fixedReceiver: {
        channelId: text(channel.id), templateId: text(config.templateId),
        ...(recovery ? { relieveChannelId: text(recovery.channel.id), relieveTemplateId: text(binding(recovery.channel).templateId) } : {}),
      },
    }
  })
}
