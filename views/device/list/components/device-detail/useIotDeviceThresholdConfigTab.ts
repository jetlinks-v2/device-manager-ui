import type { DeviceThresholdRecord } from './deviceDetailRecords'
import type { ExtractPropTypes } from 'vue'
import { computed, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceTemplate } from '../../services/device-library/types'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import type { IotDevice } from '../../types'
import type { IotDeviceLibraryThingModelProperty } from '@device-manager-ui/views/device/shared/device-library/services/deviceLibrary.types'

type ThresholdSource = 'device' | 'product' | 'template' | 'none'
interface ThresholdRow {
  propertyId: string
  propertyName: string
  dataType: string
  configured: boolean
  source: ThresholdSource
  type?: string
  lower?: number
  upper?: number
  mode?: string
  description?: string
}
export const IotDeviceThresholdConfigTabProps = {
  device: {
    type: Object as PropType<IotDevice>,
    required: true,
  },
  productId: {
    type: String,
    default: '',
  },
  productTemplate: {
    type: Object as PropType<DeviceTemplate | null>,
    default: null,
  },
  fallbackProperties: {
    type: Array as PropType<IotDeviceLibraryThingModelProperty[]>,
    required: true,
  },
} as const
export type IotDeviceThresholdConfigTabProps = ExtractPropTypes<typeof IotDeviceThresholdConfigTabProps>

