<template>
  <div class="weather-view" :style="iconTheme">
    <p v-if="inheritedFrom" class="weather-inherited">{{ t('Region.weather.inheritedFrom', { name: inheritedFrom }) }}</p>
    <section v-if="!product || product === 'current'" :aria-label="t('Region.weather.current')">
      <header class="weather-heading">
        <strong>{{ t('Region.weather.current') }}</strong>
        <a-tag v-if="currentExpired && current" color="warning">{{ t('Region.weather.expired') }}</a-tag>
        <span v-if="sample" class="weather-secondary weather-observed"><ClockCircleOutlined aria-hidden="true" />{{ formatTime(sample.validTime) }}</span>
      </header>
      <a-alert v-if="currentFailed" type="warning" :message="t('Region.weather.currentFailed')" show-icon />
      <a-skeleton v-if="currentLoading && !sample" active />
      <div v-else-if="sample" class="weather-current">
        <div class="weather-condition">
          <WeatherIcon class="weather-condition-icon" :kind="weatherIconKind(current?.source, sample.conditionCode)" />
          <div class="weather-reading">
            <span class="weather-temperature">{{ weatherNumber(sample.temperatureC) }}<small>°C</small></span>
            <span class="weather-condition-label">{{ sample.condition || t('Region.weather.conditionUnknown') }}</span>
          </div>
        </div>
        <div class="weather-measures weather-primary-measures">
          <div class="weather-measure"><WeatherIcon kind="humidity" /><div><b>{{ weatherNumber(sample.humidityPercent, 0) }}<small>%</small></b><span>{{ t('Region.weather.humidityLabel') }}</span></div></div>
          <div v-if="sample.accumulationMillis === 3_600_000" class="weather-measure"><WeatherIcon kind="precipitation" /><div><b>{{ weatherNumber(sample.precipitationMm, 2) }}<small>mm</small></b><span>{{ t('Region.weather.hourlyPrecipitation') }}</span></div></div>
          <div v-if="sample.precipitationMmPerHour != null" class="weather-measure"><WeatherIcon kind="intensity" /><div><b>{{ weatherNumber(sample.precipitationMmPerHour, 2) }}<small>mm/h</small></b><span>{{ t('Region.weather.intensityLabel') }}</span></div></div>
          <div v-if="sample.windSpeedMps != null" class="weather-measure"><FlagOutlined aria-hidden="true" /><div><b>{{ weatherNumber(sample.windSpeedMps) }}<small>m/s</small></b><span>{{ t('Region.weather.windSpeed') }}</span></div></div>
        </div>
      </div>
      <a-empty v-else :description="t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
      <a-collapse v-if="sample && hasDetails" ghost class="weather-more">
        <a-collapse-panel key="details" :header="t('Region.weather.moreDetails')">
          <div class="weather-measures">
            <div v-for="field in extraMeasures" :key="field.id" class="weather-measure"><component :is="field.icon" aria-hidden="true" /><div><b>{{ weatherNumber(field.value) }}<small>{{ field.unit }}</small></b><span>{{ t(`Region.weather.${field.id}`) }}</span></div></div>
            <div v-if="windDirection" class="weather-measure weather-measure--text"><CompassOutlined aria-hidden="true" /><div><b>{{ windDirection }}</b><span>{{ t('Region.weather.windDirection') }}</span></div></div>
            <div v-if="sample.dewPointC != null" class="weather-measure"><WeatherIcon kind="dewPoint" /><div><b>{{ weatherNumber(sample.dewPointC) }}<small>°C</small></b><span>{{ t('Region.weather.dewPoint') }}</span></div></div>
            <div v-if="precipitationType" class="weather-measure weather-measure--text"><WeatherIcon kind="precipitation" /><div><b>{{ precipitationType }}</b><span>{{ t('Region.weather.precipitationType') }}</span></div></div>
          </div>
        </a-collapse-panel>
      </a-collapse>
    </section>

    <section v-if="!product || product === 'hourlyForecast'" :aria-label="t('Region.weather.forecast')">
      <header class="weather-heading">
        <LineChartOutlined class="weather-section-icon" aria-hidden="true" /><strong>{{ t('Region.weather.forecast') }}</strong>
        <a-tag v-if="forecastExpired && forecast" color="warning">{{ t('Region.weather.expired') }}</a-tag>
      </header>
      <a-alert v-if="forecastFailed" type="warning" :message="t('Region.weather.forecastFailed')" show-icon />
      <div v-if="forecastLoading && !forecast" class="weather-chart"><a-skeleton active /></div>
      <template v-else-if="forecast?.samples.length">
        <div class="weather-chart" role="img" :aria-label="t('Region.weather.forecastChart')"><Echarts :option="option" :library="library" renderer="svg" /></div>
        <p class="weather-secondary weather-range">{{ formatTime(data.times[0]) }} — {{ formatTime(data.times.at(-1)) }}</p>
      </template>
      <a-empty v-else :description="t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
    </section>

    <footer class="weather-footer">
      <span class="weather-secondary">{{ sources.map(snapshot => snapshot.source === 'qweather' ? t('Region.weather.qweather') : snapshot.source).filter((value, index, all) => all.indexOf(value) === index).join(' · ') }}</span>
      <a-popover placement="topRight" :trigger="['click']">
        <template #content>
          <div class="weather-details">
            <p>{{ t('Region.weather.coordinates') }} {{ weatherCoordinates(location) }}</p>
            <p v-if="location?.coverage">{{ location.coverage }}</p>
            <p v-if="current?.requestedLocation || forecast?.requestedLocation">{{ t('Region.weather.usedCoordinate') }} {{ weatherCoordinates(current?.requestedLocation || forecast?.requestedLocation) }}</p>
            <p v-if="queryBounds">{{ t('Region.weather.gridHint') }}</p>
            <p>{{ t('Region.weather.coverageHint') }}</p>
            <div v-for="snapshot in sources" :key="snapshot.product" class="weather-detail-source">
              <strong>{{ t(snapshot.product === 'current' ? 'Region.weather.current' : 'Region.weather.forecast') }}</strong>
              <span v-if="snapshot.product === 'current' && snapshot.samples[0]?.observedAt != null">{{ t('Region.weather.observedAt') }} {{ formatTime(snapshot.samples[0].observedAt) }}</span>
              <span>{{ t('Region.weather.receivedAt') }} {{ formatTime(snapshot.receivedAt) }}</span>
              <span>{{ t('Region.weather.publishedAt') }} {{ formatTime(snapshot.publishedAt) }}</span>
              <span>{{ t('Region.weather.expiresAt') }} {{ formatTime(snapshot.expiresAt) }}</span>
              <template v-for="(attribution, index) in snapshot.attributions" :key="index">
                <a v-if="safeWeatherUrl(attribution)" :href="attribution" target="_blank" rel="noopener noreferrer">{{ t('Region.weather.attribution') }} {{ index + 1 }}</a>
                <span v-else>{{ attribution }}</span>
              </template>
            </div>
          </div>
        </template>
        <a-button type="link" size="small">{{ t('Region.weather.sourceDetails') }}</a-button>
      </a-popover>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Empty, theme } from 'ant-design-vue'
