<template>
  <div class="environment-view">
    <p v-if="inheritedFrom" class="environment-inherited">{{ t('Region.weather.inheritedFrom', { name: inheritedFrom }) }}</p>
    <header class="environment-heading">
      <BulbOutlined v-if="solar" aria-hidden="true" /><ExperimentOutlined v-else aria-hidden="true" />
      <strong>{{ t(solar ? 'Region.weather.solar' : air?.forecast ? 'Region.weather.airForecast' : 'Region.weather.air') }}</strong>
      <a-tag v-if="expired" color="warning">{{ t('Region.weather.expired') }}</a-tag>
      <a-select v-if="indexes.length" v-model:value="indexCode" size="small" :aria-label="t('Region.weather.aqiStandard')" class="environment-standard">
        <a-select-option v-for="item in indexes" :key="item.code" :value="item.code">
          <SelectOption :label="item.name || item.code" :description="item.code" icon="ExperimentOutlined" />
        </a-select-option>
      </a-select>
    </header>
    <p v-if="solar" class="environment-note">{{ t('Region.weather.solarHint') }}</p>
    <template v-if="air && !air.forecast && air.samples.length">
      <div class="air-summary">
        <div v-if="selectedIndex" class="air-index"><span>AQI</span><b>{{ selectedIndex.display || weatherNumber(selectedIndex.aqi, 0) }}</b><span>{{ selectedIndex.category }}</span><small>{{ selectedIndex.name || selectedIndex.code }}</small></div>
        <div class="pollutant-readings">
          <div v-for="item in air.samples[0].pollutants" :key="item.code" class="pollutant-reading"><span>{{ item.name || item.code }}</span><b>{{ weatherNumber(item.value) }}<small>{{ item.unit }}</small></b><small v-if="item.averagingMillis">{{ t('Region.weather.averagingMinutes', { minutes: item.averagingMillis / 60000 }) }}</small></div>
        </div>
      </div>
      <p class="environment-note">{{ t('Region.weather.validTime') }} {{ formatTime(air.samples[0].validTime) }}</p>
    </template>
    <template v-else-if="solar?.samples.length || air?.samples.length">
      <a-radio-group v-if="air" v-model:value="airField" size="small" :aria-label="t('Region.weather.property')">
        <a-radio-button v-if="indexes.length" value="aqi">AQI</a-radio-button>
        <a-radio-button v-for="item in pollutants" :key="item.code" :value="item.code">{{ item.name || item.code }}</a-radio-button>
      </a-radio-group>
      <div class="environment-chart" role="img" :aria-label="t(solar ? 'Region.weather.solar' : 'Region.weather.airForecast')"><Echarts :option="option" :library="library" renderer="svg" /></div>
    </template>
    <a-empty v-else :description="t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
    <footer v-if="snapshot" class="environment-footer">
      <span>{{ snapshot.source === 'qweather' ? t('Region.weather.qweather') : snapshot.source }}</span>
      <a-popover :trigger="['click']" placement="topRight">
        <template #content><div class="environment-details">
          <p>{{ t('Region.weather.usedCoordinate') }} {{ weatherCoordinates(snapshot.requestedLocation) }}</p>
          <p>{{ snapshot.requestedLocation?.coverage || t('Region.weather.coverageHint') }}</p>
          <p v-if="snapshot.queryBounds">{{ t('Region.weather.gridHint') }}</p>
          <p>{{ t('Region.weather.receivedAt') }} {{ formatTime(snapshot.receivedAt) }}</p>
          <p>{{ t('Region.weather.publishedAt') }} {{ formatTime(snapshot.publishedAt) }}</p>
          <p>{{ t('Region.weather.expiresAt') }} {{ formatTime(snapshot.expiresAt) }}</p>
          <p v-for="(attribution, index) in snapshot.attributions" :key="index"><a v-if="safeWeatherUrl(attribution)" :href="attribution" target="_blank" rel="noopener noreferrer">{{ t('Region.weather.attribution') }} {{ index + 1 }}</a><span v-else>{{ attribution }}</span></p>
        </div></template>
        <a-button type="link" size="small">{{ t('Region.weather.sourceDetails') }}</a-button>
      </a-popover>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Empty, theme } from 'ant-design-vue'
import { BulbOutlined, ExperimentOutlined } from '@ant-design/icons-vue'
import { SelectOption } from '@jetlinks-web-core/components'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { LineChart } from 'echarts/charts'
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import dayjs from 'dayjs'
import type { AirQualitySnapshot, SolarRadiationSnapshot } from './types'
import { formatWeatherTime as formatTime, weatherNumber, weatherCoordinates, safeWeatherUrl } from './weatherPresentation'

