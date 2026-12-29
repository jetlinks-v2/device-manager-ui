import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { createMessageTrendOption, createStatCard, formatBytes, formatCount, formatDuration } from '../../../views/device/list/components/device-detail/iotDeviceOverviewCharts'
import { formatMessageTrendAxisLabels } from '../../../views/device/list/components/device-detail/iotDeviceOverviewTime'
import type { OverviewSummary, SummaryPoint } from '../shared'

/** 数值格式与曲线统一由现有详情工具生成，避免四张指标卡各维护一份口径。 */
export function useSummaryPresentation(summary: Readonly<Ref<OverviewSummary | undefined>>) {
  const { t } = useI18n()
  const pointsByTime = (points?: SummaryPoint[]) => new Map((points ?? []).filter(point => Number.isFinite(point.time)).map(point => [point.time as number, point.value]))
  const axes = computed(() => [...new Set([
    ...(summary.value?.upstream.buckets ?? []), ...(summary.value?.downstream.buckets ?? []),
  ].map(point => point.time).filter((time): time is number => Number.isFinite(time)))].sort((left, right) => left - right))
  const series = computed(() => {
    const up = pointsByTime(summary.value?.upstream.buckets), down = pointsByTime(summary.value?.downstream.buckets)
    return { up: axes.value.map(time => up.get(time) ?? null), down: axes.value.map(time => down.get(time) ?? null) }
  })
  const displayCount = (value: number | undefined) => value === undefined ? '--' : formatCount(value)
  const displayBytes = (value: number | undefined) => value === undefined ? '--' : formatBytes(value)
  const totals = computed(() => ({ up: summary.value?.upstream.total, down: summary.value?.downstream.total }))
  const traffic = computed(() => ({ up: displayBytes(summary.value?.traffic.upstreamBytes), down: displayBytes(summary.value?.traffic.downstreamBytes) }))
  const definedValues = (values: Array<number | null>) => values.filter((value): value is number => value !== null)
  const peak = (values: Array<number | null>, total: number | undefined, declared: number | undefined) => {
    const samples = definedValues(values)
    return declared ?? (samples.length ? Math.max(...samples) : total === 0 ? 0 : undefined)
  }
  const cards = computed(() => {
    const data = summary.value
    return {
      ActiveDuration: createStatCard('active', t('IotDeviceDetail.overview.stat.activeDuration'), data?.activeDuration.total === undefined ? '--' : formatDuration(data.activeDuration.total), '', t('IotDeviceDetail.overview.stat.activeDurationHint'), 'up', (data?.activeDuration.buckets ?? []).map(point => point.value), formatMessageTrendAxisLabels((data?.activeDuration.buckets ?? []).map(point => point.time)), data?.activeDuration.total),
      Upstream: createStatCard('up', t('IotDeviceDetail.overview.stat.todayUpstream'), displayCount(totals.value.up), t('IotDeviceDetail.overview.unit.message'), t('IotDeviceDetail.overview.stat.peakPerHour', { value: displayCount(peak(series.value.up, totals.value.up, data?.upstream.peak)) }), 'up', series.value.up, formatMessageTrendAxisLabels(axes.value), totals.value.up),
      Downstream: createStatCard('down', t('IotDeviceDetail.overview.stat.todayDownstream'), displayCount(totals.value.down), t('IotDeviceDetail.overview.unit.message'), t('IotDeviceDetail.overview.stat.peakPerHour', { value: displayCount(peak(series.value.down, totals.value.down, data?.downstream.peak)) }), 'down', series.value.down, formatMessageTrendAxisLabels(axes.value), totals.value.down),
      Traffic: createStatCard('traffic', t('IotDeviceDetail.overview.stat.todayTraffic'), displayBytes(data?.traffic.total), '', t('IotDeviceDetail.overview.trafficSummary', { upstream: traffic.value.up, downstream: traffic.value.down }), 'up', (data?.traffic.buckets ?? []).map(point => point.value), formatMessageTrendAxisLabels((data?.traffic.buckets ?? []).map(point => point.time)), data?.traffic.total),
    }
  })
  const option = computed(() => createMessageTrendOption(formatMessageTrendAxisLabels(axes.value), series.value, Math.max(...definedValues(series.value.up), ...definedValues(series.value.down), 1)))
  // 缺测不补零，只有明确的零值且没有活动采样时才展示无消息状态。
  const hasTrendActivity = computed(() => totals.value.up !== 0 || totals.value.down !== 0
    || [...series.value.up, ...series.value.down].some(value => value !== null && value > 0))
  return { cards, totals, traffic, hasTrendActivity, option }
}
