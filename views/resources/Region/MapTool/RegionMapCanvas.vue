<template>
  <div class="region-map-canvas">
    <AMapComponent v-if="view.hasMapKey" @init="onMapInit">
      <el-amap-polygon v-for="(polygon, index) in polygons" :key="`${polygon.id}:${index}`" :path="polygon.path"
        :stroke-color="token.colorPrimary" :stroke-weight="polygon.current ? 2 : 1" :fill-color="token.colorPrimary"
        :fill-opacity="polygon.current ? 0 : 0.12" @click="!polygon.current && emit('navigate', polygon.id)" />
      <el-amap-marker-cluster v-if="view.points.length" :points="markers" :extra-options="markerOptions" @click="onMarkerClick" />
    </AMapComponent>
    <Echarts v-else :option="option" :events="events" :library="library" @ready="onChartReady" />
    <div v-if="selected.length" class="region-map-selection">
      <div class="region-map-selection__header">
        <strong>{{ selected.length === 1 ? selected[0].name : t('Region.map.objectsAtPoint', { count: selected.length }) }}</strong>
        <a-button type="text" size="small" :aria-label="t('Region.map.closeSelection')" @click="selected = []"><CloseOutlined /></a-button>
      </div>
      <a-list size="small" :data-source="selected" :pagination="selected.length > 6 ? { pageSize: 6, size: 'small', showSizeChanger: false } : false">
        <template #renderItem="{ item }">
          <a-list-item>
            <div class="region-map-object"><span>{{ item.name }} <a-tag v-if="item.demo">{{ t('Region.map.demo') }}</a-tag></span><small>{{ item.coordinates.map((value: number) => value.toFixed(4)).join(', ') }}</small></div>
            <a-button v-if="view.canOpenDetails" type="link" size="small" @click="emit('open', item)">{{ t('Region.map.details') }}</a-button>
          </a-list-item>
        </template>
      </a-list>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { CloseOutlined } from '@ant-design/icons-vue'
