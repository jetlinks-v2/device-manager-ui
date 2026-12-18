import type { DeviceAlarmFormModel } from './types'

export const notificationMessageVariables = [
  'targetId', 'targetName', 'productId', 'productName', 'alarmConfigName', 'property', 'propertyName',
  'propertyValue', 'propertyValueText', 'propertyUnit', 'event', 'eventText', 'level', 'levelText',
  'alarmTime', 'relieveTime', 'notifyTime',
].map(id => ({ id, labelKey: `DeviceAlarm.notification.variable.${id}` }))

export const notificationDateVariables = ['alarmTime', 'relieveTime', 'notifyTime']
export const notificationDateFormat = 'yyyy-MM-dd HH:mm:ss'
type Translate = (key: string, values?: Record<string, unknown>) => string

export function createDefaultNotificationMessageTemplate(t: Translate): string {
  // 语言包中的 $ 是普通文本，只将 {变量} 回填，保留原有 ${变量} 语法。
  return t('DeviceAlarm.messageTemplate.default', Object.fromEntries(
    notificationMessageVariables.map(({ id }) => [id, `{${id}}`]),
  ))
}

/** 预览只代入已配置字段；实时值和发生时间由实际通知填充。 */
export function renderNotificationMessagePreview(template: string, model: DeviceAlarmFormModel, t: Translate, event: 'trigger' | 'relieve') {
  const level = ['emergency', 'urgent', 'severity', 'ordinary', 'warn'][model.level - 1] || 'ordinary'
  const values: Record<string, string | number | undefined> = {
    targetId: model.deviceId || model.targetId,
    targetName: model.targetName,
    productId: model.productId,
    productName: model.productName,
    alarmConfigName: model.name,
    property: model.property,
    propertyName: model.propertyName || model.property,
    propertyUnit: model.propertyUnit,
    event,
    eventText: t(`DeviceAlarm.notification.preview.${event}`),
    level: model.level,
    levelText: t(`DeviceAlarm.level.${level}`),
  }
  return template.replace(/\$\{([^}]+)}/g, (token, id: string) => {
    const value = values[id]
    return value == null || value === '' ? token : String(value)
  })
}
