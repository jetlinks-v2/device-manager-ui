import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import * as echarts from 'echarts'
import { useDiagnosticQuery } from '@jetlinks-web-core/hooks'
import { getPropertiesInfo, getPropertiesList } from '@device-manager-ui/api/instance'
import { useDeviceDetail } from '../useDeviceDetail'
import { historyChartPoints, historyPeriods, numericProperty, type ChartPoint, type PropertyHistoryProps, type PropertyHistoryRecord } from './propertyHistoryModel'

/** 历史图表只消费快照，公共查询 hook 隔离换设备、时间和聚合条件后的旧回执。 */
export function usePropertyHistoryChart(props: PropertyHistoryProps) {
  const { t } = useI18n(), device = useDeviceDetail(), query = useDiagnosticQuery<ChartPoint[]>()
  const renderError = ref(false), cycle = ref(''), agg = ref('AVG'), numeric = computed(() => numericProperty(props.data.valueType?.type))
  const periods = computed(() => historyPeriods(props.time, numeric.value))
  const labels: Record<string, string> = { '*': 'Detail.Charts.511613-7', '1m': 'Detail.Charts.511613-8', '1h': 'Detail.Charts.511613-9', '1d': 'Detail.Charts.511613-10', '1w': 'Detail.Charts.511613-11' }
  const periodOptions = computed(() => periods.value.map(value => ({ value, label: t(labels[value]) })))
  const chartsList = computed(() => query.data.value || [])
  const queryCharts = () => {
    renderError.value = false
    const id = device.value.id, property = props.data, time = [...props.time], interval = cycle.value, aggregate = interval !== '*' || !numeric.value
    if (!id || !property.id || time.length !== 2) { query.clear(); return }
    return query.run(async () => {
      const response = aggregate ? await getPropertiesInfo(id, { columns: [{ property: property.id, alias: property.id, agg: numeric.value ? agg.value : 'COUNT' }],
        query: { interval, format: interval === '1d' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss', from: time[0], to: time[1] } })
        : await getPropertiesList(id, property.id!, { paging: false, terms: [{ column: 'timestamp$BTW', value: time, type: 'and' }], sorts: [{ name: 'timestamp', order: 'asc' }] })
      if (response.status !== 200 || response.success === false) throw new Error()
      return historyChartPoints(Array.isArray(response.result) ? response.result as PropertyHistoryRecord[] : [], property, time, interval, aggregate)
    }, true)
  }
  const options = computed(() => ({ xAxis: { type: 'category', data: chartsList.value.map(item => echarts.format.formatTime(cycle.value === '1d' ? 'yyyy-MM-dd' : 'yyyy-MM-dd\nhh:mm:ss', item.year, false)), name: t('Detail.Charts.511613-6') },
    yAxis: { type: 'value', name: chartsList.value[0]?.type }, dataZoom: [{ type: 'inside', start: 0, end: 100 }, { start: 0, end: 100 }],
    tooltip: { trigger: 'axis', position: (point: number[]) => [point[0] - 80, '10%'], valueFormatter: (value: unknown) => value === undefined || value === null || value === '' ? '--' : String(value) },
    series: [{ data: chartsList.value.map(item => typeof item.value === 'number' && !Number.isNaN(item.value) ? item.value.toFixed(2) : item.value), type: 'line', areaStyle: {} }] }))
  watch([() => props.time, () => props.data.id, () => props.data.valueType?.type, () => device.value.id], () => { cycle.value = periods.value[0]; void queryCharts() }, { immediate: true, deep: true })
  let paused = false
  onDeactivated(() => { paused = true })
  onActivated(() => { if (paused) { paused = false; void queryCharts() } })
  return { cycle, agg, _type: numeric, periodOptions, chartsList, options, queryCharts,
    onChartError: () => { renderError.value = true }, loading: computed(() => query.state.value.status === 'loading'), error: computed(() => renderError.value || query.state.value.status === 'error' ? t('DeviceDataCapability.error.loadFailed') : '') }
}
