<template>
  <div class="area-weather-pane">
    <a-empty v-if="!areaId" :description="$t('Region.weather.selectArea')" />
    <a-skeleton v-else-if="loading" active />
    <a-result v-else-if="failed" status="warning" :title="$t('Region.weather.unavailable')">
      <template #extra><a-button @click="load">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-result>
    <template v-else>
      <div class="weather-toolbar">
        <div>
          <strong>{{ report?.location ? report.location.name || $t('Region.weather.coordinates') : $t('Region.weather.unbound') }}</strong>
          <p v-if="positionResolved"><EnvironmentOutlined aria-hidden="true" />{{ weatherCoordinates(report?.location) }}</p>
        </div>
        <a-button size="small" @click="load"><ReloadOutlined aria-hidden="true" />{{ $t('Region.weather.reload') }}</a-button>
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
.weather-toolbar { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem; }
.weather-toolbar p { display: flex; align-items: center; gap: 6px; margin: 0.375rem 0 0; color: var(--jet-theme-text-color-secondary); font-size: 12px; }
</style>
