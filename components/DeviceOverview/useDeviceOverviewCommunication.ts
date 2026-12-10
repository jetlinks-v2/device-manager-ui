import dayjs from 'dayjs'
import { computed, type Ref } from 'vue'
import { theme } from 'ant-design-vue'
import { formatBytes, formatCount } from '../../views/device/list/components/device-detail/iotDeviceOverviewCharts'
import type { OverviewSummary, SummaryPoint, SummaryRange, SummaryWindow } from '../../visDashboard/DeviceDetail/shared'

type NullablePoint = [number, number | null]

/** The overview summary API cannot attest minute-level coverage, so 1h must not imply a zero-valued trend. */
export const isCommunicationUnavailable = (range: SummaryRange) => range === '1h'
export const communicationSummaryRange = (range: SummaryRange): SummaryRange => isCommunicationUnavailable(range) ? '24h' : range

function valuesByTime(points: SummaryPoint[]) {
  return new Map(points.filter(point => Number.isFinite(point.time) && Number.isFinite(point.value)).map(point => [point.time as number, point.value]))
}

function alignedSeries(times: number[], points: SummaryPoint[]): NullablePoint[] {
  const values = valuesByTime(points)
  return times.map(time => [time, values.get(time) ?? null])
}

function timeUnion(window: SummaryWindow | undefined, ...series: SummaryPoint[][]) {
  if (window && window.intervalMs > 0 && window.to > window.from) {
    const count = Math.min(10_000, Math.ceil((window.to - window.from) / window.intervalMs))
    return Array.from({ length: count }, (_, index) => window.from + index * window.intervalMs)
  }
  const times = new Set(series.flat().map(point => point.time).filter((time): time is number => Number.isFinite(time)))
  return [...times].sort((left, right) => left - right)
}

