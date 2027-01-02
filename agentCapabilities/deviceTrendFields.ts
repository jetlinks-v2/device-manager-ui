import i18n from '@jetlinks-web-core/locales'
import type { AiClientToolOutputField } from '@jetlinks-web-core/layout/components/AiChat/clientToolApi'

export const deviceTrendFieldLabels = (field: AiClientToolOutputField, locale: string) => {
  const t = (key: string) => i18n.global.t(key, {}, { locale })
  if (field.name === 'timestamp') return { label: t('DevicePropertyDataCapability.output.time') }
  switch (field.measure) {
    case 'online_rate': return { label: t('IotGeneralAgent.metrics.onlineRate') }
    case 'online_devices': return { label: t('IotGeneralAgent.metrics.onlineDevices'), unitLabel: t('IotDeviceGroups.unit.device') }
    case 'uplink_messages': return { label: t('IotGeneralAgent.metrics.uplinkMessages'), unitLabel: t('IotDeviceGroups.unit.message') }
  }
}

/** Home and general queries expose the same message metric to charts and reports. */
export const createDeviceMessageTrendFields = (): AiClientToolOutputField[] => [
  { name: 'timestamp', type: 'timestamp', role: 'temporal_dimension', axis: 'time', encoding: 'epoch-millis' },
  {
    name: 'value', type: 'integer', role: 'measure',
    label: i18n.global.t('IotGeneralAgent.metrics.uplinkMessages'), format: 'integer',
    measure: 'uplink_messages', unit: 'count',
    unitLabel: i18n.global.t('IotDeviceGroups.unit.message'), aggregation: 'sum',
  },
]
