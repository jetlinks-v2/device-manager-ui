<template>
  <a-form-item :name="['properties', 'weatherQuery']" :rules="rules">
    <a-form-item-rest>
    <a-radio-group v-if="coordinateEnabled || query" :value="query ? 'coordinates' : 'location'" class="weather-location-mode" :aria-label="$t('Region.weather.location')"
      @change="setMode($event.target.value)">
      <a-radio-button value="location">{{ $t(nameLookupEnabled ? 'Region.weather.nameOrLocation' : 'Region.weather.namedLocation') }}</a-radio-button>
      <a-radio-button value="coordinates">{{ $t('Region.weather.coordinates') }}</a-radio-button>
    </a-radio-group>
    <a-alert v-if="failed" type="warning" :message="$t('Region.weather.unavailable')">
      <template #action><a-button type="link" @click="$emit('retry')">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-alert>
    <div v-else-if="query" class="weather-coordinate-fields">
      <a-input-number :value="query.longitude" :min="-180" :max="180" :aria-label="$t('Region.weather.longitude')"
        :placeholder="$t('Region.weather.longitude')" :disabled="!coordinateEnabled" @change="setCoordinate('longitude', $event)" />
      <a-input-number :value="query.latitude" :min="-90" :max="90" :aria-label="$t('Region.weather.latitude')"
        :placeholder="$t('Region.weather.latitude')" :disabled="!coordinateEnabled" @change="setCoordinate('latitude', $event)" />
      <a-checkbox :checked="query.exact" :disabled="!coordinateEnabled" @change="emit('update:query', { ...query, exact: $event.target.checked })">{{ $t('Region.weather.exact') }}</a-checkbox>
    </div>
    <a-select v-else-if="locations.length || value"
      :value="value" :options="options" :loading="loading" allow-clear show-search
      option-filter-prop="label" option-label-prop="label" :placeholder="$t('Region.weather.locationPlaceholder')"
      @change="onChange"
    >
      <template #option="option"><SelectOption :label="option.label" :description="option.description" icon="EnvironmentOutlined" /></template>
    </a-select>
    <p v-if="query && !query.exact" class="weather-location-hint">{{ $t('Region.weather.gridHint') }}</p>
    <p v-if="!query && !loading && !failed && (nameLookupEnabled || !locations.length)" class="weather-location-hint">{{ $t(nameLookupEnabled ? 'Region.weather.nameFallback' : 'Region.weather.noLocations') }}</p>
    </a-form-item-rest>
  </a-form-item>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SelectOption } from '@jetlinks-web-core/components'
import type { WeatherLocation, GeoLocationQuery } from '@device-manager-ui/api/geo/weather'
const props = defineProps<{ value?: string; query?: GeoLocationQuery; coordinateEnabled: boolean; nameLookupEnabled?: boolean; locations: WeatherLocation[]; loading: boolean; failed: boolean }>()
const emit = defineEmits<{ 'update:value': [value: string | undefined]; 'update:query': [value: GeoLocationQuery | undefined]; retry: [] }>()
const { t } = useI18n()
const onChange = (value: unknown) => {
  emit('update:query', undefined)
  emit('update:value', typeof value === 'string' ? value : undefined)
}
const setMode = (mode: string) => {
  if (mode === 'coordinates') emit('update:value', undefined)
  emit('update:query', mode === 'coordinates' ? { exact: false } : undefined)
}
const setCoordinate = (key: 'longitude' | 'latitude', value: number | string | null) =>
  emit('update:query', { ...props.query, [key]: typeof value === 'number' ? value : undefined })
const rules = [{ validator: async () => {
  if (props.query && (typeof props.query.longitude !== 'number' || typeof props.query.latitude !== 'number')) throw new Error(t('Region.weather.coordinateRequired'))
} }]
const options = computed(() => props.locations.map(location => ({
  value: location.id, label: location.name,
  description: `${location.longitude}, ${location.latitude} · ${location.coverage}`,
})))
</script>
<style scoped lang="less">
.weather-location-hint {
  color: var(--text-color-secondary);
  margin: 0.375rem 0 0;
}

.weather-location-mode {
  margin-bottom: 0.5rem;
}

.weather-coordinate-fields {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