const props = defineProps<{ solar?: SolarRadiationSnapshot; air?: AirQualitySnapshot; expired?: boolean }>()
const { t } = useI18n(), { token } = theme.useToken()
const library = [LineChart, AriaComponent, GridComponent, LegendComponent, TooltipComponent]
const snapshot = computed(() => props.solar || props.air)
const inheritedFrom = computed(() => snapshot.value?.sourceAreaId && snapshot.value.sourceAreaId !== snapshot.value.requestedAreaId ? snapshot.value.sourceAreaName : undefined)
const indexes = computed(() => [...new Map(props.air?.samples.flatMap(sample => sample.indexes).map(item => [item.code, item]) || []).values()])
const pollutants = computed(() => [...new Map(props.air?.samples.flatMap(sample => sample.pollutants).map(item => [item.code, item]) || []).values()])
const indexCode = ref<string>(), airField = ref('aqi')
watch(indexes, values => { if (!values.some(item => item.code === indexCode.value)) indexCode.value = values[0]?.code }, { immediate: true })
watch(pollutants, values => { if (airField.value === 'aqi' && indexes.value.length) return; if (!values.some(item => item.code === airField.value)) airField.value = values[0]?.code || 'aqi' }, { immediate: true })
const selectedIndex = computed(() => props.air?.samples[0]?.indexes.find(item => item.code === indexCode.value))
const concentrationUnit = computed(() => pollutants.value.find(item => item.code === airField.value)?.unit)
const option = computed<EChartsOption>(() => {
  const solarFields = ['ghiWm2', 'dniWm2', 'dhiWm2'] as const
  const times = (props.solar?.samples || props.air?.samples || []).map(sample => sample.validTime)
  const series: EChartsOption['series'] = props.solar ? solarFields.map(field => ({ type: 'line', name: t(`Region.weather.${field}`),
    data: props.solar!.samples.map(sample => sample[field] ?? null), connectNulls: false, showSymbol: false })) : [{ type: 'line',
    name: airField.value === 'aqi' ? indexes.value.find(item => item.code === indexCode.value)?.name || indexCode.value : pollutants.value.find(item => item.code === airField.value)?.name || airField.value,
    data: props.air?.samples.map(sample => airField.value === 'aqi' ? sample.indexes.find(item => item.code === indexCode.value)?.aqi ?? null
      : sample.pollutants.find(item => item.code === airField.value && item.unit === concentrationUnit.value)?.value ?? null) || [], connectNulls: false, showSymbol: false }]
  return { animation: false, aria: { enabled: true }, color: [token.value.colorPrimary, token.value.colorWarning, token.value.colorSuccess],
    textStyle: { color: token.value.colorTextSecondary, fontFamily: token.value.fontFamily },
    legend: { top: 0, textStyle: { color: token.value.colorTextSecondary } }, grid: { top: 55, bottom: 32, left: 50, right: 20 },
    tooltip: { trigger: 'axis', renderMode: 'richText' },
    xAxis: { type: 'category', data: times.map(time => time == null ? '—' : dayjs(time).format('MM-DD HH:mm')), axisLabel: { hideOverlap: true } },
    yAxis: { type: 'value', name: props.solar ? 'W/m²' : airField.value === 'aqi' ? 'AQI' : concentrationUnit.value || '', min: 0, splitLine: { lineStyle: { color: token.value.colorBorderSecondary, type: 'dashed' } } }, series }
})
</script>
<style scoped>
.environment-view { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.environment-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.environment-standard { margin-inline-start: auto; min-width: 180px; max-width: 100%; }
.environment-note, .environment-footer, .air-index > span, small, .pollutant-reading > span { color: var(--jet-theme-text-color-secondary); font-size: 12px; }
.environment-note { margin: 0; }
.environment-chart { height: 280px; min-width: 0; }
.air-summary { display: flex; align-items: center; flex-wrap: wrap; gap: 32px; padding: 16px 0; }
.air-index { display: flex; flex-direction: column; min-width: 130px; gap: 4px; }
.air-index b { font-size: 54px; line-height: 1.15; font-weight: 500; font-variant-numeric: tabular-nums; }
.pollutant-readings { flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 24px; }
.pollutant-reading { display: flex; flex-direction: column; gap: 4px; }
.pollutant-reading b { font-size: 24px; font-weight: 500; font-variant-numeric: tabular-nums; }
.pollutant-reading b small { margin-inline-start: 4px; font-weight: 400; }
.environment-footer { display: flex; align-items: center; justify-content: space-between; border-top: 1px solid var(--jet-theme-border-color-split); padding-top: 8px; }
.environment-details { max-width: min(360px, 75vw); overflow-wrap: anywhere; }
.environment-inherited { color: var(--jet-theme-warning-color); margin: 0; }
</style>
