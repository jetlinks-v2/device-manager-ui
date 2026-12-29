<template>
  <div class="area-weather-pane">
    <a-empty v-if="!areaId" :description="$t('Region.weather.selectArea')" />
    <template v-else>
      <SlantedTabs v-if="tabs.length > 1" v-model:activeKey="product" :options="tabs" size="auto" />
      <div class="weather-toolbar">
        <div class="weather-location">
          <EnvironmentOutlined aria-hidden="true" />
          <span class="weather-location-name">{{ location?.name || previewQuery?.name || areaName || $t(positionResolved ? 'Region.weather.coordinates' : 'GeoEnvironment.region') }}</span>
          <span v-if="positionResolved" class="weather-location-coordinates">{{ weatherCoordinates(location) }}</span>
        </div>
        <GeoLocationPicker :query="query" :locations="locations" :coordinate-enabled="coordinateEnabled" :name-enabled="nameEnabled" @select="previewQuery = $event" />
        <a-tooltip v-if="previewQuery" :title="$t('GeoEnvironment.useRegion')" :trigger="['hover', 'focus']">
          <a-button type="text" size="small" :aria-label="$t('GeoEnvironment.useRegion')" @click="previewQuery = undefined"><UndoOutlined /></a-button>
        </a-tooltip>
        <a-tooltip :title="$t('GeoEnvironment.refresh')" :trigger="['hover', 'focus']">
          <a-button type="text" size="small" :loading="loading" :aria-label="$t('GeoEnvironment.refresh')" @click="load">
            <template #icon><ReloadOutlined aria-hidden="true" /></template>
          </a-button>
        </a-tooltip>
      </div>
      <p v-if="previewQuery" class="weather-context-hint">{{ $t('GeoEnvironment.previewHint') }}</p>
      <a-skeleton v-if="loading && !hasData" active />
      <a-empty v-else-if="!positionResolved && resolutionState !== 'failed'" :description="$t(resolutionState === 'ambiguous' ? 'GeoEnvironment.ambiguous' : 'GeoEnvironment.chooseHint')" />
      <a-result v-else-if="failed && !hasData" status="warning" :title="$t('GeoEnvironment.failed')">
        <template #extra><a-button @click="load">{{ $t('Region.weather.retry') }}</a-button></template>
      </a-result>
      <template v-else>
        <a-alert v-if="failed && (product !== 'weather' || resolutionState === 'failed')" type="warning" :message="$t('Region.weather.refreshFailed')" show-icon />
        <EnvironmentView v-if="solar?.samples?.length || air?.samples?.length" :solar="solar" :air="air" :expired="environmentExpired" />
        <WeatherView v-else-if="product === 'weather' && hasData" :location="location" :query-bounds="report?.queryBounds"
          :current="currentReport?.current" :forecast="forecastReport?.forecast" :product="weatherViewProduct"
          :current-expired="currentExpired" :forecast-expired="forecastExpired" :inherited-from="inheritedFrom"
          :current-loading="currentLoading" :forecast-loading="forecastLoading" :current-failed="currentFailed" :forecast-failed="forecastFailed" />
        <a-empty v-else :description="$t('Region.weather.noSnapshot')" />
      </template>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { EnvironmentOutlined, ReloadOutlined, UndoOutlined } from '@ant-design/icons-vue'
