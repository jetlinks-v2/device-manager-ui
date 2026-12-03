<template>
  <div class="weather-view">
    <p v-if="inheritedFrom" class="weather-inherited">{{ t('Region.weather.inheritedFrom', { name: inheritedFrom }) }}</p>
    <section :aria-label="t('Region.weather.current')">
      <header class="weather-heading">
        <strong>{{ t('Region.weather.current') }}</strong>
        <a-tag v-if="currentExpired && current" color="warning">{{ t('Region.weather.expired') }}</a-tag>
        <span v-if="sample" class="weather-secondary">{{ formatTime(sample.validTime) }}</span>
      </header>
      <template v-if="sample">
        <div class="weather-condition">
          <span class="weather-temperature">{{ weatherNumber(sample.temperatureC) }}<small>°C</small></span>
          <span>{{ sample.condition || t('Region.weather.conditionUnknown') }}</span>
        </div>
        <div class="weather-measures">
          <div><span>{{ t('Region.weather.humidityLabel') }}</span><b>{{ weatherNumber(sample.humidityPercent, 0) }}<small>%</small></b></div>
          <div v-if="sample.accumulationMillis === 3_600_000"><span>{{ t('Region.weather.hourlyPrecipitation') }}</span><b>{{ weatherNumber(sample.precipitationMm, 2) }}<small>mm</small></b></div>
          <div v-if="sample.precipitationMmPerHour != null"><span>{{ t('Region.weather.intensityLabel') }}</span><b>{{ weatherNumber(sample.precipitationMmPerHour, 2) }}<small>mm/h</small></b></div>
        </div>
      </template>
      <a-empty v-else :description="t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
    </section>

    <section :aria-label="t('Region.weather.forecast')">
      <header class="weather-heading">
        <strong>{{ t('Region.weather.forecast') }}</strong>
        <a-tag v-if="forecastExpired && forecast" color="warning">{{ t('Region.weather.expired') }}</a-tag>
      </header>
      <template v-if="forecast?.samples.length">
        <div class="weather-chart" role="img" :aria-label="t('Region.weather.forecastChart')"><Echarts :option="option" :library="library" renderer="svg" /></div>
        <p class="weather-secondary weather-range">{{ formatTime(data.times[0]) }} — {{ formatTime(data.times.at(-1)) }}</p>
      </template>
      <a-empty v-else :description="t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
    </section>

    <footer class="weather-footer">
      <span class="weather-secondary">{{ sources.map(snapshot => snapshot.source).filter((value, index, all) => all.indexOf(value) === index).join(' · ') }}</span>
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
import Echarts from '@jetlinks-web-core/components/Echarts'
import { BarChart, LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import dayjs from 'dayjs'
import type { WeatherLocation, WeatherSnapshot } from './types'
import { formatWeatherTime as formatTime, weatherNumber, weatherCoordinates, safeWeatherUrl, weatherForecastData } from './weatherPresentation'

const props = defineProps<{
  location?: WeatherLocation | null
  queryBounds?: number[] | null
  current?: WeatherSnapshot | null
  forecast?: WeatherSnapshot | null
  currentExpired: boolean
  forecastExpired: boolean
  inheritedFrom?: string
}>()
const { t } = useI18n(), { token } = theme.useToken()
const library = [LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent]
const sample = computed(() => props.current?.samples[0])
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
.weather-view { display: flex; flex-direction: column; gap: 24px; min-width: 0; }
.weather-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.weather-heading .ant-tag { margin: 0; }
.weather-secondary, .weather-measures span { color: var(--jet-theme-text-color-secondary); font-size: 12px; }
.weather-condition { display: flex; align-items: center; flex-wrap: wrap; gap: 20px; margin: 8px 0 20px; }
.weather-temperature { font-size: 48px; font-weight: 500; line-height: 1.15; font-variant-numeric: tabular-nums; }
small { font-size: 12px; font-weight: 400; margin-left: 4px; color: var(--jet-theme-text-color-secondary); }
.weather-temperature small { font-size: 20px; }
.weather-measures { display: flex; flex-wrap: wrap; gap: 16px 32px; }
.weather-measures > div { display: flex; flex-direction: column; gap: 4px; }
.weather-measures b { font-size: 18px; font-weight: 500; font-variant-numeric: tabular-nums; }
.weather-chart { height: 240px; min-width: 0; }
.weather-range { margin: 0; text-align: center; }
.weather-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; border-top: 1px solid var(--jet-theme-border-color-split); padding-top: 8px; }
.weather-inherited { color: var(--jet-theme-warning-color); margin: 0; }
.weather-details { max-width: min(360px, 75vw); overflow-wrap: anywhere; }
.weather-details p { margin: 0 0 8px; }
.weather-detail-source { display: flex; flex-direction: column; gap: 4px; margin-top: 12px; }
</style>
