<template>
  <section class="weather-snapshot">
    <header>
      <strong>{{ title }}</strong>
      <a-tag v-if="snapshot" :color="expired ? 'warning' : 'success'">{{ $t(expired ? 'Region.weather.expired' : 'Region.weather.fresh') }}</a-tag>
    </header>
    <template v-if="snapshot">
      <div class="weather-times">
        <span>{{ $t('Region.weather.receivedAt') }} {{ formatTime(snapshot.receivedAt) }}</span>
        <span>{{ $t('Region.weather.publishedAt') }} {{ formatTime(snapshot.publishedAt) }}</span>
        <span v-if="snapshot.requestedLocation">{{ $t('Region.weather.usedCoordinate') }} {{ snapshot.requestedLocation.longitude }}, {{ snapshot.requestedLocation.latitude }}</span>
      </div>
      <a-table :data-source="snapshot.samples" :columns="columns" :pagination="false" size="small" row-key="validTime" :scroll="{ x: 520 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'validTime'">{{ formatTime(record.validTime) }}</template>
          <template v-else>{{ record[column.key] ?? '—' }}</template>
        </template>
      </a-table>
      <div class="weather-source">
        <span>{{ snapshot.source }}</span>
        <template v-for="(attribution, index) in snapshot.attributions" :key="index">
          <a v-if="safeWeatherUrl(attribution)" :href="attribution" target="_blank" rel="noopener noreferrer">{{ $t('Region.weather.attribution') }} {{ index + 1 }}</a>
          <span v-else>{{ attribution }}</span>
        </template>
      </div>
    </template>
    <a-empty v-else :description="$t('Region.weather.noSnapshot')" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { Empty } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { WeatherSnapshot } from '@device-manager-ui/api/geo/weather'
import { formatWeatherTime as formatTime, safeWeatherUrl } from './weatherPresentation'
defineProps<{ title: string; snapshot?: WeatherSnapshot | null; expired: boolean }>()
const { t } = useI18n()
const columns = computed(() => [
  { title: t('Region.weather.validTime'), key: 'validTime', width: 170 },
  { title: t('Region.weather.temperature'), key: 'temperatureC' },
  { title: t('Region.weather.humidity'), key: 'humidityPercent' },
  { title: t('Region.weather.precipitation'), key: 'precipitationMm' },
  { title: t('Region.weather.intensity'), key: 'precipitationMmPerHour' },
])
</script>
<style scoped>
.weather-snapshot header, .weather-times, .weather-source { display: flex; align-items: center; flex-wrap: wrap; gap: 0.75rem; }
.weather-snapshot header { margin-bottom: 0.5rem; }
.weather-times, .weather-source { color: var(--jet-theme-text-color-secondary); font-size: 0.75rem; padding: 0.5rem 0; }
</style>
