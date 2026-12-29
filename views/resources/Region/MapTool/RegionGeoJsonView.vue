<template>
  <div class="region-geojson-view">
    <a-skeleton v-if="loading" active />
    <a-result v-else-if="failed && !data" class="region-geojson-placeholder" status="warning" :title="t('Region.map.loadFailed')">
      <template #extra>
        <a-button @click="load">{{ t('Region.weather.retry') }}</a-button>
      </template>
    </a-result>
    <a-empty v-else-if="!data" class="region-geojson-placeholder" :description="t('Region.map.noGeometry')" />
    <template v-else>
      <div class="region-geojson-chart" role="img" :aria-label="t('Region.map.boundary', { name })"><Echarts :option="option" :library="library" /></div>
      <div class="region-geojson-caption">
        <span>{{ t('Region.map.readOnly') }}</span>
        <span v-if="coordinateSystem">{{ coordinateSystem }}</span>
        <a-tooltip v-if="source" :title="source"><InfoCircleOutlined :aria-label="t('Region.map.source')" tabindex="0" /></a-tooltip>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { InfoCircleOutlined } from '@ant-design/icons-vue'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { registerMap, use } from 'echarts/core'
import { MapChart } from 'echarts/charts'
import { AriaComponent, GeoComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import { getBuiltinGeography } from '@device-manager-ui/api/geo/region'
import { regionGeoJson, type RegionFeatureCollection } from './regionGeoJson'

const props = defineProps<{ code?: string; geometry?: unknown; name?: string; builtin: boolean }>()
const { t } = useI18n(), { token } = theme.useToken()
const library = [MapChart, GeoComponent, TooltipComponent, AriaComponent]
use(library)
const mapName = `region-boundary-${useId()}`
const data = ref<RegionFeatureCollection>(), loading = ref(false), failed = ref(false)
let generation = 0
const coordinateSystem = computed(() => data.value?.features[0]?.properties.coordinateSystem)
const source = computed(() => {
  const properties = data.value?.features[0]?.properties
  return properties?.source ? [properties.source, properties.version].filter(Boolean).join(' · ') : ''
})
async function load() {
  const sequence = ++generation
  data.value = undefined; failed.value = false; loading.value = false
  let geometry = regionGeoJson(props.geometry, props.name)
  if (!geometry && props.builtin && props.code && /^[0-9]{6}$/.test(props.code)) {
    loading.value = true
    try {
      const response = await getBuiltinGeography(props.code)
      if (sequence !== generation) return
      if (!response.success && response.status === 404) return
      if (!response.success) throw new Error('Boundary unavailable')
      geometry = regionGeoJson(response.result, props.name)
      if (!geometry) throw new Error('Invalid boundary')
    } catch (error: unknown) {
      if (sequence !== generation) return
      const status = (error as { response?: { status?: number } }).response?.status
      failed.value = status !== 404
    } finally { if (sequence === generation) loading.value = false }
  }
  if (sequence !== generation || !geometry) return
  registerMap(mapName, geometry)
  data.value = geometry
}
watch([() => props.code, () => props.geometry, () => props.builtin, () => props.name], load, { immediate: true })
onBeforeUnmount(() => {
  generation++
  // Echarts keeps registered source geometry globally; release the heavy data owned by this view.
  registerMap(mapName, { type: 'FeatureCollection', features: [] })
})
const option = computed<EChartsOption>(() => ({
  animation: false, aria: { enabled: true },
  tooltip: { trigger: 'item', renderMode: 'richText' },
  series: [{ type: 'map', map: mapName, roam: true, selectedMode: false,
    label: { show: false },
    itemStyle: { areaColor: token.value.colorPrimaryBg, borderColor: token.value.colorPrimary, borderWidth: 1 },
    emphasis: { label: { show: true, color: token.value.colorText }, itemStyle: { areaColor: token.value.colorPrimaryBgHover } },
  }],
}))
</script>
<style scoped lang="less">
.region-geojson-view {
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  padding: 16px;
}

.region-geojson-placeholder {
  margin: auto;
}

.region-geojson-chart {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 240px;
  overflow: hidden;
}

.region-geojson-caption {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
  padding-top: 8px;
}
</style>
