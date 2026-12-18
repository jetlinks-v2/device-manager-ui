import type { ExtractPropTypes, SetupContext } from 'vue'
import { computed, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  SimulatorActionMode,
  SimulatorDirection,
  SimulatorLog,
  SimulatorPreset,
  SimulatorSession,
  SimulatorStatus,
  SimulatorTrace,
} from './iotDeviceDetail.types'

export const IotDeviceSimulatorTabProps = {
  session: {
    type: Object as PropType<SimulatorSession>,
    required: true,
  },
  activeMode: {
    type: String as PropType<SimulatorActionMode>,
    required: true,
  },
  activePreset: {
    type: Object as PropType<SimulatorPreset | undefined>,
    default: undefined,
  },
  target: {
    type: String,
    required: true,
  },
  payload: {
    type: String,
    required: true,
  },
  paused: {
    type: Boolean,
    required: true,
  },
  drawerOpen: {
    type: Boolean,
    required: true,
  },
  selectedTrace: {
    type: Object as PropType<SimulatorTrace | undefined>,
    default: undefined,
  },
  traceLogs: {
    type: Array as PropType<SimulatorLog[]>,
    required: true,
  },
  generatedAlarms: {
    type: Number,
    required: true,
  },
  targetLabel: {
    type: String,
    required: true,
  },
} as const
export type IotDeviceSimulatorTabProps = ExtractPropTypes<typeof IotDeviceSimulatorTabProps>
export type IotDeviceSimulatorTabEvents = {
  'update:target': [value: string]
  'update:payload': [value: string]
  'update:paused': [value: boolean]
  'update:drawerOpen': [value: boolean]
  'select-preset': [mode: SimulatorActionMode]
  'reset-payload': []
  'open-trace': [traceId: string]
}

/** 管理设备SimulatorTab的响应式展示状态与交互。 */
export function useIotDeviceSimulatorTab(
  props: Readonly<IotDeviceSimulatorTabProps>,
  emit: SetupContext<IotDeviceSimulatorTabEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const modeOptions = computed(() =>
    props.session.presets.map((preset) => ({
      label: preset.label,
      value: preset.mode,
    })),
  )
  const targetOptions = computed(
    () =>
      props.activePreset?.targetOptions.map((option) => ({
        label: option.label,
        value: option.key,
      })) ?? [],
  )
  function formatTime(value: string) {
    return value || '-'
  }
  function statusLabel(status: SimulatorStatus) {
    const map: Record<SimulatorStatus, string> = {
      success: $t('IotDeviceDetail.common.status.success'),
      running: $t('IotDeviceDetail.common.status.running'),
      failed: $t('IotDeviceDetail.common.status.failed'),
      waiting: $t('IotDeviceDetail.common.status.waiting'),
    }
    return map[status]
  }
  function directionLabel(direction: SimulatorDirection) {
    return direction === 'uplink'
      ? $t('IotDeviceDetail.simulator.direction.uplink')
      : $t('IotDeviceDetail.simulator.direction.downlink')
  }
  return { $t, modeOptions, targetOptions, formatTime, statusLabel, directionLabel }
}
