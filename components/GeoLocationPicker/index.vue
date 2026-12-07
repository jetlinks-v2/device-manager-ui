<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { EnvironmentOutlined } from '@ant-design/icons-vue'
import { ObjectReferenceSelect, SelectOption } from '@jetlinks-web-core/components'
import type { GeoLocationQuery, WeatherLocation } from '@device-manager-ui/api/geo/weather'

const props = defineProps<{ query?: GeoLocationQuery; locations?: WeatherLocation[]; coordinateEnabled?: boolean; nameEnabled?: boolean }>()
const emit = defineEmits<{ select: [query: GeoLocationQuery] }>()
const { t } = useI18n()
const open = ref(false), mode = ref('area'), name = ref(''), context = ref('')
const longitude = ref<number>(), latitude = ref<number>(), exact = ref(false)
const modes = computed(() => [
  { value: 'area', label: t('GeoEnvironment.region'), icon: 'ApartmentOutlined' },
  ...(props.locations?.length ? [{ value: 'location', label: t('GeoEnvironment.configuredLocation'), icon: 'EnvironmentOutlined' }] : []),
  ...(props.coordinateEnabled && props.nameEnabled ? [{ value: 'name', label: t('GeoEnvironment.placeName'), icon: 'SearchOutlined' }] : []),
  ...(props.coordinateEnabled ? [{ value: 'coordinates', label: t('Region.weather.coordinates'), icon: 'AimOutlined' }] : []),
])
const locations = computed(() => (props.locations || []).filter(point => point.id).map(point => ({
  value: point.id, label: point.name || point.id, description: point.coverage,
})))
watch(open, value => {
  if (!value) return
  const query = props.query
  mode.value = query?.name ? 'name' : query?.location ? 'location' : query?.longitude != null ? 'coordinates' : 'area'
  if (!modes.value.some(item => item.value === mode.value)) mode.value = 'area'
  name.value = query?.name || ''; context.value = query?.administrativeContext || ''
  longitude.value = query?.longitude; latitude.value = query?.latitude; exact.value = query?.exact ?? false
})
const valid = computed(() => mode.value === 'name' ? !!name.value.trim()
  : longitude.value != null && latitude.value != null && Number.isFinite(longitude.value) && Number.isFinite(latitude.value)
    && Math.abs(longitude.value) <= 180 && Math.abs(latitude.value) <= 90)
function choose(query: GeoLocationQuery) { emit('select', query); open.value = false }
function selectConfigured(value: unknown) { if (typeof value === 'string') choose({ location: value }) }
function onEnter(event: KeyboardEvent) { if (!event.isComposing) confirm() }
function confirm() {
  if (!valid.value) return
  choose(mode.value === 'name' ? { name: name.value.trim(), administrativeContext: context.value.trim() || undefined }
    : { longitude: longitude.value, latitude: latitude.value, exact: exact.value })
}
</script>
<template>
  <a-popover v-model:open="open" trigger="click" placement="bottomRight" :destroy-tooltip-on-hide="true">
    <template #content>
      <div v-if="open" class="geo-location-picker" @keydown.esc.stop="open = false">
        <a-select v-if="modes.length > 1" v-model:value="mode" :options="modes" :aria-label="t('GeoEnvironment.locationType')" option-label-prop="label">
          <template #option="option"><SelectOption :label="option.label" :icon="option.icon" /></template>
        </a-select>
        <ObjectReferenceSelect v-if="mode === 'area'" :reference="{ targetType: 'area' }" :value="query?.areaId" :label="t('GeoEnvironment.region')" required
          @select="item => { if (item) choose({ areaId: item.id }) }" @cancel="open = false" />
        <a-select v-else-if="mode === 'location'" :value="query?.location" :options="locations" show-search option-filter-prop="label"
          :placeholder="t('GeoEnvironment.chooseLocation')" :aria-label="t('GeoEnvironment.configuredLocation')" @change="selectConfigured">
          <template #option="option"><SelectOption :label="option.label" :description="option.description" icon="EnvironmentOutlined" /></template>
        </a-select>
        <template v-else>
          <template v-if="mode === 'name'">
            <a-input v-model:value="name" :placeholder="t('GeoEnvironment.placeName')" :aria-label="t('GeoEnvironment.placeName')" @press-enter="onEnter" />
            <a-input v-model:value="context" :placeholder="t('GeoEnvironment.context')" :aria-label="t('GeoEnvironment.context')" @press-enter="onEnter" />
          </template>
          <template v-else>
            <span class="geo-location-picker__hint">WGS84</span>
            <div class="geo-location-picker__coordinates">
              <a-input-number v-model:value="longitude" :min="-180" :max="180" :placeholder="t('Region.weather.longitude')" :aria-label="t('Region.weather.longitude')" />
              <a-input-number v-model:value="latitude" :min="-90" :max="90" :placeholder="t('Region.weather.latitude')" :aria-label="t('Region.weather.latitude')" />
            </div>
            <a-checkbox v-model:checked="exact">{{ t('Region.weather.exact') }}</a-checkbox>
          </template>
          <div class="geo-location-picker__actions">
            <a-button type="text" size="small" @click="open = false">{{ t('GeoEnvironment.cancel') }}</a-button>
            <a-button type="primary" size="small" :disabled="!valid" @click="confirm">{{ t('GeoEnvironment.view') }}</a-button>
          </div>
        </template>
      </div>
    </template>
    <a-button type="text" size="small"><EnvironmentOutlined />{{ t('GeoEnvironment.chooseLocation') }}</a-button>
  </a-popover>
</template>
<style scoped>
.geo-location-picker { display: flex; flex-direction: column; gap: var(--space-3, 12px); width: min(320px, calc(100vw - 48px)); }
.geo-location-picker__coordinates { display: flex; gap: var(--space-2, 8px); }
.geo-location-picker__coordinates > * { flex: 1; min-width: 0; }
.geo-location-picker__actions { display: flex; justify-content: flex-end; gap: var(--space-2, 8px); }
.geo-location-picker__hint { color: var(--jet-theme-text-color-secondary); font-size: var(--fs-meta, 12px); }
</style>
