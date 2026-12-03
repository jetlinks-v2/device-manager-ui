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
          <p v-if="positionResolved">{{ report?.location?.longitude }}, {{ report?.location?.latitude }}<template v-if="report?.location?.coverage"> · {{ report.location.coverage }}</template></p>
        </div>
        <a-button @click="load">{{ $t('Region.weather.reload') }}</a-button>
      </div>
      <a-empty v-if="report?.location && !positionResolved" :description="$t('Region.weather.nameUnresolved')" />
      <template v-else-if="report?.location">
        <a-alert type="info" :message="$t('Region.weather.coverageHint')" show-icon />
        <span v-if="report.queryBounds">{{ $t('Region.weather.gridHint') }}</span>
        <WeatherSnapshotView :title="$t('Region.weather.current')" :snapshot="report.current" :expired="currentExpired" />
        <WeatherSnapshotView :title="$t('Region.weather.forecast')" :snapshot="report.forecast" :expired="forecastExpired" />
      </template>
      <a-empty v-else :description="$t('Region.weather.bindHint')" />
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useAreaWeather } from './useAreaWeather'
import WeatherSnapshotView from './WeatherSnapshotView.vue'
const props = defineProps<{ areaId?: string }>()
const { report, loading, failed, load, currentExpired, forecastExpired } = useAreaWeather(toRef(props, 'areaId'))
const positionResolved = computed(() => report.value?.location?.longitude != null && report.value?.location?.latitude != null)
</script>
<style scoped>
.area-weather-pane { height: 100%; min-height: 0; overflow: auto; padding: 1rem; display: flex; flex-direction: column; gap: 1rem; }
.weather-toolbar { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 0.75rem; }
.weather-toolbar p { margin: 0.375rem 0 0; color: var(--jet-theme-text-color-secondary); }
</style>
