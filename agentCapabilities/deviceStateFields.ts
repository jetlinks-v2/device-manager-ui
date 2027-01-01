import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { domainAgentEnumValueType, resolveDomainAgentEnum } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'
import { sourceCount } from './devicePage'

export const formatDeviceInstant = (at: number, timeZone?: string) => new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23',
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'longOffset',
}).format(at)

export const deviceQueryLabel = (at: string, locale?: string) =>
  i18n.global.t('IotGeneralAgent.queriedAt', [at], { locale })

export const deviceStateScopeNote = (locale?: string) =>
  i18n.global.t('DashBoard.homeAgent.tool.deviceStats.help', {}, { locale })

const deviceScopes = ['iot', 'all'] as const
export type DeviceScope = typeof deviceScopes[number]

export const resolveDeviceScope = (value: unknown = 'all') =>
  resolveDomainAgentEnum(value, deviceScopes, { name: 'deviceScope' })

export const deviceScopeLabel = (scope: DeviceScope, locale?: string) => i18n.global.t(
  scope === 'iot' ? 'UnifiedDeviceList.iotScope' : 'DashBoard.homeAgent.tool.deviceStats.scope', {}, { locale },
)

export const createDeviceScopeInput = (required: boolean) => ({
  id: 'deviceScope',
  name: 'deviceScope',
  description: i18n.global.t('IotGeneralAgent.deviceScope'),
  required,
  valueType: domainAgentEnumValueType(deviceScopes),
})

const t = (key: string) => i18n.global.t(`IotGeneralAgent.${key}`)

export const deviceStateCount = (value: unknown) => {
  const count = sourceCount(value)
  if (count === undefined) throw new Error(t('errors.invalidStateCounts'))
  return count
}

/** All buckets must come from one state aggregation. Unrecognized states are still in the total. */
export const deviceStateSummary = (total: number, online: number, offline: number, disabled?: number) => {
  const nonOnline = total - online
  if (!Number.isSafeInteger(total) || offline + (disabled ?? 0) > nonOnline) {
    throw new Error(t('errors.invalidStateCounts'))
  }
  return { total, online, nonOnline, offline, disabled }
}

const countUnit = (locale?: string) => i18n.global.t('IotDeviceGroups.unit.device', {}, { locale })

const stateFieldKeys: Record<string, string> = {
  total: 'IotGeneralAgent.metrics.totalDevices',
  online: 'IotGeneralAgent.metrics.onlineDevices',
  nonOnline: 'IotGeneralAgent.metrics.nonOnlineDevices',
  offline: 'IotGeneralAgent.metrics.offlineDevices',
  disabled: 'IotGeneralAgent.metrics.disabledDevices',
  onlineRate: 'IotGeneralAgent.metrics.onlineRate',
}

export const deviceStateFieldLabels = (field: AiClientToolOutputField, locale?: string, dashboard = false) => {
  const key = dashboard && (field.name === 'total' || field.name === 'offline')
    ? `DashBoard.homeAgent.tool.deviceStats.${field.name}` : stateFieldKeys[field.name]
  if (!key) return undefined
  return {
    label: i18n.global.t(key, {}, { locale }),
    ...(field.unit === 'count' ? { unitLabel: countUnit(locale) } : {}),
  }
}

export const createDeviceStateFields = (dashboard = false): AiClientToolOutputField[] =>
  Object.keys(stateFieldKeys).map(name => {
    const field: AiClientToolOutputField = name === 'onlineRate'
      ? { name, type: 'number', role: 'measure', format: 'percent', unit: 'percent' }
      : { name, type: 'integer', role: 'measure', unit: 'count' }
    return { ...field, ...deviceStateFieldLabels(field, undefined, dashboard) }
  })