import { ClockCircleOutlined, LineChartOutlined, FlagOutlined, EyeOutlined, DashboardOutlined, CloudOutlined, CompassOutlined } from '@ant-design/icons-vue'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { BarChart, LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import dayjs from 'dayjs'
import type { WeatherLocation, WeatherSnapshot } from './types'
import WeatherIcon from './WeatherIcon.vue'
import { weatherIconKind } from './weatherIcons'
import { formatWeatherTime as formatTime, weatherNumber, weatherCoordinates, safeWeatherUrl, weatherForecastData, weatherDirection } from './weatherPresentation'

const props = defineProps<{
  location?: WeatherLocation | null
  queryBounds?: number[] | null
  current?: WeatherSnapshot | null
  forecast?: WeatherSnapshot | null
  currentExpired: boolean
  forecastExpired: boolean
  inheritedFrom?: string
  product?: 'current' | 'hourlyForecast'
  currentLoading?: boolean
  forecastLoading?: boolean
  currentFailed?: boolean
  forecastFailed?: boolean
}>()
const { t } = useI18n(), { token } = theme.useToken()
const iconTheme = computed(() => ({
  '--weather-accent': token.value.colorPrimary,
  '--weather-muted': token.value.colorTextSecondary,
  '--weather-cloud-fill': token.value.colorFillSecondary,
  '--weather-cool-fill': token.value.colorPrimaryBg,
  '--weather-warm': token.value.colorWarning,
  '--weather-warm-fill': token.value.colorWarningBg,
  '--weather-hot': token.value.colorError,
}))
const library = [LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent]
const sample = computed(() => props.current?.samples[0])
function weatherText(value: string | null | undefined, group: string) {
  const text = value?.trim()
  if (!text) return
  const code = group === 'direction' ? text.toUpperCase() : text.toLowerCase()
  return t(`Region.weather.${group}.${code}`, text, { missingWarn: false, fallbackWarn: false })
}
const windDirection = computed(() => weatherDirection(sample.value?.windDirectionDegrees,
  weatherText(sample.value?.windDirection, 'direction')))
const precipitationType = computed(() => weatherText(sample.value?.precipitationType, 'precipitationKind'))
const extraMeasures = computed(() => [
  { id: 'gust', value: sample.value?.windGustMps, unit: 'm/s', icon: FlagOutlined },
  { id: 'visibility', value: sample.value?.visibilityM, unit: 'm', icon: EyeOutlined },
  { id: 'pressure', value: sample.value?.seaLevelPressureHpa, unit: 'hPa', icon: DashboardOutlined },
  { id: 'cloudCover', value: sample.value?.cloudCoverPercent, unit: '%', icon: CloudOutlined },
].filter(field => field.value != null))
const hasDetails = computed(() => extraMeasures.value.length > 0 || !!windDirection.value || sample.value?.dewPointC != null || !!precipitationType.value)
const sources = computed(() => [props.current, props.forecast].filter((value): value is WeatherSnapshot => !!value))
const data = computed(() => weatherForecastData(props.forecast?.samples ?? []))
const option = computed<EChartsOption>(() => ({
  animation: false,
  aria: { enabled: true },
  color: [token.value.colorPrimary, token.value.colorInfoBorder],
  textStyle: { color: token.value.colorTextSecondary, fontFamily: token.value.fontFamily },
  grid: { top: 52, left: 40, right: 40, bottom: 30, containLabel: false },
  legend: { top: 4, itemWidth: 14, itemHeight: 8, textStyle: { color: token.value.colorTextSecondary } },
  tooltip: { trigger: 'axis', renderMode: 'richText', valueFormatter: value => typeof value === 'number' ? weatherNumber(value, 2) : '—' },
  xAxis: { type: 'category', data: data.value.times.map(time => dayjs(time).format('MM-DD HH:mm')), boundaryGap: true,
    axisLabel: { hideOverlap: true, color: token.value.colorTextSecondary }, axisLine: { lineStyle: { color: token.value.colorBorderSecondary } }, axisTick: { show: false } },
  yAxis: [
    { type: 'value', name: '°C', scale: true, splitLine: { lineStyle: { color: token.value.colorBorderSecondary, type: 'dashed' } } },
    { type: 'value', name: 'mm', min: 0, splitLine: { show: false } },
  ],
  series: [
    { type: 'line', name: t('Region.weather.temperature'), data: data.value.temperature, connectNulls: false, symbolSize: 5, lineStyle: { width: 2 }, z: 2 },
    { type: 'bar', name: t('Region.weather.precipitation'), data: data.value.precipitation, yAxisIndex: 1, barMaxWidth: 18 },
  ],
}))
</script>
<style scoped>
.weather-view { display: flex; flex-direction: column; gap: 24px; min-width: 0; container: weather / inline-size; }
.weather-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.weather-heading .ant-tag { margin: 0; }
.weather-secondary, .weather-measure span { color: var(--jet-theme-text-color-secondary); font-size: 12px; }
.weather-observed { display: inline-flex; align-items: center; gap: 6px; margin-inline-start: auto; }
.weather-current { display: flex; align-items: center; flex-wrap: wrap; gap: 24px 48px; padding: 8px 0 24px; border-bottom: 1px solid var(--jet-theme-border-color-split); }
.weather-condition { display: flex; align-items: center; gap: 24px; min-width: 240px; }
.weather-condition-icon { font-size: 88px; }
.weather-reading { display: flex; flex-direction: column; gap: 4px; }
.weather-temperature { font-size: 56px; font-weight: 500; line-height: 1.1; font-variant-numeric: tabular-nums; letter-spacing: -1px; }
.weather-condition-label { font-size: 15px; }
small { font-size: 12px; font-weight: 400; margin-left: 4px; color: var(--jet-theme-text-color-secondary); }
.weather-temperature small { font-size: 20px; }
.weather-measures { flex: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; min-width: 320px; }
.weather-primary-measures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.weather-more { margin-top: 8px; }
.weather-measure { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.weather-measure > .weather-icon { font-size: 26px; margin-top: 2px; }
.weather-measure > .anticon { font-size: 22px; margin-top: 3px; color: var(--weather-accent); flex: none; }
.weather-measure > div { display: flex; flex-direction: column; gap: 4px; }
.weather-measure b { font-size: 22px; font-weight: 500; line-height: 1.3; white-space: nowrap; font-variant-numeric: tabular-nums; }
.weather-measure.weather-measure--text b { font-size: 16px; white-space: normal; overflow-wrap: anywhere; }
.weather-section-icon { color: var(--jet-theme-text-color-secondary); }
.weather-chart { height: 240px; min-width: 0; }
.weather-range { margin: 0; text-align: center; }
.weather-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; border-top: 1px solid var(--jet-theme-border-color-split); padding-top: 8px; }
.weather-inherited { color: var(--jet-theme-warning-color); margin: 0; }
.weather-details { max-width: min(360px, 75vw); overflow-wrap: anywhere; }
.weather-details p { margin: 0 0 8px; }
.weather-detail-source { display: flex; flex-direction: column; gap: 4px; margin-top: 12px; }
@container weather (max-width: 440px) {
  .weather-condition { gap: 20px; }
  .weather-condition-icon { font-size: 76px; }
  .weather-measures { min-width: 0; flex-basis: 100%; gap: 12px; }
  .weather-measure { flex-direction: column; gap: 6px; }
  .weather-measure b { font-size: 20px; }
}
@container weather (max-width: 360px) {
  .weather-measures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
