<template>
  <div class="region-map-canvas">
    <AMapComponent v-if="view.hasMapKey" @init="onMapInit">
      <el-amap-polygon v-for="(polygon, index) in polygons" :key="`${polygon.id}:${index}`" :path="polygon.path"
        :stroke-color="polygon.id === selectedRegion ? token.colorPrimary : token.colorTextTertiary" :stroke-weight="polygon.current || polygon.id === selectedRegion ? 2 : 1"
        :fill-color="polygon.id === selectedRegion ? token.colorPrimaryBg : token.colorBgLayout"
        :fill-opacity="polygon.current ? 0 : 0.65" @click="selectRegion(polygon.id)" />
      <el-amap-marker-cluster v-if="view.points.length" :points="markers" :extra-options="markerOptions" @click="onMarkerClick" />
    </AMapComponent>
    <Echarts v-else :option="option" :events="events" :library="library" @ready="onChartReady" />
    <div v-if="view.points.length" class="region-map-legend">
      <span><span class="region-map-legend__cluster" />{{ t('Region.map.clusterLegend') }}</span>
      <span><EnvironmentFilled />{{ t('Region.map.pointLegend') }}</span>
    </div>
    <aside v-if="selected.length || selectedRegionInfo" class="region-map-selection" :aria-labelledby="mapName + '-selection'" @pointerdown.stop @click.stop @wheel.stop @keydown.esc.stop="closeSelection">
      <div class="region-map-selection__header">
        <EnvironmentOutlined v-if="selectedRegionInfo" /><DeploymentUnitOutlined v-else />
        <strong :id="mapName + '-selection'">{{ selectedRegionInfo ? names.get(selectedRegion!) : t('Region.map.objectsAtPoint', { count: selected.length }) }}</strong>
        <a-button type="text" size="small" :aria-label="t('Region.map.closeSelection')" @click="closeSelection"><CloseOutlined /></a-button>
      </div>
      <template v-if="selectedRegionInfo">
        <span class="region-map-selection__meta">{{ selectedRegionInfo.properties.code }}</span>
        <a-button type="primary" block @click="emit('navigate', selectedRegion!)">{{ t('Region.map.enterRegion') }}<ArrowRightOutlined /></a-button>
      </template>
      <template v-else>
      <a-button v-if="canExpand" class="region-map-expand" block @click="expandSelection"><ExpandOutlined />{{ t('Region.map.expandLocations') }}</a-button>
      <a-input v-if="selected.length > 1" v-model:value="keyword" allow-clear :placeholder="t('Region.map.searchDevices')" :aria-label="t('Region.map.searchDevices')">
        <template #prefix><SearchOutlined /></template>
      </a-input>
      <div class="region-map-results">
      <a-list size="small" :data-source="paged" :locale="{ emptyText: t('Region.map.noMatchingDevices') }">
        <template #renderItem="{ item }">
          <a-list-item class="region-map-object-row" :class="{ 'is-located': locatedId === item.objectId }">
            <div class="region-map-object">
              <span class="region-map-object__name">{{ item.name }}</span>
              <small>ID {{ item.objectId }} <a-tag v-if="item.demo">{{ t('Region.map.demo') }}</a-tag></small>
              <div class="region-map-object__actions">
                <a-tooltip :title="item.coordinates.map((value: number) => value.toFixed(4)).join(', ')"><a-button type="text" size="small" :aria-label="t('Region.map.locateDevice', { name: item.name })" @click="locate(item)"><AimOutlined />{{ t('Region.map.locate') }}</a-button></a-tooltip>
                <a-button v-if="view.canOpenDetails" type="link" size="small" @click="emit('open', item)">{{ t('Region.map.details') }}<ArrowRightOutlined /></a-button>
              </div>
            </div>
          </a-list-item>
        </template>
      </a-list>
      </div>
      <div v-if="selected.length > 1" class="region-map-selection__footer">
        <small>{{ t('Region.map.filteredCount', { count: filtered.length }) }}</small>
        <a-pagination v-if="filtered.length > 6" :current="page" :page-size="6" :total="filtered.length" simple size="small" :show-size-changer="false" @change="page = $event" />
      </div>
      </template>
    </aside>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { AimOutlined, ArrowRightOutlined, CloseOutlined, DeploymentUnitOutlined, EnvironmentFilled, EnvironmentOutlined, ExpandOutlined, SearchOutlined } from '@ant-design/icons-vue'
