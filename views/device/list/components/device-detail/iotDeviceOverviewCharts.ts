import i18n from '@jetlinks-web-core/locales'

const $t = i18n.global.t

export interface OverviewStatCard {
  key: string
  label: string
  value: string
  unit: string
  sub: string
  tone: string
  isZero: boolean
  chartOption: Record<string, unknown>
}

export interface OverviewTrendSeries {
  up: Array<number | null>
  down: Array<number | null>
}

/** 统一冷调克制图表色板：上行深石板蓝、下行浅雾青蓝，避免与 AI 紫色或语义告警色冲突。 */
export const OVERVIEW_CHART_UP_COLOR = '#34495E'
export const OVERVIEW_CHART_DOWN_COLOR = '#64869B'

/** 使用原生图例独立切换消息柱形，绘图区为右上方图例预留空间。 */
export function createMessageTrendOption(labels: string[], series: OverviewTrendSeries, maxValue: number) {
  return {
    animation: false,
    color: [OVERVIEW_CHART_UP_COLOR, OVERVIEW_CHART_DOWN_COLOR],
    legend: {
      top: 0,
      right: 12,
      padding: [2, 8, 2, 0],
      itemWidth: 16,
      itemHeight: 6,
      itemGap: 16,
      textStyle: { color: '#646a73', fontSize: 12 },
    },
    grid: { top: 32, right: 20, bottom: 8, left: 20, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'shadow' },
      valueFormatter: (value: number | null) => value === null ? '--' : $t('IotDeviceDetail.overview.chart.messageCount', { count: formatCount(value) }),
    },
    xAxis: {
      type: 'category',
      boundaryGap: true,
      data: labels,
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: {
        color: '#8f959e',
        fontSize: 12,
      },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: Math.max(1, Math.ceil(maxValue * 1.12)),
      minInterval: 1,
      splitNumber: 4,
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: { color: '#8f959e', fontSize: 12 },
      splitLine: { lineStyle: { color: '#eff0f1', type: 'dashed' } },
    },
    series: [
      createMessageBar($t('IotDeviceDetail.overview.upstreamMessages'), series.up, OVERVIEW_CHART_UP_COLOR),
      createMessageBar($t('IotDeviceDetail.overview.downstreamMessages'), series.down, OVERVIEW_CHART_DOWN_COLOR),
    ],
  }
}

export function createStatCard(
  key: string,
  label: string,
  value: string,
  unit: string,
  sub: string,
  tone: string,
  values: Array<number | null>,
  labels: string[] = [],
  totalValue?: number,
): OverviewStatCard {
  const hasNonZeroBucket = values.some(item => Number(item) > 0)
  const isZero = (typeof totalValue === 'number' ? totalValue <= 0 : !hasNonZeroBucket) && !hasNonZeroBucket
  return { key, label, value, unit, sub, tone, isZero, chartOption: createStatSparkOption(values, tone, key, labels) }
}

export function formatCount(value: number) {
  return new Intl.NumberFormat(i18n.global.locale.value || undefined).format(value)
}

export function formatBytes(value: number, maximumFractionDigits = 1) {
  if (value <= 0) return '0B'
  if (value < 1024) return `${Math.round(value)}B`
  const mb = value >= 1024 ** 2
  const size = value / (mb ? 1024 ** 2 : 1024)
  return size.toLocaleString(i18n.global.locale.value || undefined, { maximumFractionDigits }) + (mb ? 'MB' : 'KB')
}

export function formatDuration(value: number) {
  const minutes = Math.max(0, Math.floor(value / 60000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  return $t('IotDeviceDetail.common.duration.daysHoursMinutes', { days, hours, minutes: minutes % 60 })
}

function createMessageBar(name: string, data: Array<number | null>, color: string) {
  return { name, type: 'bar', data, barMaxWidth: 18, barGap: '20%', itemStyle: { color, borderRadius: [3, 3, 0, 0] } }
}

function createStatSparkOption(values: Array<number | null>, tone: string, key: string, labels: string[]) {
  const color = statToneColor(tone)
  return {
    animation: false,
    grid: { top: 4, right: 0, bottom: 4, left: 0 },
    tooltip: {
      trigger: 'axis',
      confine: false,
      appendToBody: true,
      borderWidth: 0,
      padding: [8, 10],
      extraCssText: 'min-width: 96px;max-width: 180px;box-shadow: 0 8px 22px rgba(15,23,42,.16);',
      position: (point: number[], _params: unknown, _dom: HTMLElement, _rect: unknown, size: { contentSize: number[] }) => {
        const [width, height] = size.contentSize
        return [point[0] - width / 2, point[1] - height - 12]
      },
      formatter: (params: unknown) => formatSparkTooltip(params, key, color),
    },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, index) => labels[index] ?? '') },
    yAxis: { type: 'value', show: false, min: 0 },
    series: [{
      name: '',
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: 3,
      data: values,
      lineStyle: { width: 2, color },
      areaStyle: { color: 'transparent' },
    }],
  }
}

function formatSparkTooltip(params: unknown, key: string, color: string) {
  const item = Array.isArray(params) ? params[0] : params
  const data = item as { axisValueLabel?: string; axisValue?: string; value?: number | null }
  const time = data?.axisValueLabel || data?.axisValue || ''
  const value = data?.value === null || data?.value === undefined ? '--' : formatSparkValue(key, Number(data.value))
  return `
    <div style="display:grid;gap:4px;color:#667085;font-size:12px;line-height:1.25;">
      <span>${time}</span>
      <span style="display:flex;align-items:center;gap:6px;min-width:0;">
        <i style="width:8px;height:8px;flex:0 0 8px;border-radius:50%;background:${color};"></i>
        <strong style="overflow:hidden;color:#344054;font-size:14px;font-weight:700;text-overflow:ellipsis;white-space:nowrap;">${value}</strong>
      </span>
    </div>`
}

function formatSparkValue(key: string, value: number) {
  if (key === 'active') return formatDuration(value)
  if (key === 'traffic') return formatBytes(value)
  return $t('IotDeviceDetail.overview.chart.messageCount', { count: formatCount(value) })
}

function statToneColor(tone: string) {
  if (tone === 'down' || tone === 'orange') return OVERVIEW_CHART_DOWN_COLOR
  return OVERVIEW_CHART_UP_COLOR
}
