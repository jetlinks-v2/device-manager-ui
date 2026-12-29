import type { EChartsOption } from 'echarts'
import dayjs from 'dayjs'
import {
  computed,
  onScopeDispose,
  onActivated,
  onDeactivated,
  ref,
  shallowRef,
  watch,
  type PropType,
  type ExtractPropTypes,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { formatDeviceTrendAxisLabels } from '@device-manager-ui/utils/deviceTrend'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import { extractRows } from '../../../../../utils/managementRecords'
import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
type ChartRow = { time: number | string; value: number | string }
export const IotDevicePropertyMiniChartProps = {
  deviceId: { type: String, required: true },
  property: { type: Object as PropType<RealtimePropertyRow>, required: true },
} as const
export type IotDevicePropertyMiniChartProps = ExtractPropTypes<typeof IotDevicePropertyMiniChartProps>
/** 历史数据与实时点合并，图表实例、尺寸和销毁由公共 Echarts 组件维护。 */
export function useIotDevicePropertyMiniChart(props: Readonly<IotDevicePropertyMiniChartProps>) {
  const { t: $t } = useI18n()
  const request = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const chartRows = ref<ChartRow[]>([]),
    renderedRows = shallowRef<ChartRow[]>([])
  const REALTIME_CHART_REFRESH_INTERVAL = 10_000
  let realtimeChartTimer: ReturnType<typeof setTimeout> | undefined
  let lastRealtimeChartRenderAt = 0
  let active = true
  const isNumericProperty = computed(() =>
    ['int', 'float', 'double', 'long', 'number'].includes(
      props.property.valueType?.type || props.property.dataType || '',
    ),
  )
  const hasChartData = computed(() => renderedRows.value.length > 0)
  function getTimeRange() {
    const end = Date.now()
    return [dayjs(end).subtract(24, 'hour').valueOf(), end] as [number, number]
  }
  async function queryMiniChart() {
    if (!props.deviceId || !props.property.identifier) {
      request.invalidate()
      chartRows.value = []
      return
    }
    await request.run(
      () => (isNumericProperty.value ? queryNumericRows() : queryDiscreteRows()),
      (rows) => {
        chartRows.value = rows
      },
    )
  }
  async function queryNumericRows() {
    const [from, to] = getTimeRange()
    const resp: { result?: unknown } = await iotDeviceDetailRealApi.queryPropertyAggregation(props.deviceId, {
      columns: [
        {
          property: props.property.identifier,
          alias: props.property.identifier,
          agg: 'AVG',
        },
      ],
      query: {
        interval: '1h',
        format: 'yyyy-MM-dd HH:mm:ss',
        from,
        to,
      },
    })

    return extractRows(resp?.result)
      .map((item: Record<string, unknown>) => ({
        time: typeof item.time === 'number' || typeof item.time === 'string' ? item.time : '',
        value: Number(item[props.property.identifier]),
      }))
      .filter((item) => Number.isFinite(item.value))
      .reverse()
  }
  async function queryDiscreteRows() {
    const [from, to] = getTimeRange()
    const resp: { result?: unknown } = await iotDeviceDetailRealApi.queryPropertyData(
      props.deviceId,
      props.property.identifier,
      {
        pageIndex: 0,
        pageSize: 24,
        sorts: [{ name: 'timestamp', order: 'asc' }],
        terms: [
          {
            terms: [
              {
                column: 'timestamp',
                termType: 'btw',
                value: [from, to],
              },
            ],
          },
        ],
      },
    )

    return extractRows(resp?.result)
      .map((item: Record<string, unknown>): ChartRow | undefined => {
        const valueSource =
          item?.value && typeof item.value === 'object' && !Array.isArray(item.value)
            ? (item.value as Record<string, unknown>)
            : item
        const value = valueSource?.formatValue ?? valueSource?.value ?? item?.formatValue ?? item?.value
        const time = item?.timestamp ?? valueSource?.timestamp ?? item?.createTime ?? item?.time
        return value === undefined || value === null || (typeof time !== 'number' && typeof time !== 'string')
          ? undefined
          : {
              time,
              value: String(value),
            }
      })
      .filter((item): item is ChartRow => Boolean(item))
  }
  function getDisplayRows() {
    const rows = [...chartRows.value]
    const value = props.property.value
    if (value && value !== '--') {
      const time =
        props.property.updatedAt && props.property.updatedAt !== $t('IotDeviceDetail.detail.noReport')
          ? props.property.updatedAt
          : Date.now()
      rows.push({ time, value: isNumericProperty.value ? Number.parseFloat(value) : value })
    }
    return rows.filter((item) => !isNumericProperty.value || Number.isFinite(Number(item.value))).slice(-24)
  }
  function readThemeVar(name: string) {
    if (typeof window === 'undefined') return 'transparent'
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'transparent'
  }
  const chartOption = computed<EChartsOption>(() => {
    const rows = renderedRows.value
    const categories = isNumericProperty.value ? undefined : Array.from(new Set(rows.map((item) => String(item.value))))
    const data = isNumericProperty.value
      ? rows.map((item) => Number(item.value))
      : rows.map((item) => String(item.value))
    const axisTextColor = readThemeVar('--jet-theme-text-disabled')
    const axisLineColor = readThemeVar('--jet-theme-border-secondary')
    const lineColor = readThemeVar('--jet-theme-primary')
    const areaColor = readThemeVar('--jet-theme-primary-soft')

    return {
      grid: { top: 8, right: 8, bottom: 18, left: 28 },
      tooltip: {
        trigger: 'axis',
        formatter(params: { dataIndex?: number } | { dataIndex?: number }[]) {
          const rowIndex = (Array.isArray(params) ? params[0] : params)?.dataIndex ?? 0
          const row = rows[rowIndex]
          return $t('IotDeviceDetail.propertyChart.tooltip', {
            time: formatTime(row?.time),
            name: props.property.name,
            value: row?.value ?? $t('comm.table.empty-2'),
          })
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: formatDeviceTrendAxisLabels(
          rows.map((item) => item.time),
          '1h',
        ),
        axisLabel: { fontSize: 14, color: axisTextColor },
        axisLine: { lineStyle: { color: axisLineColor } },
        axisTick: { show: false },
      },
      yAxis: {
        type: isNumericProperty.value ? 'value' : 'category',
        data: categories,
        axisLabel: { fontSize: 14, color: axisTextColor },
        splitLine: { lineStyle: { color: axisLineColor } },
      },
      series: [
        {
          type: 'line',
          smooth: isNumericProperty.value,
          symbol: 'circle',
          symbolSize: 4,
          data,
          animationDurationUpdate: 260,
          animationEasingUpdate: 'cubicOut',
          lineStyle: { width: 2, color: lineColor },
          itemStyle: { color: lineColor },
          areaStyle: isNumericProperty.value ? { color: areaColor } : undefined,
        },
      ],
    }
  })
  function renderChart() {
    lastRealtimeChartRenderAt = Date.now()
    renderedRows.value = getDisplayRows()
  }
  function clearRealtimeChartTimer() {
    if (realtimeChartTimer) {
      clearTimeout(realtimeChartTimer)
      realtimeChartTimer = undefined
    }
  }
  function scheduleRealtimeChartRender() {
    if (!active) return
    const elapsed = Date.now() - lastRealtimeChartRenderAt
    if (elapsed >= REALTIME_CHART_REFRESH_INTERVAL) {
      clearRealtimeChartTimer()
      renderChart()
      return
    }
    if (!realtimeChartTimer) {
      realtimeChartTimer = setTimeout(() => {
        realtimeChartTimer = undefined
        renderChart()
      }, REALTIME_CHART_REFRESH_INTERVAL - elapsed)
    }
  }
  function formatTime(value?: number | string, pattern = 'YYYY-MM-DD HH:mm:ss') {
    if (!value) return $t('comm.table.empty-2')
    const time = dayjs(value)
    return time.isValid() ? time.format(pattern) : String(value)
  }
  watch(
    [() => props.deviceId, () => props.property.identifier, () => props.property.valueType?.type],
    () => {
      chartRows.value = []
      renderedRows.value = []
      void queryMiniChart()
    },
    { immediate: true },
  )
  watch(chartRows, renderChart, { deep: true })
  watch([() => props.property.value, () => props.property.updatedAt], scheduleRealtimeChartRender)
  onActivated(() => {
    active = true
    renderChart()
  })
  onDeactivated(() => {
    active = false
    clearRealtimeChartTimer()
  })
  onScopeDispose(() => {
    active = false
    clearRealtimeChartTimer()
  })
  return { $t, loading: request.loading, error: request.error, hasChartData, chartOption, queryMiniChart }
}