import AMapComponent from '@jetlinks-web-core/components/AMapComponent'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { i18nText } from '@jetlinks-web-core/components'
import { registerMap, use, type ECharts } from 'echarts/core'
import { ScatterChart } from 'echarts/charts'
import { AriaComponent, GeoComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import type { GeoMapPoint } from '@device-manager-ui/api/geo/map'
import type { RegionMapScene } from './useRegionMapView'
import { clusterMapPoints, filterMapPoints, mapClusterSize, pointBounds, regionBounds, type MapPointCluster } from './mapPoints'

interface MapView { scene: RegionMapScene; points: GeoMapPoint[]; childrenVisible: boolean; hasMapKey: boolean; canOpenDetails: boolean }
interface NativeMap { setBounds(bounds: unknown): void; getZoom(): number; setZoomAndCenter(zoom: number, center: number[]): void }
const props = defineProps<{ view: MapView }>()
const emit = defineEmits<{ navigate: [id: string]; open: [point: GeoMapPoint] }>()
const { t, locale } = useI18n(), { token } = theme.useToken()
const chart = shallowRef<ECharts>(), native = shallowRef<NativeMap>(), selected = shallowRef<GeoMapPoint[]>([]), roam = ref(0)
const selectedRegion = ref<string>(), keyword = ref(''), page = ref(1), locatedId = ref<string>()
const mapName = `region-scene-${useId()}`
const library = [GeoComponent, TooltipComponent, AriaComponent, ScatterChart]
use(library)
const features = computed(() => [...props.view.scene.boundary.features, ...(props.view.childrenVisible ? props.view.scene.children.features : [])])
const names = computed(() => new Map(features.value.map(feature => [String(feature.properties.areaId), i18nText(String(feature.properties.name || ''),
  (feature.properties.i18nMessages as Record<string, Record<string, string>> | undefined)?.name, locale.value)])))
const selectedRegionInfo = computed(() => features.value.find(feature => feature.properties.areaId === selectedRegion.value))
const selectedIds = computed(() => new Set(selected.value.map(point => point.objectId)))
const filtered = computed(() => filterMapPoints(selected.value, keyword.value))
const paged = computed(() => filtered.value.slice((page.value - 1) * 6, page.value * 6))
const selectionBounds = computed(() => pointBounds(selected.value))
const canExpand = computed(() => { const bounds = selectionBounds.value; return bounds && (bounds[0] !== bounds[2] || bounds[1] !== bounds[3]) })
watch(keyword, () => { page.value = 1 })
watch(() => props.view.points, points => { if (!points.length) selected.value = [] })
watch(features, values => {
  if (!values.some(feature => feature.properties.areaId === selectedRegion.value)) selectedRegion.value = undefined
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
    label: { show: false }, itemStyle: { areaColor: token.value.colorFillQuaternary, borderColor: token.value.colorTextTertiary, borderWidth: 1 },
    emphasis: { label: { show: true, formatter: value => names.value.get(value.name) || value.name, color: token.value.colorText },
      itemStyle: { areaColor: token.value.colorPrimaryBg } },
    regions: [{ name: props.view.scene.area.id, itemStyle: { areaColor: 'transparent', borderWidth: 2 } },
      ...(selectedRegion.value ? [{ name: selectedRegion.value, itemStyle: { areaColor: token.value.colorPrimaryBg, borderColor: token.value.colorPrimary, borderWidth: 2 } }] : [])],
  },
  series: [{ id: 'objects', type: 'scatter', coordinateSystem: 'geo', data: clusters.value.map(cluster => ({ ...cluster,
      itemStyle: { opacity: !selected.value.length || cluster.points.some(point => selectedIds.value.has(point.objectId)) ? 1 : 0.35 } })),
    symbol: (_value: unknown, params: unknown) => (params as { data: MapPointCluster }).data.points.length > 1 ? 'circle' : 'pin',
    symbolSize: (_value: unknown, params: unknown) => mapClusterSize((params as { data: MapPointCluster }).data.points.length),
    label: { show: true, formatter: params => (params.data as unknown as MapPointCluster).points.length > 1
      ? String((params.data as unknown as MapPointCluster).points.length) : '', color: token.value.colorTextLightSolid, fontSize: 11 },
    itemStyle: { color: token.value.colorPrimary, borderColor: token.value.colorBgContainer, borderWidth: 1.5 },
    emphasis: { scale: 1.25 }, z: 10,
  }],
}))
function onChartReady(instance: ECharts) { chart.value = instance }
function closeSelection() { selected.value = []; selectedRegion.value = undefined; locatedId.value = undefined }
function selectPoints(points: GeoMapPoint[]) {
  selectedRegion.value = undefined; selected.value = points; keyword.value = ''; page.value = 1; locatedId.value = undefined
}
function selectRegion(id: string) {
  closeSelection()
  if (id !== props.view.scene.area.id) selectedRegion.value = id
}
function expandSelection() {
  const bounds = selectionBounds.value, instance = chart.value
  if (!bounds || !canExpand.value) return
  if (native.value) { fitNative(selected.value.map(point => point.coordinates)); return }
  if (!instance) return
  const from = instance.convertToPixel({ geoIndex: 0 }, [bounds[0], bounds[1]]), to = instance.convertToPixel({ geoIndex: 0 }, [bounds[2], bounds[3]])
  const scale = Math.min(instance.getWidth() * 0.75 / Math.max(1, Math.abs(to[0] - from[0])), instance.getHeight() * 0.75 / Math.max(1, Math.abs(to[1] - from[1])))
  const zoom = (instance.getOption().geo as { zoom?: number }[])[0]?.zoom || 1
  instance.setOption({ geo: { id: 'region', center: [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2], zoom: Math.min(64, zoom * scale) } }); roam.value++
}
function locate(point: GeoMapPoint) {
  locatedId.value = point.objectId
  native.value?.setZoomAndCenter(Math.max(native.value.getZoom(), 15), point.coordinates)
  const instance = chart.value
  if (!instance) return
  instance.setOption({ geo: { id: 'region', center: point.coordinates } }); roam.value++
  instance.dispatchAction({ type: 'downplay', seriesId: 'objects' })
  const index = clusters.value.findIndex(cluster => cluster.points.some(value => value.objectId === point.objectId))
  if (index >= 0) instance.dispatchAction({ type: 'highlight', seriesId: 'objects', dataIndex: index })
}
const events = {
  georoam: () => { roam.value++ },
  click: (value: unknown) => {
    const event = value as { name?: string; data?: MapPointCluster; componentType?: string }
    if (event.data?.points) selectPoints(event.data.points)
    else if (event.componentType === 'geo' && event.name) selectRegion(event.name)
  },
}
const polygons = computed(() => features.value.flatMap(feature => (feature.geometry.type === 'Polygon'
  ? [feature.geometry.coordinates] : feature.geometry.coordinates).map(path => ({ path, id: String(feature.properties.areaId),
    current: feature.properties.areaId === props.view.scene.area.id }))))
