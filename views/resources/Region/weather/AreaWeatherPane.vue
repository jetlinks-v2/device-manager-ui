<template>
  <div class="area-weather-pane">
    <a-empty v-if="!areaId" :description="$t('Region.weather.selectArea')" />
    <a-skeleton v-else-if="loading" active />
    <a-result v-else-if="failed" status="warning" :title="$t('Region.weather.unavailable')">
      <template #extra><a-button @click="load">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-result>
    <template v-else>
      <div class="weather-toolbar">
        <div class="weather-location">
          <EnvironmentOutlined aria-hidden="true" />
          <span class="weather-location-name">{{ report?.location ? report.location.name || $t('Region.weather.coordinates') : $t('Region.weather.unbound') }}</span>
          <span v-if="positionResolved" class="weather-location-coordinates">{{ weatherCoordinates(report?.location) }}</span>
        </div>
        <a-tooltip :title="$t('Region.weather.reload')" :trigger="['hover', 'focus']">
          <a-button type="text" size="small" :aria-label="$t('Region.weather.reload')" @click="load">
            <template #icon><ReloadOutlined aria-hidden="true" /></template>
          </a-button>
        </a-tooltip>
      </div>
      <a-empty v-if="report?.location && !positionResolved" :description="$t('Region.weather.nameUnresolved')" />
      <template v-else-if="report?.location">
        <WeatherView :location="report.location" :query-bounds="report.queryBounds" :current="report.current" :forecast="report.forecast"
          :current-expired="currentExpired" :forecast-expired="forecastExpired" :inherited-from="inheritedFrom" />
      </template>
      <a-empty v-else :description="$t('Region.weather.bindHint')" />
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { EnvironmentOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useAreaWeather } from './useAreaWeather'
import WeatherView from '@device-manager-ui/components/Weather'
import { weatherCoordinates } from '@device-manager-ui/components/Weather/weatherPresentation'
const props = defineProps<{ areaId?: string }>()
const { report, loading, failed, load, currentExpired, forecastExpired } = useAreaWeather(toRef(props, 'areaId'))
const positionResolved = computed(() => report.value?.location?.longitude != null && report.value?.location?.latitude != null)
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
