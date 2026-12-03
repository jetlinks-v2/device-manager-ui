<template>
  <a-form-item :label="$t('Region.weather.location')">
    <a-alert v-if="failed" type="warning" :message="$t('Region.weather.unavailable')">
      <template #action><a-button type="link" @click="$emit('retry')">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-alert>
    <a-select
      v-else :value="value" :options="options" :loading="loading" allow-clear show-search
      option-filter-prop="label" option-label-prop="label" :placeholder="$t('Region.weather.locationPlaceholder')"
      @change="onChange"
    >
      <template #option="option"><SelectOption :label="option.label" :description="option.description" icon="EnvironmentOutlined" /></template>
    </a-select>
    <p v-if="!loading && !failed && !locations.length" class="weather-location-hint">{{ $t('Region.weather.noLocations') }}</p>
  </a-form-item>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { SelectOption } from '@jetlinks-web-core/components'
import type { WeatherLocation } from '@device-manager-ui/api/geo/weather'
const props = defineProps<{ value?: string; locations: WeatherLocation[]; loading: boolean; failed: boolean }>()
const emit = defineEmits<{ 'update:value': [value: string | undefined]; retry: [] }>()
const onChange = (value: string | undefined) => emit('update:value', value)
const options = computed(() => props.locations.map(location => ({
  value: location.id, label: location.name,
  description: `${location.longitude}, ${location.latitude} · ${location.coverage}`,
})))
</script>
<style scoped>
.weather-location-hint { color: var(--jet-theme-text-color-secondary); margin: 0.375rem 0 0; }
</style>
