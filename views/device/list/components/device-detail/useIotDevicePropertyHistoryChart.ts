import { useDeviceRequestSession } from '../../hooks/useDeviceRequestSession'
import type { ExtractPropTypes } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { computed, onActivated, onDeactivated, onScopeDispose, type PropType, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '@device-manager-ui/api/deviceDetail'
import { extractRows } from '../../../../../utils/managementRecords'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'

export const IotDevicePropertyHistoryChartProps = {
  deviceId: { type: String, required: true },
  property: { type: Object as PropType<RealtimePropertyRow | null>, default: null },
  timeRange: { type: Array as PropType<Dayjs[]>, default: undefined },
} as const
export type IotDevicePropertyHistoryChartProps = ExtractPropTypes<typeof IotDevicePropertyHistoryChartProps>

/**
 * 本会话维护图表周期、聚合和数据，设备、标识、类型或时间端点变化时重算周期并查询。
 * 选择周期/聚合直接重查；参数切换、停用和销毁清图，Session 隔离旧成功、错误与 finally。
 * 恢复时按当前范围补查，首次激活不重复加载。
 */
export function useIotDevicePropertyHistoryChart(props: Readonly<IotDevicePropertyHistoryChartProps>) {
  const { t: $t } = useI18n()
  const active = ref(true)
  const cycle = ref('')
  const agg = ref('AVG')
  const request = useDeviceRequestSession(() => $t('UnifiedDeviceList.loadFailed'))
  const { loading, error } = request
  const chartsList = ref<Array<{ year: number | string; value: number | string | undefined; type: string }>>([])
  const periodOptions = ref<Array<{ label: string; value: string }>>([])
  const isNumericProperty = computed(() =>
    ['int', 'float', 'double', 'long'].includes(props.property?.valueType?.type || ''),
  )
  const timeValues = computed<[number, number] | undefined>(() => {
    if (!props.timeRange?.[0]?.isValid() || !props.timeRange[1]?.isValid()) return undefined
    return [props.timeRange[0].valueOf(), props.timeRange[1].valueOf()]
  })
  function updatePeriodOptions() {
    const times = timeValues.value
    if (!times) return
    const diffInMinutes = dayjs(times[1]).diff(dayjs(times[0]), 'minute')
    if (diffInMinutes < 60) {
      periodOptions.value = isNumericProperty.value
        ? [
            { label: $t('IotDeviceDetail.propertyChart.rawData'), value: '*' },
            { label: $t('IotDeviceDetail.propertyChart.minute'), value: '1m' },
          ]
        : [{ label: $t('IotDeviceDetail.propertyChart.minute'), value: '1m' }]
      cycle.value = isNumericProperty.value ? '*' : '1m'
    } else if (diffInMinutes < 1440) {
      periodOptions.value = isNumericProperty.value
        ? [
            { label: $t('IotDeviceDetail.propertyChart.rawData'), value: '*' },
            { label: $t('IotDeviceDetail.propertyChart.minute'), value: '1m' },
            { label: $t('IotDeviceDetail.propertyChart.hour'), value: '1h' },
          ]
        : [
            { label: $t('IotDeviceDetail.propertyChart.minute'), value: '1m' },
            { label: $t('IotDeviceDetail.propertyChart.hour'), value: '1h' },
          ]
      cycle.value = isNumericProperty.value ? '*' : '1m'
    } else if (diffInMinutes < 43200) {
      periodOptions.value = [
        { label: $t('IotDeviceDetail.propertyChart.hour'), value: '1h' },
        { label: $t('IotDeviceDetail.propertyChart.day'), value: '1d' },
      ]
      cycle.value = '1h'
    } else {
      periodOptions.value = [
        { label: $t('IotDeviceDetail.propertyChart.day'), value: '1d' },
        { label: $t('IotDeviceDetail.propertyChart.week'), value: '1w' },
      ]
      cycle.value = '1d'
    }
  }
  async function queryCharts() {
    chartsList.value = []
    error.value = ''
    if (!active.value || !props.deviceId || !props.property?.identifier || !timeValues.value || !cycle.value) {
      request.invalidate()
      return
    }
    await request.run(
      cycle.value === '*' && isNumericProperty.value ? queryRawCharts : queryAggCharts,
      (rows) => {
        chartsList.value = rows ?? []
      },
    )
  }

  async function queryAggCharts() {
    const property = props.property
    const times = timeValues.value
    if (!property || !times) return

    const resp: { result?: unknown } = await iotDeviceDetailRealApi.queryPropertyAggregation(props.deviceId, {
      columns: [
        {
          property: property.identifier,
          alias: property.identifier,
          agg: isNumericProperty.value ? agg.value : 'COUNT',
        },
      ],
      query: {
        interval: cycle.value,
        format: cycle.value === '1d' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss',
        from: times[0],
        to: times[1],
      },
    })
    const rows = extractRows(resp?.result)
      .map((item: Record<string, unknown>) => {
        const value = getAggregationValue(item, property.identifier)
        return {
          ...item,
          year: typeof item.time === 'string' || typeof item.time === 'number' ? item.time : '',
          value: value === undefined || value === null || value === '' ? undefined : Number(value),
          type: property.name || property.identifier,
        }
      })
      .reverse()
    return withBoundaryRows(rows, property, times)
  }
  async function queryRawCharts() {
    const property = props.property
    const times = timeValues.value
    if (!property || !times) return

    const resp: { result?: unknown } = await iotDeviceDetailRealApi.queryPropertyNoPaging(
      props.deviceId,
      property.identifier,
      {
        paging: false,
        terms: [
          {
            column: 'timestamp$BTW',
            value: times,
            type: 'and',
          },
        ],
        sorts: [{ name: 'timestamp', order: 'asc' }],
      },
    )
    const rows = extractRows(resp?.result).map((item: Record<string, unknown>) => ({
      ...item,
      year: typeof item.timestamp === 'string' || typeof item.timestamp === 'number' ? item.timestamp : '',
      value: typeof item.value === 'number' || typeof item.value === 'string' ? item.value : undefined,
      type: property.name || property.identifier,
    }))
    return withBoundaryRows(rows, property, times)
  }
  function withBoundaryRows(
    rows: Array<{ year: number | string; value: number | string | undefined; type: string }>,
    property: RealtimePropertyRow,
    times: [number, number],
  ) {
    // 只有真实数据才补首尾时间点，避免空结果被两个占位点误判为有图。
    if (!rows.some(row => row.value != null && row.value !== '' && !Number.isNaN(row.value))) return []
    const nextRows = [...rows]
    const beginTime =
      cycle.value === '*'
        ? times[0]
        : cycle.value === '1d'
          ? dayjs(times[0]).format('YYYY-MM-DD')
          : dayjs(times[0]).format('YYYY-MM-DD HH:mm:ss')
    const endTime =
      cycle.value === '*'
        ? times[1]
        : cycle.value === '1d'
          ? dayjs(times[1]).format('YYYY-MM-DD')
          : dayjs(times[1]).format('YYYY-MM-DD HH:mm:ss')

    if (!nextRows[0]?.year || !isSameChartTime(nextRows[0].year, beginTime)) {
      nextRows.unshift({ year: beginTime, value: undefined, type: property.name || property.identifier })
    }
    const last = nextRows[nextRows.length - 1]
    if (!last?.year || !isSameChartTime(last.year, endTime)) {
      nextRows.push({ year: endTime, value: undefined, type: property.name || property.identifier })
    }
    return nextRows
  }
  function isSameChartTime(value: number | string, target: number | string) {
    if (typeof value === 'number' && typeof target === 'number') return value === target
    return String(value) === String(target)
  }
  const values = computed(() => chartsList.value.map(item => normalizeSeriesValue(item.value)))
  function isolated(index: number) {
    const data = values.value
    return data[index] != null && data[index - 1] == null && data[index + 1] == null
  }
  const chartOption = computed(() => ({
    grid: { top: 48, right: 48, bottom: 72, left: 56 },
    xAxis: {
      type: 'category',
      data: chartsList.value.map((item) => formatChartTime(item.year)),
      name: $t('IotDeviceDetail.runtime.time'),
      boundaryGap: true,
    },
    yAxis: {
      type: 'value',
      name: chartsList.value[0]?.type,
    },
    dataZoom: [
      { type: 'inside', start: 0, end: 100 },
      { start: 0, end: 100 },
    ],
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value: unknown) => formatChartValue(value),
    },
    series: [
      {
        data: values.value,
        type: 'line',
        symbol: 'circle',
        showSymbol: values.value.some((_, index) => isolated(index)),
        showAllSymbol: true,
        symbolSize: (_: unknown, { dataIndex }: { dataIndex: number }) => isolated(dataIndex) ? 5 : 0,
        connectNulls: false,
        areaStyle: { opacity: 0.08 },
      },
    ],
  }))
  function getAggregationValue(item: Record<string, unknown>, property: string) {
    const candidates = [
      property,
      `${property}_${agg.value}`,
      `${property}$${agg.value}`,
      `${property}_${agg.value.toLowerCase()}`,
      `${property}$${agg.value.toLowerCase()}`,
      agg.value,
      agg.value.toLowerCase(),
      'value',
      'numberValue',
    ]
    for (const key of candidates) {
      const value = item?.[key]
      if (value !== undefined && value !== null && value !== '') return value
    }
    return undefined
  }
  function normalizeSeriesValue(value: number | string | undefined) {
    if (value === undefined || value === null || value === '') return null
    if (typeof value === 'number') return Number.isNaN(value) ? null : Number(value.toFixed(2))
    const numberValue = Number(value)
    return Number.isNaN(numberValue) ? value : Number(numberValue.toFixed(2))
  }
  function formatChartValue(value: unknown) {
    if (value === undefined || value === null || value === '') return '--'
    return value
  }
  function formatChartTime(value: number | string) {
    const date = dayjs(value)
    if (!date.isValid()) return String(value)
    return date.format(cycle.value === '1d' ? 'YYYY-MM-DD' : 'YYYY-MM-DD\nHH:mm:ss')
  }
  const revision = ref(0)
  function clearChart() {
    request.invalidate()
    chartsList.value = []
    error.value = ''
    revision.value++
  }
  watch(
    [
      () => props.deviceId,
      () => props.property?.identifier,
      () => props.property?.valueType?.type,
      () => timeValues.value?.[0],
      () => timeValues.value?.[1],
    ],
    clearChart,
    { flush: 'sync' },
  )
  watch(revision, () => {
    if (!active.value) return
    updatePeriodOptions()
    void queryCharts()
  }, { immediate: true })
  function release() {
    active.value = false
    clearChart()
  }
  onDeactivated(release)
  onScopeDispose(release)
  onActivated(() => {
    if (active.value) return
    active.value = true
    revision.value++
  })
  return { error, $t, cycle, agg, loading, chartsList, periodOptions, isNumericProperty, queryCharts, chartOption }
}
