import type { SetupContext } from 'vue'
import { computed, ref, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  RealtimeAccessMode,
  RealtimeEventLevel,
  RealtimeEventRow,
  RealtimePropertyRow,
  RealtimeServiceRow,
} from './iotDeviceDetail.types'

interface HistoryRow {
  id: string
  reportedAt: string
  value: string
  unit?: string
  quality: string
  tone: RealtimePropertyRow['tone']
  source: string
}

export const IotDeviceRuntimeTabProps = {
  subscribeText: {
    type: String,
    required: true,
  },
  properties: {
    type: Array as PropType<RealtimePropertyRow[]>,
    required: true,
  },
  filteredProperties: {
    type: Array as PropType<RealtimePropertyRow[]>,
    required: true,
  },
  events: {
    type: Array as PropType<RealtimeEventRow[]>,
    required: true,
  },
  services: {
    type: Array as PropType<RealtimeServiceRow[]>,
    required: true,
  },
  keyword: {
    type: String,
    required: true,
  },
  accessFilter: {
    type: String as PropType<'all' | RealtimeAccessMode>,
    required: true,
  },
} as const

export type IotDeviceRuntimeTabEvents = {
  'update:keyword': [value: string]
  'update:accessFilter': [value: 'all' | RealtimeAccessMode]
}

/** 管理设备RuntimeTab的响应式展示状态与交互。 */
export function useIotDeviceRuntimeTab(emit: SetupContext<IotDeviceRuntimeTabEvents>['emit']) {
  const { t: $t } = useI18n()
  const historyDrawerOpen = ref(false)
  const selectedHistoryProperty = ref<RealtimePropertyRow | null>(null)
  const historyPage = ref(1)
  const historyPageSize = ref(8)
  const historyPageSizeOptions = [8, 12, 20] as const
  const antHistoryPageSizeOptions = historyPageSizeOptions.map(String)
  const accessFilterOptions = [
    { label: $t('IotDeviceDetail.runtime.filter.all'), value: 'all' },
    { label: $t('IotDeviceDetail.runtime.filter.read'), value: 'read' },
    { label: $t('IotDeviceDetail.runtime.filter.readwrite'), value: 'readwrite' },
    { label: $t('IotDeviceDetail.runtime.filter.write'), value: 'write' },
  ]
  const historyRows = computed(() => {
    if (!selectedHistoryProperty.value) return []
    return buildHistoryRows(selectedHistoryProperty.value)
  })
  const historyTotalPages = computed(() => Math.max(1, Math.ceil(historyRows.value.length / historyPageSize.value)))
  const pagedHistoryRows = computed(() => {
    const start = (historyPage.value - 1) * historyPageSize.value
    return historyRows.value.slice(start, start + historyPageSize.value)
  })
  const historyDrawerTitle = computed(() =>
    selectedHistoryProperty.value
      ? $t('IotDeviceDetail.runtime.historyTitle', { name: selectedHistoryProperty.value.name })
      : $t('IotDeviceDetail.runtime.historyData'),
  )
  const historyDrawerSub = computed(() =>
    selectedHistoryProperty.value ? selectedHistoryProperty.value.identifier : '',
  )
  watch([historyPageSize, selectedHistoryProperty], () => {
    historyPage.value = 1
  })
  watch(historyTotalPages, (total) => {
    if (historyPage.value > total) historyPage.value = total
  })
  function accessModeLabel(mode: RealtimeAccessMode) {
    if (mode === 'readwrite') return 'R/W'
    if (mode === 'write') return 'W'
    if (mode === 'none') return '-'
    return 'R'
  }
  function showHistoryTotal(total: number, range: [number, number]) {
    return total
      ? $t('IotDeviceDetail.common.pageTotal', { start: range[0], end: range[1], total })
      : $t('IotDeviceDetail.common.zeroItems')
  }
  function eventLevelLabel(level: RealtimeEventLevel) {
    if (level === 'critical') return $t('IotDeviceDetail.common.level.critical')
    if (level === 'major') return $t('IotDeviceDetail.common.level.major')
    return $t('IotDeviceDetail.common.level.info')
  }
  function openHistoryDrawer(item: RealtimePropertyRow) {
    selectedHistoryProperty.value = item
    historyPage.value = 1
    historyDrawerOpen.value = true
  }
  function buildHistoryRows(item: RealtimePropertyRow): HistoryRow[] {
    const numericValue = Number.parseFloat(item.value)
    const isNumeric = !Number.isNaN(numericValue)
    const minuteSteps = [1, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 960, 1200, 1440]

    return minuteSteps.map((minutes, index) => {
      const value = isNumeric
        ? formatNumericHistoryValue(numericValue, index)
        : formatEnumHistoryValue(item.value, index)
      const tone = index < 2 ? item.tone : index % 7 === 0 ? 'warning' : 'normal'
      return {
        id: `${item.id}-history-${index}`,
        reportedAt: formatHistoryTime(minutes),
        value,
        unit: item.unit,
        quality: qualityLabel(tone),
        tone,
        source:
          index % 3 === 0
            ? $t('IotDeviceDetail.runtime.source.deviceReport')
            : $t('IotDeviceDetail.runtime.source.platformPoll'),
      }
    })
  }
  function formatNumericHistoryValue(base: number, index: number) {
    const deltaPattern = [0, -1.4, -0.8, 0.6, 1.2, -1.1, 0.4, 1.7]
    const value = base + (deltaPattern[index % deltaPattern.length] ?? 0)
    return Number.isInteger(base) ? String(Math.round(value)) : value.toFixed(1)
  }
  function formatEnumHistoryValue(value: string, index: number) {
    if (index === 0) return value
    if (/报警|告警|预警/.test(value)) return index % 5 === 0 ? $t('IotDeviceDetail.common.status.normal') : value
    return value
  }
  function formatHistoryTime(minutes: number) {
    if (minutes < 60) return $t('IotDeviceDetail.common.time.minutesAgo', { count: minutes })
    if (minutes < 1440) return $t('IotDeviceDetail.common.time.hoursAgo', { count: Math.round(minutes / 60) })
    return $t('IotDeviceDetail.common.time.oneDayAgo')
  }
  function qualityLabel(tone: RealtimePropertyRow['tone']) {
    if (tone === 'critical') return $t('IotDeviceDetail.common.quality.exception')
    if (tone === 'warning') return $t('IotDeviceDetail.common.quality.warning')
    if (tone === 'stale') return $t('IotDeviceDetail.common.quality.stale')
    return $t('IotDeviceDetail.common.quality.normal')
  }
  return {
    $t,
    historyDrawerOpen,
    selectedHistoryProperty,
    historyPage,
    historyPageSize,
    antHistoryPageSizeOptions,
    accessFilterOptions,
    historyRows,
    pagedHistoryRows,
    historyDrawerTitle,
    historyDrawerSub,
    accessModeLabel,
    showHistoryTotal,
    eventLevelLabel,
    openHistoryDrawer,
  }
}