import AMapComponent from '@jetlinks-web-core/components/AMapComponent'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { i18nText } from '@jetlinks-web-core/components'
import { registerMap, use, type ECharts } from 'echarts/core'
import { ScatterChart } from 'echarts/charts'
import { AriaComponent, GeoComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import type { GeoMapPoint } from '@device-manager-ui/api/geo/map'
import type { RegionMapScene } from './useRegionMapView'
import { clusterMapPoints, regionBounds, type MapPointCluster } from './mapPoints'

interface MapView { scene: RegionMapScene; points: GeoMapPoint[]; childrenVisible: boolean; hasMapKey: boolean; canOpenDetails: boolean }
interface NativeMap { setBounds(bounds: unknown): void; getZoom(): number; setZoomAndCenter(zoom: number, center: number[]): void }
const props = defineProps<{ view: MapView }>()
const emit = defineEmits<{ navigate: [id: string]; open: [point: GeoMapPoint] }>()
const { t, locale } = useI18n(), { token } = theme.useToken()
const chart = shallowRef<ECharts>(), native = shallowRef<NativeMap>(), selected = shallowRef<GeoMapPoint[]>([]), roam = ref(0)
const mapName = `region-scene-${useId()}`
const library = [GeoComponent, TooltipComponent, AriaComponent, ScatterChart]
use(library)
const features = computed(() => [...props.view.scene.boundary.features, ...(props.view.childrenVisible ? props.view.scene.children.features : [])])
const names = computed(() => new Map(features.value.map(feature => [String(feature.properties.areaId), i18nText(String(feature.properties.name || ''),
  (feature.properties.i18nMessages as Record<string, Record<string, string>> | undefined)?.name, locale.value)])))
watch(features, values => {
  registerMap(mapName, { type: 'FeatureCollection', features: values.map(feature => ({ ...feature,
    properties: { ...feature.properties, name: String(feature.properties.areaId) } })) })
}, { immediate: true })
const clusters = computed(() => {
  void roam.value
  if (!chart.value) return []
  return clusterMapPoints(props.view.points, point => chart.value!.convertToPixel({ geoIndex: 0 }, point))
})
const option = computed<EChartsOption>(() => ({
  animation: false, aria: { enabled: true, label: { description: t('Region.map.boundary', { name: names.value.get(props.view.scene.area.id) || props.view.scene.area.name }) } },
  tooltip: { trigger: 'item', renderMode: 'richText', confine: true,
    formatter: (value: unknown) => {
      const item = value as { name?: string; data?: MapPointCluster }
      return item.data?.points ? item.data.points.length === 1 ? item.data.points[0].name : t('Region.map.objectsAtPoint', { count: item.data.points.length })
        : names.value.get(item.name || '') || ''
    } },
  geo: { id: 'region', map: mapName, roam: true, selectedMode: false,
    label: { show: false }, itemStyle: { areaColor: token.value.colorPrimaryBg, borderColor: token.value.colorPrimary, borderWidth: 1 },
    emphasis: { label: { show: true, formatter: value => names.value.get(value.name) || value.name, color: token.value.colorText },
      itemStyle: { areaColor: token.value.colorPrimaryBgHover } },
    regions: [{ name: props.view.scene.area.id, itemStyle: { areaColor: 'transparent', borderWidth: 2 } }],
  },
  series: [{ id: 'objects', type: 'scatter', coordinateSystem: 'geo', data: clusters.value,
    symbolSize: (_value: unknown, params: unknown) => (params as { data: MapPointCluster }).data.points.length > 1 ? 28 : 10,
    label: { show: true, formatter: params => (params.data as unknown as MapPointCluster).points.length > 1
      ? String((params.data as unknown as MapPointCluster).points.length) : '', color: token.value.colorTextLightSolid, fontSize: 11 },
    itemStyle: { color: token.value.colorPrimary, borderColor: token.value.colorBgContainer, borderWidth: 1.5 },
    emphasis: { scale: 1.25 }, z: 10,
  }],
}))
function onChartReady(instance: ECharts) { chart.value = instance }
function choose(cluster: MapPointCluster) {
  const different = cluster.points.some(point => point.coordinates[0] !== cluster.points[0].coordinates[0] || point.coordinates[1] !== cluster.points[0].coordinates[1])
  const current = chart.value?.getOption().geo as { zoom?: number }[] | undefined
  const zoom = current?.[0]?.zoom || 1
  if (cluster.points.length > 1 && different && zoom < 64 && chart.value) {
    selected.value = []
    chart.value.setOption({ geo: { id: 'region', center: cluster.value, zoom: zoom * 2 } }); roam.value++
  } else selected.value = cluster.points
}
const events = {
  georoam: () => { roam.value++ },
  click: (value: unknown) => {
    const event = value as { name?: string; data?: MapPointCluster; componentType?: string }
    if (event.data?.points) choose(event.data)
    else if (event.componentType === 'geo' && event.name && event.name !== props.view.scene.area.id) emit('navigate', event.name)
  },
}
const polygons = computed(() => features.value.flatMap(feature => (feature.geometry.type === 'Polygon'
  ? [feature.geometry.coordinates] : feature.geometry.coordinates).map(path => ({ path, id: String(feature.properties.areaId),
    current: feature.properties.areaId === props.view.scene.area.id }))))
const markers = computed(() => props.view.points.map(point => ({ ...point, lnglat: [...point.coordinates] })))
const markerOptions = {
  gridSize: 44, zoomOnClick: false,
  renderMarker(context: { marker: { setExtData(value: unknown): void; setContent(value: HTMLElement): void }; data: GeoMapPoint[] }) {
    context.marker.setExtData(context.data[0])
    const dot = document.createElement('span'); dot.className = 'region-map-point'; context.marker.setContent(dot)
  },
}
function fitNative(points: number[][]) {
  if (!native.value || !points.length) return
  const lng = points.map(point => point[0]), lat = points.map(point => point[1])
  native.value.setBounds(new AMap.Bounds(new AMap.LngLat(Math.min(...lng), Math.min(...lat)), new AMap.LngLat(Math.max(...lng), Math.max(...lat))))
}
function onMapInit(instance: NativeMap) {
  native.value = instance
  const bounds = regionBounds(features.value)
  if (bounds) fitNative([[bounds[0], bounds[1]], [bounds[2], bounds[3]]])
}
function onMarkerClick(event: { clusterData: GeoMapPoint[]; marker: { getExtData(): GeoMapPoint } }) {
  const values = event.clusterData.length ? event.clusterData : [event.marker.getExtData()]
  if (!values[0]?.objectId) return
  if (values.length === 1 || values.every(point => point.coordinates.join(',') === values[0].coordinates.join(','))) selected.value = values
  else fitNative(values.map(point => point.coordinates))
}
onBeforeUnmount(() => { registerMap(mapName, { type: 'FeatureCollection', features: [] }) })
</script>
<style scoped>
.region-map-canvas { position: relative; width: 100%; height: 100%; min-height: 0; }
.region-map-selection { position: absolute; left: 12px; bottom: 12px; width: min(320px, calc(100% - 24px)); max-height: calc(100% - 24px); overflow: auto; z-index: 20; padding: 8px 12px; border: 1px solid v-bind('token.colorBorderSecondary'); border-radius: 8px; background: v-bind('token.colorBgContainer'); box-shadow: v-bind('token.boxShadowSecondary'); }
.region-map-selection__header { display: flex; align-items: center; gap: 8px; }
.region-map-selection__header strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.region-map-object { display: flex; flex: 1; min-width: 0; flex-direction: column; }
.region-map-object span { overflow-wrap: anywhere; }
.region-map-object small { color: v-bind('token.colorTextSecondary'); font-variant-numeric: tabular-nums; }
:global(.region-map-point) { display: block; width: 12px; height: 12px; border-radius: 50%; background: v-bind('token.colorPrimary'); border: 2px solid v-bind('token.colorBgContainer'); }
</style>