const markers = computed(() => props.view.points.map(point => ({ ...point, lnglat: [...point.coordinates] })))
const markerOptions = {
  gridSize: 44, zoomOnClick: false,
  renderClusterMarker(context: { count: number; marker: { setContent(value: HTMLElement): void; setOffset(value: unknown): void } }) {
    const element = document.createElement('span'), size = mapClusterSize(context.count)
    element.className = 'region-map-cluster'; element.textContent = String(context.count)
    element.style.width = element.style.height = size + 'px'
    context.marker.setOffset(new AMap.Pixel(-size / 2, -size / 2)); context.marker.setContent(element)
  },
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
  selectPoints(values)
}
onBeforeUnmount(() => { registerMap(mapName, { type: 'FeatureCollection', features: [] }) })
</script>
<style scoped>
.region-map-canvas { position: relative; width: 100%; height: 100%; min-height: 0; }
.region-map-selection { position: absolute; right: 12px; top: 12px; width: min(300px, calc(100% - 24px)); max-height: calc(100% - 24px); display: flex; flex-direction: column; z-index: 20; padding: 10px 12px; border: 1px solid v-bind('token.colorBorderSecondary'); border-radius: 8px; background: v-bind('token.colorBgContainer'); box-shadow: v-bind('token.boxShadowSecondary'); }
.region-map-selection__header { display: flex; align-items: center; gap: 8px; }
.region-map-selection__header strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.region-map-selection__meta { display: block; margin-bottom: 12px; color: v-bind('token.colorTextSecondary'); }
.region-map-results { min-height: 0; overflow: auto; }
.region-map-selection__footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; padding-top: 8px; color: v-bind('token.colorTextSecondary'); }
.region-map-selection > :not(.region-map-results) { flex-shrink: 0; }
.region-map-expand { margin: 8px 0; }
.region-map-object { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 4px; }
.region-map-object__name { overflow-wrap: anywhere; font-weight: 500; }
.region-map-object__actions { display: flex; align-items: center; justify-content: space-between; }
.region-map-object small { color: v-bind('token.colorTextSecondary'); font-variant-numeric: tabular-nums; }
.region-map-object-row.is-located { background: v-bind('token.colorPrimaryBg'); }
.region-map-legend { position: absolute; top: 12px; left: 12px; display: flex; flex-wrap: wrap; gap: 12px; padding: 4px 8px; border-radius: 4px; background: v-bind('token.colorBgContainer'); color: v-bind('token.colorTextSecondary'); font-size: 12px; pointer-events: none; }
.region-map-legend > span { display: inline-flex; align-items: center; gap: 5px; }
.region-map-legend__cluster { width: 12px; height: 12px; border-radius: 50%; background: v-bind('token.colorPrimary'); }
.region-map-legend .anticon { color: v-bind('token.colorPrimary'); }
:global(.region-map-point) { display: block; width: 18px; height: 18px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: v-bind('token.colorPrimary'); border: 2px solid v-bind('token.colorBgContainer'); }
:global(.region-map-cluster) { display: flex; align-items: center; justify-content: center; border-radius: 50%; background: v-bind('token.colorPrimary'); color: v-bind('token.colorTextLightSolid'); border: 2px solid v-bind('token.colorBgContainer'); font-size: 11px; }
</style>