import { useEnvironmentData } from '@device-manager-ui/hooks/useEnvironmentData'
import { useGeoLocation } from '@device-manager-ui/hooks/useGeoLocation'
import GeoLocationPicker from '@device-manager-ui/components/GeoLocationPicker/index.vue'
import WeatherView from '@device-manager-ui/components/Weather'
import EnvironmentView from '@device-manager-ui/components/Weather/EnvironmentView.vue'
import { SlantedTabs } from '@jetlinks-web-core/components'
import type { GeoLocationQuery, WeatherLocation } from '@device-manager-ui/api/geo/weather'
import type { EnvironmentProduct, WeatherProduct } from '@device-manager-ui/components/Weather/types'
import { weatherCoordinates } from '@device-manager-ui/components/Weather/weatherPresentation'
const props = withDefaults(defineProps<{ areaId?: string; areaName?: string; active?: boolean; products?: EnvironmentProduct[];
  weatherProducts?: ('current' | 'hourlyForecast')[]; locations?: WeatherLocation[]; coordinateEnabled?: boolean; nameEnabled?: boolean }>(),
{ active: true, products: () => [], weatherProducts: () => ['current', 'hourlyForecast'], locations: () => [] })
const product = ref<'weather' | EnvironmentProduct>('weather'), { t } = useI18n()
const previewQuery = ref<GeoLocationQuery>()
watch(() => props.areaId, () => { previewQuery.value = undefined }, { flush: 'sync' })
const query = computed(() => previewQuery.value ?? (props.areaId ? { areaId: props.areaId } : undefined))
const { location: resolvedLocation, status: resolutionState, ready, resolve: load } = useGeoLocation(query, computed(() => props.active))
const tabs = computed(() => [
  ...(props.weatherProducts.length ? [{ key: 'weather' as const, label: t('Region.weather.overview'), icon: 'CloudOutlined' }] : []),
  ...props.products.map(key => ({ key, label: t('Region.weather.' + key), icon: key === 'solarRadiation' ? 'BulbOutlined' : 'ExperimentOutlined' })),
])
watch(tabs, options => { if (!options.some(option => option.key === product.value) && options[0]) product.value = options[0].key }, { immediate: true })
const weatherActive = computed(() => props.active && ready.value && product.value === 'weather')
const { report: currentReport, loading: currentLoading, failed: currentFailed, currentExpired } = useEnvironmentData(query,
  ref<WeatherProduct>('current'), computed(() => weatherActive.value && props.weatherProducts.includes('current')))
const { report: forecastReport, loading: forecastLoading, failed: forecastFailed, forecastExpired } = useEnvironmentData(query,
  ref<WeatherProduct>('hourlyForecast'), computed(() => weatherActive.value && props.weatherProducts.includes('hourlyForecast')))
const environmentProduct = computed<WeatherProduct>(() => product.value === 'weather' ? 'solarRadiation' : product.value)
const { solar: environmentSolar, air: environmentAir, loading: environmentLoading, failed: environmentFailed, now } = useEnvironmentData(query,
  environmentProduct, computed(() => props.active && ready.value && product.value !== 'weather'))
const report = computed(() => product.value === 'weather' ? currentReport.value || forecastReport.value : undefined)
const solar = computed(() => product.value === 'solarRadiation' ? environmentSolar.value : undefined)
const air = computed(() => product.value === 'airQuality' || product.value === 'airQualityForecast' ? environmentAir.value : undefined)
const loading = computed(() => resolutionState.value === 'loading' || (product.value === 'weather' ? currentLoading.value || forecastLoading.value : environmentLoading.value))
const failed = computed(() => resolutionState.value === 'failed' || (product.value === 'weather' ? currentFailed.value || forecastFailed.value : environmentFailed.value))
const weatherViewProduct = computed(() => props.weatherProducts.length === 1 ? props.weatherProducts[0] : undefined)
const location = computed(() => report.value?.location || solar.value?.requestedLocation || air.value?.requestedLocation || resolvedLocation.value)
const positionResolved = computed(() => !!resolvedLocation.value)
const hasData = computed(() => product.value === 'weather'
  ? !!(currentReport.value?.current?.samples?.length || forecastReport.value?.forecast?.samples?.length)
  : !!(solar.value?.samples?.length || air.value?.samples?.length))
const environmentExpired = computed(() => (solar.value || air.value)?.expiresAt != null && (solar.value || air.value)!.expiresAt <= now.value)
const inheritedFrom = computed(() => report.value?.sourceAreaId && report.value.sourceAreaId !== report.value.requestedAreaId
  ? report.value.sourceAreaName ?? undefined : undefined)
</script>
<style scoped lang="less">
.area-weather-pane {
  height: 100%;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.weather-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-height: 24px;
}

.weather-location {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  color: var(--text-color-secondary);
  font-size: var(--fs-13);
  line-height: 20px;
}

.weather-location-name {
  overflow-wrap: anywhere;
}

.weather-location-coordinates {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.weather-context-hint {
  margin: 0;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
</style>
