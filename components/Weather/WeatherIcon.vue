<template>
  <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
    class="weather-icon" :class="`weather-icon--${kind}`" aria-hidden="true" focusable="false">
    <g v-if="kind === 'sun' || kind === 'partlyCloudy'" class="weather-icon-sun">
      <g v-if="kind === 'sun'"><circle cx="32" cy="32" r="12" /><path d="M32 8v6m0 36v6M8 32h6m36 0h6M15 15l4 4m26 26 4 4M15 49l4-4m26-26 4-4" /></g>
      <g v-else><circle cx="23" cy="22" r="9" /><path d="M23 6v4M7 22h4m1-11 3 3m20-3-3 3M12 33l3-3" /></g>
    </g>
    <path v-if="kind === 'moon'" class="weather-icon-moon" d="M42 11a22 22 0 1 0 11 30A21 21 0 0 1 42 11Z" />
    <path v-if="kind === 'cloudyNight'" class="weather-icon-moon" d="M27 7a14 14 0 1 0 12 21A15 15 0 0 1 27 7Z" />
    <path v-if="cloud" class="weather-icon-cloud" d="M18 42C5 42 5 25 18 25c2-13 21-15 26-2 16-3 20 19 4 19H18Z" />
    <g v-if="kind === 'rain' || kind === 'precipitation'" class="weather-icon-water"><path d="m20 49-4 8m16-8-4 8m16-8-4 8" /></g>
    <path v-if="kind === 'thunder'" class="weather-icon-sun" d="m33 38-9 13h8l-3 10 13-16h-9l4-7Z" />
    <g v-if="kind === 'snow'" class="weather-icon-water">
      <path d="M21 49v10m-4-7 8 4m-8 0 8-4m18-3v10m-4-7 8 4m-8 0 8-4" />
    </g>
    <path v-if="kind === 'cold'" class="weather-icon-water" d="M32 7v50M10 19l44 26M10 45l44-26M25 12l7 7 7-7m-14 40 7-7 7 7M11 27l10-3-2-10m34 23-10 3 2 10M11 37l10 3-2 10m34-23-10-3 2-10" />
    <g v-if="kind === 'sleet'" class="weather-icon-water"><path d="m19 49-4 8m17-8-4 8m16-8v10m-4-7 8 4m-8 0 8-4" /></g>
    <path v-if="kind === 'fog'" class="weather-icon-mist" d="M10 49h33m-23 7h34M6 56h6" />
    <g v-if="kind === 'haze' || kind === 'dust'" class="weather-icon-dust">
      <circle cx="40" cy="19" r="8" />
      <path d="M9 34h39m-29 8h36M8 50h33" />
      <path v-if="kind === 'dust'" d="M8 24h11m-5-8h5m28 34h6" />
    </g>
    <g v-if="kind === 'hot'" class="weather-icon-heat"><path d="M27 35V14a5 5 0 0 1 10 0v21a12 12 0 1 1-10 0Z" /><path d="M32 23v23m0 0v1" stroke-width="5" /></g>
    <g v-if="kind === 'dewPoint'" class="weather-icon-water"><path d="M24 35V14a5 5 0 0 1 10 0v21a11 11 0 1 1-10 0Z" /><path d="M29 24v22m0 0v1" stroke-width="4" /><path d="M49 17s-7 8-7 13a7 7 0 0 0 14 0c0-5-7-13-7-13Z" /></g>
    <g v-if="kind === 'humidity'" class="weather-icon-water"><path d="M32 7S14 28 14 40a18 18 0 0 0 36 0C50 28 32 7 32 7Z" /><path d="M22 41a10 10 0 0 0 10 10" /></g>
    <g v-if="kind === 'intensity'" class="weather-icon-water"><path d="M10 43a23 23 0 0 1 44 0M16 44h32M32 16v5M16 23l4 4m28-4-4 4M32 38l8-10" /><circle cx="32" cy="38" r="3" /><path d="m23 51-3 6m15-6-3 6m15-6-3 6" /></g>
    <g v-if="kind === 'unknown'" class="weather-icon-mist"><circle cx="32" cy="32" r="22" /><path d="M25 25a7 7 0 0 1 14 1c0 5-7 6-7 11m0 7h.01" /></g>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { WeatherIconKind } from './weatherIcons'
const props = defineProps<{ kind: WeatherIconKind }>()
const cloud = computed(() => ['cloud', 'partlyCloudy', 'cloudyNight', 'rain', 'thunder', 'snow', 'sleet', 'fog', 'precipitation'].includes(props.kind))
</script>
<style scoped>
.weather-icon { width: 1em; height: 1em; flex: none; overflow: visible; }
.weather-icon-cloud { fill: var(--weather-cloud-fill, transparent); stroke: var(--weather-muted, currentColor); }
.weather-icon-sun, .weather-icon-dust { stroke: var(--weather-warm, currentColor); fill: var(--weather-warm-fill, transparent); }
.weather-icon-moon { stroke: var(--weather-accent, currentColor); fill: var(--weather-cool-fill, transparent); }
.weather-icon-water { stroke: var(--weather-accent, currentColor); }
.weather-icon-mist { stroke: var(--weather-muted, currentColor); }
.weather-icon-heat { stroke: var(--weather-hot, currentColor); }
</style>