/** 管理设备ThresholdConfigTab的响应式展示状态与交互。 */
export function useIotDeviceThresholdConfigTab(props: Readonly<IotDeviceThresholdConfigTabProps>) {
  const { t: $t } = useI18n()
  const loading = ref(false)
  const rows = ref<ThresholdRow[]>([])
  const hintText = ref('')
  const modeOptions = computed(() => [
    { label: $t('IotDeviceDetail.threshold.modeOption.ignore'), value: 'ignore' },
    { label: $t('IotDeviceDetail.threshold.modeOption.record'), value: 'device-record' },
    { label: $t('IotDeviceDetail.threshold.modeOption.alarm'), value: 'device-alarm' },
    { label: $t('IotDeviceDetail.threshold.modeOption.recordAlarm'), value: 'record-alarm' },
  ])
  const apiReady = computed(() => Boolean(props.productId))
  const propertyMetaMap = computed(() => {
    const map = new Map<string, Omit<ThresholdRow, 'configured' | 'source' | 'type' | 'lower' | 'upper' | 'mode'>>()
    for (const item of props.fallbackProperties) {
      map.set(item.identifier, {
        propertyId: item.identifier,
        propertyName: item.name,
        dataType: item.dataType,
        description: item.description,
      })
    }
    for (const point of props.device.telemetry) {
      if (!map.has(point.key)) {
        map.set(point.key, {
          propertyId: point.key,
          propertyName: point.name,
          dataType: point.unit || !Number.isNaN(Number(point.value)) ? 'number' : 'string',
          description: point.hint,
        })
      }
    }
    return map
  })
  const candidateRows = computed<ThresholdRow[]>(() => {
    return Array.from(propertyMetaMap.value.values())
      .filter((item) => item.dataType === 'number')
      .map((item) => ({
        ...item,
        configured: false,
        source: 'none',
      }))
  })
  function sourceLabel(source: ThresholdSource) {
    if (source === 'device') return $t('IotDeviceDetail.threshold.source.device')
    if (source === 'product') return $t('IotDeviceDetail.threshold.source.product')
    if (source === 'template') return $t('IotDeviceDetail.threshold.source.template')
    return $t('IotDeviceDetail.common.unconfigured')
  }
  function modeText(mode?: string) {
    return modeOptions.value.find((item) => item.value === mode)?.label || '-'
  }
  function thresholdText(row: ThresholdRow) {
    if (row.type === 'number-range') {
      return `${row.lower ?? '-'} ~ ${row.upper ?? '-'}`
    }
    if (row.source === 'template') {
      return `${row.lower ?? '-'} ~ ${row.upper ?? '-'}`
    }
    return row.configured ? '-' : $t('IotDeviceDetail.common.unset')
  }
  function normalizeRecord(item: DeviceThresholdRecord, source: 'device' | 'product'): ThresholdRow {
    const propertyId = item?.property || item?.propertyId || item?.id || ''
    const matcher = item?.configuration?.matcher || {}
    const processors = item?.configuration?.processors || []
    const property = propertyMetaMap.value.get(propertyId)
    const modeProviders = processors.map((i) => i.provider)
    const mode =
      modeProviders.includes('device-record') && modeProviders.includes('device-alarm')
        ? 'record-alarm'
        : modeProviders[0]

    return {
      propertyId,
      propertyName: property?.propertyName || propertyId,
      dataType: property?.dataType || 'number',
      description: property?.description,
      configured: true,
      source,
      type: matcher?.provider,
      lower: matcher?.configuration?.min,
      upper: matcher?.configuration?.max,
      mode,
    }
  }
  function buildTemplateRows(): ThresholdRow[] {
    return props.fallbackProperties.map((item) => {
      const rangeText = item.expandedConfig.deviationConfig.normalRange || ''
      const [lowerRaw, upperRaw] = rangeText.split('~').map((value) => value?.trim() || '')
      return {
        propertyId: item.identifier,
        propertyName: item.name,
        dataType: item.dataType,
        configured: Boolean(rangeText && rangeText !== '-'),
        source: 'template',
        lower: Number.parseFloat(lowerRaw),
        upper: Number.parseFloat((upperRaw || '').split(' ')[0] || ''),
        description: item.expandedConfig.deviationConfig.description || item.description,
      }
    })
  }
  async function loadRows() {
    if (!apiReady.value) {
      rows.value = buildTemplateRows()
      hintText.value = $t('IotDeviceDetail.threshold.templateHint')
      return
    }

    loading.value = true
    hintText.value = ''
    try {
      const queryParams = {
        paging: false,
        sorts: [{ name: 'id', order: 'desc' }],
      }

      const [deviceResp, productResp] = await Promise.all([
        iotDeviceDetailRealApi.queryDeviceThresholdList(props.productId!, props.device.id, queryParams),
        iotDeviceDetailRealApi.queryProductThresholdList(props.productId!, queryParams),
      ])

      const deviceList = Array.isArray(deviceResp?.result) ? deviceResp.result : deviceResp?.result?.data || []
      const productList = Array.isArray(productResp?.result) ? productResp.result : productResp?.result?.data || []

      const productMap = new Map<string, ThresholdRow>(
        productList.map((item: DeviceThresholdRecord): [string, ThresholdRow] => {
          const row = normalizeRecord(item, 'product')
          return [row.propertyId, row]
        }),
      )

      const deviceMap = new Map<string, ThresholdRow>(
        deviceList.map((item: DeviceThresholdRecord): [string, ThresholdRow] => {
          const row = normalizeRecord(item, 'device')
          return [row.propertyId, row]
        }),
      )

      const mergedKeys = new Set<string>([
        ...candidateRows.value.map((item) => item.propertyId),
        ...productMap.keys(),
        ...deviceMap.keys(),
      ])

      rows.value = Array.from(mergedKeys).map((propertyId) => {
        return (
          deviceMap.get(propertyId) ||
          productMap.get(propertyId) ||
          candidateRows.value.find((item) => item.propertyId === propertyId) || {
            propertyId,
            propertyName: propertyId,
            dataType: 'number',
            configured: false,
            source: 'none' as const,
          }
        )
      })
    } catch (error) {
      rows.value = buildTemplateRows()
      hintText.value = $t('IotDeviceDetail.threshold.fallbackHint')
    } finally {
      loading.value = false
    }
  }
  watch(
    () => [props.device.id, props.productId, props.fallbackProperties.length] as const,
    () => {
      loadRows()
    },
    { immediate: true },
  )
  return { $t, rows, hintText, sourceLabel, modeText, thresholdText }
}
