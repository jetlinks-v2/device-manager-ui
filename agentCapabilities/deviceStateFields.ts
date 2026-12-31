import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'
import { domainAgentEnumValueType, resolveDomainAgentEnum } from '@jetlinks-web-core/layout/components/AiChat/domainAgentTools'

export const formatDeviceInstant = (at: number, timeZone?: string) => new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hourCycle: 'h23',
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'longOffset',
}).format(at)

export const deviceQueryLabel = (at: string, locale?: string) =>
  i18n.global.t('IotGeneralAgent.queriedAt', [at], { locale })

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
  description: deviceScopes.map(scope => `${scope} = ${deviceScopeLabel(scope)}`).join(', '),
  required,
  valueType: domainAgentEnumValueType(deviceScopes),
})

const t = (key: string) => i18n.global.t(`IotGeneralAgent.${key}`)

const countUnit = (locale?: string) => i18n.global.t('IotDeviceGroups.unit.device', {}, { locale })

export const deviceStateUnitLabels = (field: AiClientToolOutputField, locale: string) =>
  field.unit === 'count' ? { unitLabel: countUnit(locale) } : undefined

const countField = (name: string, label: string): AiClientToolOutputField => ({
  name, type: 'integer', role: 'measure', label, unit: 'count', unitLabel: countUnit(),
})

/** Shared display metadata. Each producer declares only the measures it actually returns. */
export const createDeviceStateFields = (): AiClientToolOutputField[] => [
  countField('total', t('metrics.totalDevices')),
  countField('online', t('metrics.onlineDevices')),
  countField('offline', t('metrics.offlineDevices')),
  countField('disabled', t('metrics.disabledDevices')),
  countField('noData', t('metrics.noDataDevices')),
  {
    name: 'onlineRate', type: 'number', role: 'measure', label: t('metrics.onlineRate'),
    format: 'percent', unit: 'percent',
  },
]
