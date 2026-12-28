import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'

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
