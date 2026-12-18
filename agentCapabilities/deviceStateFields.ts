import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'

const t = (key: string) => i18n.global.t(`IotGeneralAgent.${key}`)

/** Shared display metadata. Each producer declares only the measures it actually returns. */
export const createDeviceStateFields = (): AiClientToolOutputField[] => [
  { name: 'total', type: 'integer', role: 'measure', label: t('metrics.totalDevices'), unit: 'count' },
  { name: 'online', type: 'integer', role: 'measure', label: t('metrics.onlineDevices'), unit: 'count' },
  { name: 'offline', type: 'integer', role: 'measure', label: t('metrics.offlineDevices'), unit: 'count' },
  { name: 'disabled', type: 'integer', role: 'measure', label: t('metrics.disabledDevices'), unit: 'count' },
  { name: 'noData', type: 'integer', role: 'measure', label: t('metrics.noDataDevices'), unit: 'count' },
  {
    name: 'onlineRate', type: 'number', role: 'measure', label: t('metrics.onlineRate'),
    format: 'percent', unit: 'percent',
  },
]
