<template>
  <div class="area-weather-pane">
    <a-empty v-if="!areaId" :description="$t('Region.weather.selectArea')" />
    <template v-else>
      <SlantedTabs v-if="tabs.length > 1" v-model:activeKey="product" :options="tabs" size="auto" />
      <a-skeleton v-if="loading && !report && !solar && !air" active />
    <a-result v-else-if="failed && !report && !solar && !air" status="warning" :title="$t('Region.weather.unavailable')">
      <template #extra><a-button @click="load">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-result>
    <template v-else>
      <a-alert v-if="failed && product !== 'weather'" type="warning" :message="$t('Region.weather.refreshFailed')" show-icon />
      <div class="weather-toolbar">
        <div class="weather-location">
          <EnvironmentOutlined aria-hidden="true" />
          <span class="weather-location-name">{{ location ? location.name || $t('Region.weather.coordinates') : $t('Region.weather.unbound') }}</span>
          <span v-if="positionResolved" class="weather-location-coordinates">{{ weatherCoordinates(location) }}</span>
        </div>
        <a-tooltip :title="$t('Region.weather.reload')" :trigger="['hover', 'focus']">
          <a-button type="text" size="small" :loading="loading" :aria-label="$t('Region.weather.reload')" @click="load">
            <template #icon><ReloadOutlined aria-hidden="true" /></template>
          </a-button>
        </a-tooltip>
      </div>
      <EnvironmentView v-if="solar || air" :solar="solar" :air="air" :expired="environmentExpired" />
      <a-empty v-else-if="location && !positionResolved" :description="$t('Region.weather.nameUnresolved')" />
      <template v-else-if="report?.location && product === 'weather'">
        <WeatherView :location="report.location" :query-bounds="report.queryBounds" :current="currentReport?.current" :forecast="forecastReport?.forecast"
          :product="weatherViewProduct" :current-expired="currentExpired" :forecast-expired="forecastExpired" :inherited-from="inheritedFrom"
          :current-loading="currentLoading" :forecast-loading="forecastLoading" :current-failed="currentFailed" :forecast-failed="forecastFailed" />
      </template>
      <a-empty v-else :description="$t(product === 'weather' ? 'Region.weather.bindHint' : 'Region.weather.noSnapshot')" />
    </template>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { EnvironmentOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useAreaWeather } from './useAreaWeather'
import WeatherView from '@device-manager-ui/components/Weather'
import EnvironmentView from '@device-manager-ui/components/Weather/EnvironmentView.vue'
import { SlantedTabs } from '@jetlinks-web-core/components'
import type { EnvironmentProduct, WeatherProduct } from '@device-manager-ui/components/Weather/types'
import { weatherCoordinates } from '@device-manager-ui/components/Weather/weatherPresentation'
const props = withDefaults(defineProps<{ areaId?: string; active?: boolean; products?: EnvironmentProduct[]; weatherProducts?: ('current' | 'hourlyForecast')[] }>(), { active: true, products: () => [], weatherProducts: () => ['current', 'hourlyForecast'] })
const product = ref<'weather' | EnvironmentProduct>('weather'), { t } = useI18n()
const tabs = computed(() => [
  ...(props.weatherProducts.length ? [{ key: 'weather' as const, label: t('Region.weather.overview'), icon: 'CloudOutlined' }] : []),
  ...props.products.map(key => ({ key, label: t(`Region.weather.${key}`), icon: key === 'solarRadiation' ? 'BulbOutlined' : 'ExperimentOutlined' })),
])
watch(tabs, options => { if (!options.some(option => option.key === product.value) && options[0]) product.value = options[0].key }, { immediate: true })
const areaId = toRef(props, 'areaId')
const weatherActive = computed(() => props.active && product.value === 'weather')
const { report: currentReport, loading: currentLoading, failed: currentFailed, load: loadCurrent, currentExpired } = useAreaWeather(areaId,
  ref<WeatherProduct>('current'), computed(() => weatherActive.value && props.weatherProducts.includes('current')))
const { report: forecastReport, loading: forecastLoading, failed: forecastFailed, load: loadForecast, forecastExpired } = useAreaWeather(areaId,
  ref<WeatherProduct>('hourlyForecast'), computed(() => weatherActive.value && props.weatherProducts.includes('hourlyForecast')))
const environmentProduct = computed<WeatherProduct>(() => product.value === 'weather' ? 'solarRadiation' : product.value)
const { solar: environmentSolar, air: environmentAir, loading: environmentLoading, failed: environmentFailed, load: loadEnvironment, now } = useAreaWeather(areaId,
  environmentProduct, computed(() => props.active && product.value !== 'weather'))
const report = computed(() => product.value === 'weather' ? currentReport.value || forecastReport.value : undefined)
const solar = computed(() => product.value === 'solarRadiation' ? environmentSolar.value : undefined)
const air = computed(() => product.value === 'airQuality' || product.value === 'airQualityForecast' ? environmentAir.value : undefined)
const loading = computed(() => product.value === 'weather' ? currentLoading.value || forecastLoading.value : environmentLoading.value)
const failed = computed(() => product.value === 'weather' ? currentFailed.value || forecastFailed.value : environmentFailed.value)
const weatherViewProduct = computed(() => props.weatherProducts.length === 1 ? props.weatherProducts[0] : undefined)
async function load() {
  if (product.value !== 'weather') return loadEnvironment()
  await Promise.all(props.weatherProducts.map(key => key === 'current' ? loadCurrent() : loadForecast()))
}
const location = computed(() => report.value?.location || solar.value?.requestedLocation || air.value?.requestedLocation)
const positionResolved = computed(() => location.value?.longitude != null && location.value?.latitude != null)
const environmentExpired = computed(() => (solar.value || air.value)?.expiresAt != null && (solar.value || air.value)!.expiresAt <= now.value)
const inheritedFrom = computed(() => report.value?.sourceAreaId && report.value.sourceAreaId !== report.value.requestedAreaId
  ? report.value.sourceAreaName ?? undefined : undefined)
</script>
<style scoped>
.area-weather-pane { height: 100%; min-height: 0; overflow: auto; padding: 1rem; display: flex; flex-direction: column; gap: 1rem; }
.weather-toolbar { display: flex; align-items: center; gap: 12px; min-height: 24px; }
.weather-location { flex: 1; min-width: 0; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; color: var(--jet-theme-text-color-secondary); font-size: 13px; line-height: 20px; }
.weather-location-name { overflow-wrap: anywhere; }
.weather-location-coordinates { font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
