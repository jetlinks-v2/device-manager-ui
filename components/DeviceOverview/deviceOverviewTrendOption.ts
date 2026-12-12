import dayjs from 'dayjs'
import type { EChartsOption } from 'echarts'
import type { RealtimePropertyRow } from '../../views/device/list/components/device-detail/iotDeviceDetail.types'
import type { DeviceOverviewTrendGroup } from './deviceOverviewTrendGroups'
import type { DeviceOverviewTrendRange } from './useDeviceOverviewTrend'

interface TrendAppearance {
  width: number
  height: number
  colors: string[]
  unitLabel: (property: RealtimePropertyRow) => string
  emptyText: string
  locale: string
  fontFamily: string
  textColor: string
  mutedColor: string
  borderColor: string
  backgroundColor: string
  aggregationLabel?: (property: RealtimePropertyRow) => string
  intervalLabel?: string
}
const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)

/** Each lane owns its scale; all series retain their real timestamps and null gaps. */
export function createDeviceOverviewTrendOption(
  charts: DeviceOverviewTrendGroup[],
  range: { from: number; to: number },
  window: DeviceOverviewTrendRange,
  appearance: TrendAppearance,
): EChartsOption {
  const count = Math.max(1, charts.length)
  const height = appearance.height || Math.max(144, count * 72 + 24)
  const lane = (height - 24) / count
  const format = new Intl.NumberFormat(appearance.locale, { maximumSignificantDigits: 6 })
  const ticks = new Intl.NumberFormat(appearance.locale, { notation: 'compact', maximumSignificantDigits: 3 })
  const series = charts.flatMap(chart => chart.series)
  const times = [...new Set(series.flatMap(item => item.points.map(point => dayjs(point.time).valueOf())))].filter(Number.isFinite).sort((left, right) => left - right)
  return {
    animation: false,
    textStyle: { fontFamily: appearance.fontFamily, color: appearance.mutedColor },
    grid: charts.map((_, index) => ({ top: 18 + index * lane, left: 48, right: 12, height: Math.max(24, lane - 26) })),
    axisPointer: { link: [{ xAxisIndex: 'all' }], snap: true },
    tooltip: {
      trigger: 'axis', confine: true, backgroundColor: appearance.backgroundColor,
      borderColor: appearance.borderColor, textStyle: { color: appearance.textColor },
      axisPointer: { type: 'line' },
      formatter(params) {
        const first = Array.isArray(params) ? params[0] : params
        const target = first && 'axisValue' in first ? Number(first.axisValue) : NaN
        if (!Number.isFinite(target) || !times.length) return ''
        const time = times.reduce((best, value) => Math.abs(value - target) < Math.abs(best - target) ? value : best)
        return dayjs(time).format(window === '1h' ? 'HH:mm:ss' : 'MM-DD HH:mm') + (appearance.intervalLabel ? ' · ' + escape(appearance.intervalLabel) : '') + '<br>' + series.map(item => {
          const value = item.points.find(point => dayjs(point.time).valueOf() === time)?.value
          const aggregation = appearance.aggregationLabel?.(item.property)
          return escape(item.property.name) + (aggregation ? ' · ' + escape(aggregation) : '') + '　' + (typeof value === 'number' && Number.isFinite(value) ? format.format(value) : escape(appearance.emptyText)) + ' ' + escape(appearance.unitLabel(item.property))
        }).join('<br>')
      },
    },
    xAxis: charts.map((_, index) => ({
      type: 'time', gridIndex: index, min: range.from, max: range.to,
      splitNumber: appearance.width < 350 ? 2 : 3,
      axisTick: { show: false }, axisLine: { show: false },
      axisLabel: { show: index === count - 1, color: appearance.mutedColor, fontSize: 11, hideOverlap: true,
        formatter: value => dayjs(value).format(window === '7d' ? 'MM-DD' : 'HH:mm') },
      splitLine: { show: false },
    })),
    yAxis: charts.map((chart, index) => ({
      type: 'value', gridIndex: index, scale: true, splitNumber: 2,
      name: chart.shared ? appearance.unitLabel(chart.series[0].property)
        : chart.series[0].property.name + (appearance.unitLabel(chart.series[0].property) ? ' · ' + appearance.unitLabel(chart.series[0].property) : ''),
      nameGap: 4, nameTextStyle: { color: appearance.mutedColor, fontSize: 11, align: 'left', width: Math.max(90, appearance.width - 60), overflow: 'truncate' },
      axisTick: { show: false },
      axisLabel: { color: appearance.mutedColor, fontSize: 11, hideOverlap: true, formatter: value => ticks.format(value) },
      splitLine: { lineStyle: { color: appearance.borderColor } },
    })),
    series: charts.flatMap((chart, index) => chart.series.map(item => ({
      id: item.property.identifier, name: item.property.name, type: 'line',
      xAxisIndex: index, yAxisIndex: index, connectNulls: false,
      showSymbol: item.points.filter(point => point.value !== null).length <= 4,
      symbol: 'circle', symbolSize: 4,
      data: item.points.map(point => [dayjs(point.time).valueOf(), point.value]),
      lineStyle: { width: 2, color: appearance.colors[item.colorIndex % appearance.colors.length] },
      itemStyle: { color: appearance.colors[item.colorIndex % appearance.colors.length] },
    }))),
  }
}