export function useDeviceOverviewCommunication(summary: Readonly<Ref<OverviewSummary | undefined>>, t: (key: string, values?: Record<string, unknown>) => string) {
  const { token } = theme.useToken()
  const times = computed(() => timeUnion(summary.value?.window, summary.value?.upstream.buckets ?? [], summary.value?.downstream.buckets ?? [],
    summary.value?.traffic.buckets ?? [], summary.value?.traffic.upstreamBuckets ?? [], summary.value?.traffic.downstreamBuckets ?? []))
  const messages = computed(() => {
    const data = summary.value
    return { times: times.value, upstream: alignedSeries(times.value, data?.upstream.buckets ?? []), downstream: alignedSeries(times.value, data?.downstream.buckets ?? []) }
  })
  const traffic = computed(() => {
    const data = summary.value?.traffic
    const upstream = data?.upstreamBuckets ?? []
    const downstream = data?.downstreamBuckets ?? []
    const total = data?.buckets ?? []
    return { times: times.value, upstream: upstream.length ? alignedSeries(times.value, upstream) : undefined,
      downstream: downstream.length ? alignedSeries(times.value, downstream) : undefined,
      total: !upstream.length && !downstream.length ? alignedSeries(times.value, total) : undefined }
  })
  const measurements = computed(() => [
    ...messages.value.upstream, ...messages.value.downstream,
    ...(traffic.value.upstream ?? []), ...(traffic.value.downstream ?? []), ...(traffic.value.total ?? []),
  ].map(([, value]) => value))
  const hasSamples = computed(() => measurements.value.some(value => value !== null))
  const totals = computed(() => {
    const upstream = summary.value?.upstream.total, downstream = summary.value?.downstream.total
    return { messages: upstream === undefined || downstream === undefined ? undefined : upstream + downstream,
      traffic: summary.value?.traffic.total }
  })
  const hasActivity = computed(() => measurements.value.some(value => value !== null && value !== 0)
    || (totals.value.messages !== undefined && totals.value.messages !== 0)
    || (totals.value.traffic !== undefined && totals.value.traffic !== 0))
  const hasChart = computed(() => hasSamples.value && hasActivity.value)
  const isZeroActivity = computed(() => !hasActivity.value && (
    hasSamples.value || (totals.value.messages === 0 && totals.value.traffic === 0)
  ))
  const option = computed(() => {
    const colors = { upstream: token.value.colorPrimary, downstream: token.value.colorSuccess, total: token.value.colorTextSecondary }
    const direction = { upstream: t('deviceOverviewVisual.upstream'), downstream: t('deviceOverviewVisual.downstream') }
    const messageName = { upstream: t('IotDeviceDetail.overview.upstreamMessages'), downstream: t('IotDeviceDetail.overview.downstreamMessages') }
    const trafficName = { upstream: t('deviceOverviewVisual.upstreamTraffic'), downstream: t('deviceOverviewVisual.downstreamTraffic'), total: t('deviceOverviewVisual.totalTraffic') }
    const window = summary.value?.window
    const axisFormat = window?.range === '7d' ? 'MM-DD' : window?.range === '24h' ? 'MM-DD HH:mm' : 'HH:mm'
    const tooltipFormat = window?.range === '1h' ? 'HH:mm' : 'MM-DD HH:mm'
    const axisLabel = (value: number) => dayjs(value).format(axisFormat)
    const p = traffic.value
    const messageData = messages.value
    const tooltipRows = (time: number) => {
      const messageValues = [messageData.upstream, messageData.downstream].map((series, index) => [index ? messageName.downstream : messageName.upstream, series.find(point => point[0] === time)?.[1]] as const)
      const trafficValues = ([
        ['upstream', p.upstream], ['downstream', p.downstream], ['total', p.total],
      ] as const).filter(([, series]) => series).map(([key, series]) => [trafficName[key], series?.find(point => point[0] === time)?.[1]] as const)
      return `${dayjs(time).format(tooltipFormat)}<br>${messageValues.map(([name, value]) => `${name} ${value === null || value === undefined ? '--' : formatCount(value)} ${t('IotDeviceDetail.overview.unit.message')}`).join('<br>')}<br>${trafficValues.map(([name, value]) => `${name} ${value === null || value === undefined ? '--' : formatBytes(value)}`).join('<br>')}`
    }
    const commonAxis = (gridIndex: number, showLabel: boolean, times: number[]) => ({
      type: 'time', gridIndex, min: window?.from ?? times[0], max: window?.to ?? times.at(-1), splitNumber: 4, axisTick: { show: false },
      axisLine: { lineStyle: { color: token.value.colorBorderSecondary } },
      axisLabel: { show: showLabel, color: token.value.colorTextSecondary, fontSize: 11, hideOverlap: true, formatter: axisLabel },
      splitLine: { show: false },
    })
    const trafficSeries = p.upstream || p.downstream
      ? ([['upstream', p.upstream], ['downstream', p.downstream]] as const).filter(([, series]) => series).map(([key, series]) => ({
        name: direction[key], type: 'line', xAxisIndex: 1, yAxisIndex: 1, data: series,
        connectNulls: false, showSymbol: false, lineStyle: { width: 2, color: colors[key as keyof typeof colors] },
        itemStyle: { color: colors[key as keyof typeof colors] },
      }))
      : p.total ? [{ name: trafficName.total, type: 'line', xAxisIndex: 1, yAxisIndex: 1, data: p.total,
        connectNulls: false, showSymbol: false, lineStyle: { width: 2, color: colors.total }, itemStyle: { color: colors.total } }] : []
    const times = [...new Set([...messageData.times, ...p.times])].sort((left, right) => left - right)
    return {
      animation: false, textStyle: { fontFamily: token.value.fontFamily, color: token.value.colorTextSecondary },
      legend: { top: 0, left: 0, selectedMode: false, itemWidth: 10, itemHeight: 6, textStyle: { color: token.value.colorTextSecondary, fontSize: 11 },
        data: [direction.upstream, direction.downstream, ...(p.total ? [trafficName.total] : [])] },
      grid: [{ top: 32, left: 48, right: 12, height: '28%' }, { top: '60%', left: 48, right: 12, height: '28%' }],
      tooltip: { trigger: 'axis', confine: true, formatter: (params: Array<{ axisValue?: number }>) => {
        const time = Number(params[0]?.axisValue)
        return Number.isFinite(time) ? tooltipRows(time) : ''
      } },
      axisPointer: { link: [{ xAxisIndex: 'all' }], snap: true },
      xAxis: [commonAxis(0, false, times), commonAxis(1, true, times)],
      yAxis: [
        { type: 'value', gridIndex: 0, name: t('IotDeviceDetail.overview.unit.message'), nameGap: 4, nameTextStyle: { color: token.value.colorTextSecondary, fontSize: 11 }, min: 0, splitNumber: 2, axisTick: { show: false }, axisLabel: { color: token.value.colorTextSecondary, fontSize: 11 }, splitLine: { lineStyle: { color: token.value.colorBorderSecondary } } },
        { type: 'value', gridIndex: 1, name: 'B', nameGap: 4, nameTextStyle: { color: token.value.colorTextSecondary, fontSize: 11 }, min: 0, splitNumber: 2, axisTick: { show: false }, axisLabel: { color: token.value.colorTextSecondary, fontSize: 11, formatter: (value: number) => formatBytes(value) }, splitLine: { lineStyle: { color: token.value.colorBorderSecondary } } },
      ],
      series: [
        { name: direction.upstream, type: 'bar', xAxisIndex: 0, yAxisIndex: 0, data: messageData.upstream, barMaxWidth: 14, itemStyle: { color: colors.upstream } },
        { name: direction.downstream, type: 'bar', xAxisIndex: 0, yAxisIndex: 0, data: messageData.downstream, barMaxWidth: 14, itemStyle: { color: colors.downstream } },
        ...trafficSeries,
      ],
    }
  })
  return { hasChart, isZeroActivity, totals, option }
}
