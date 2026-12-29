<template>
  <div ref="container" class="region-map-canvas" @pointerdown.capture="camera.pointerDown">
    <AMapComponent v-if="view.hasMapKey" @init="onMapInit">
      <el-amap-polygon v-for="(polygon, index) in polygons" :key="`${polygon.id}:${index}`" :path="polygon.path"
        :stroke-color="token.colorTextTertiary" :stroke-weight="polygon.current ? 2 : 1"
        :fill-color="token.colorBgLayout"
        :fill-opacity="polygon.current || polygon.context ? 0 : 0.65" @click="selectRegion(polygon.id)" />
      <el-amap-marker-cluster v-if="view.points.length" :points="markers" :extra-options="markerOptions" @click="onMarkerClick" />
    </AMapComponent>
    <Echarts v-else renderer="svg" :option="option" :data-option="dataOption" :events="events" :library="library" @ready="onChartReady" />
    <div class="region-map-zoom">
      <a-tooltip :title="t('Region.map.zoomIn')"><a-button :aria-label="t('Region.map.zoomIn')" @click="camera.zoomBy(2)"><PlusOutlined /></a-button></a-tooltip>
      <a-tooltip :title="t('Region.map.zoomOut')"><a-button :aria-label="t('Region.map.zoomOut')" @click="camera.zoomBy(.5)"><MinusOutlined /></a-button></a-tooltip>
    </div>
    <div v-if="view.points.length" class="region-map-legend">
      <span><span class="region-map-legend__cluster" />{{ t('Region.map.clusterLegend') }}</span>
      <span><EnvironmentFilled />{{ t('Region.map.pointLegend') }}</span>
    </div>
    <aside v-if="selected.length" class="region-map-selection" :aria-labelledby="mapName + '-selection'" @pointerdown.stop @click.stop @wheel.stop @keydown.esc.stop="closeSelection">
      <div class="region-map-selection__header">
        <DeploymentUnitOutlined />
        <strong :id="mapName + '-selection'">{{ t('Region.map.objectsAtPoint', { count: selected.length }) }}</strong>
        <a-button type="text" size="small" :aria-label="t('Region.map.closeSelection')" @click="closeSelection"><CloseOutlined /></a-button>
      </div>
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
    </aside>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, ref, useId, watch } from 'vue'
import { refDebounced, useEventListener, useResizeObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { AimOutlined, ArrowRightOutlined, CloseOutlined, DeploymentUnitOutlined, EnvironmentFilled, PlusOutlined, MinusOutlined, SearchOutlined } from '@ant-design/icons-vue'
import AMapComponent from '@jetlinks-web-core/components/AMapComponent'
import Echarts from '@jetlinks-web-core/components/Echarts'
import { i18nText } from '@jetlinks-web-core/components'
import { registerMap, use } from 'echarts/core'
import { ScatterChart } from 'echarts/charts'
import { AriaComponent, GeoComponent, TooltipComponent } from 'echarts/components'
import type { EChartsOption } from 'echarts'
import type { GeoMapPoint } from '@device-manager-ui/api/geo/map'
import type { RegionMapScene } from './useRegionMapView'
import { clusterMapPoints, filterMapPoints, mapClusterSize, pointBounds, regionBounds, type MapPointCluster } from './mapPoints'
import { useRegionMapCamera, type NativeMap } from './useRegionMapCamera'
import type { MapViewport } from './mapViewport'

interface MapView { scene: RegionMapScene; points: GeoMapPoint[]; childrenVisible: boolean; hasMapKey: boolean; canOpenDetails: boolean }
const props = defineProps<{ view: MapView }>()
const emit = defineEmits<{ viewport: [view: MapViewport]; open: [point: GeoMapPoint] }>()
const { t, locale } = useI18n(), { token } = theme.useToken()
const container = ref<HTMLElement>(), selected = shallowRef<GeoMapPoint[]>([])
const keyword = ref(''), page = ref(1), locatedId = ref<string>()
const camera = useRegionMapCamera(view => emit('viewport', view))
const clusterScale = refDebounced(camera.scale, 180)
const { chart, onChartReady } = camera
useEventListener(['pointerup', 'pointercancel'], camera.pointerUp, { capture: true })
useResizeObserver(container, () => camera.publish())
const mapName = `region-scene-${useId()}`
const library = [GeoComponent, TooltipComponent, AriaComponent, ScatterChart]
use(library)
const scene = computed(() => props.view.scene), childrenVisible = computed(() => props.view.childrenVisible)
const features = computed(() => [...scene.value.boundary.features, ...(childrenVisible.value ? scene.value.children.features : [])])
const names = computed(() => new Map(features.value.map(feature => [String(feature.properties.areaId), i18nText(String(feature.properties.name || ''),
  (feature.properties.i18nMessages as Record<string, Record<string, string>> | undefined)?.name, locale.value)])))
const selectedIds = computed(() => new Set(selected.value.map(point => point.objectId)))
const filtered = computed(() => filterMapPoints(selected.value, keyword.value))
const paged = computed(() => filtered.value.slice((page.value - 1) * 6, page.value * 6))
watch(keyword, () => { page.value = 1 })
watch(() => props.view.points, points => { selected.value = selected.value.filter(point => points.some(value => value.objectId === point.objectId && value.objectType === point.objectType)) })
watch(features, values => {
  if (props.view.hasMapKey) return
  camera.remember()
  registerMap(mapName, { type: 'FeatureCollection', features: values.map(feature => ({ ...feature,
    properties: { ...feature.properties, name: String(feature.properties.areaId) } })) })
}, { immediate: true })
const clusters = computed(() => {
  void clusterScale.value
  if (!chart.value) return []
  return clusterMapPoints(props.view.points, point => chart.value!.convertToPixel({ geoIndex: 0 }, point))
})
const option = computed<EChartsOption>(() => ({
  animation: false, aria: { enabled: true, label: { description: t('Region.map.boundary', { name: names.value.get(scene.value.area.id) || scene.value.area.name }) } },
  tooltip: { trigger: 'item', renderMode: 'richText', confine: true,
    formatter: (value: unknown) => {
      const item = value as { name?: string; data?: MapPointCluster }
      return item.data?.points ? item.data.points.length === 1 ? item.data.points[0].name : t('Region.map.objectsAtPoint', { count: item.data.points.length })
        : names.value.get(item.name || '') || ''
    } },
  geo: { id: 'region', map: mapName, roam: true, selectedMode: false,
    ...camera.snapshot(), scaleLimit: { min: 1, max: 4096 },
    boundingCoords: rootBounds.value ? [[rootBounds.value[0], rootBounds.value[3]], [rootBounds.value[2], rootBounds.value[1]]] : undefined,
    label: { show: false }, itemStyle: { areaColor: token.value.colorFillQuaternary, borderColor: token.value.colorTextTertiary, borderWidth: 1 },
    tooltip: { show: true, formatter: (value: unknown) => names.value.get((value as { name?: string }).name || '') || '' },
    emphasis: { label: { show: true, formatter: value => names.value.get(value.name) || '', color: token.value.colorText },
      itemStyle: { areaColor: token.value.colorPrimaryBg } },
    regions: [{ name: scene.value.area.id, itemStyle: { areaColor: 'transparent', borderWidth: 2 } },
      ...features.value.filter(feature => feature.properties.context).map(feature => ({ name: String(feature.properties.areaId),
        itemStyle: { areaColor: 'transparent', borderWidth: 1.5 } }))],
  },
  series: [{ id: 'objects', type: 'scatter', coordinateSystem: 'geo', data: [],
    symbol: (_value: unknown, params: unknown) => (params as { data: MapPointCluster }).data.points.length > 1 ? 'circle' : 'pin',
    symbolSize: (_value: unknown, params: unknown) => mapClusterSize((params as { data: MapPointCluster }).data.points.length),
    label: { show: true, formatter: params => (params.data as unknown as MapPointCluster).points.length > 1
      ? String((params.data as unknown as MapPointCluster).points.length) : '', color: token.value.colorTextLightSolid, fontSize: 12 },
    itemStyle: { color: token.value.colorPrimary, borderColor: token.value.colorBgContainer, borderWidth: 1.5 },
    emphasis: { scale: 1.25 }, z: 10,
  }],
}))
const rootBounds = computed(() => regionBounds(scene.value.boundary.features.length ? scene.value.boundary.features : scene.value.children.features))
const dataOption = computed<EChartsOption>(() => ({ series: [{ id: 'objects', data: clusters.value.map(cluster => ({ ...cluster,
  itemStyle: { opacity: !selected.value.length || cluster.points.some(point => selectedIds.value.has(point.objectId)) ? 1 : .35 } })) }] }))
function closeSelection() { if (selected.value.length) selected.value = []; locatedId.value = undefined }
function selectPoints(points: GeoMapPoint[]) {
  if (camera.wasDragged()) return
  const bounds = pointBounds(points)
  if (points.length > 1 && bounds && camera.fitBounds(bounds)) { closeSelection(); return }
  selected.value = points; keyword.value = ''; page.value = 1; locatedId.value = undefined
}
function selectRegion(id: string) {
  if (camera.wasDragged() || id === props.view.scene.area.id) return
  const feature = features.value.find(value => value.properties.areaId === id), bounds = feature && regionBounds([feature])
  if (bounds) { closeSelection(); camera.fitBounds(bounds) }
}
function locate(point: GeoMapPoint) {
  locatedId.value = point.objectId
  camera.locate(point.coordinates)
  const instance = chart.value
  if (!instance) return
  instance.dispatchAction({ type: 'downplay', seriesId: 'objects' })
  const index = clusters.value.findIndex(cluster => cluster.points.some(value => value.objectId === point.objectId))
  if (index >= 0) instance.dispatchAction({ type: 'highlight', seriesId: 'objects', dataIndex: index })
}
const events = {
  georoam: () => { closeSelection(); chart.value?.dispatchAction({ type: 'hideTip' }); camera.roam() },
  click: (value: unknown) => {
    const event = value as { name?: string; data?: MapPointCluster; componentType?: string }
    if (event.data?.points) selectPoints(event.data.points)
    else if (event.componentType === 'geo' && event.name) selectRegion(event.name)
  },
}
const polygons = computed(() => features.value.flatMap(feature => (feature.geometry.type === 'Polygon'
  ? [feature.geometry.coordinates] : feature.geometry.coordinates).map(path => ({ path, id: String(feature.properties.areaId),
    current: feature.properties.areaId === props.view.scene.area.id, context: feature.properties.context === true }))))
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
function onMapInit(instance: NativeMap) {
  camera.onMapInit(instance, rootBounds.value)
}
function onMarkerClick(event: { clusterData: GeoMapPoint[]; marker: { getExtData(): GeoMapPoint } }) {
  const values = event.clusterData.length ? event.clusterData : [event.marker.getExtData()]
  if (!values[0]?.objectId) return
  selectPoints(values)
}
onBeforeUnmount(() => {
  if (!props.view.hasMapKey) registerMap(mapName, { type: 'FeatureCollection', features: [] })
})
</script>
<style scoped lang="less">
.region-map-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.region-map-selection {
  position: absolute;
  right: 12px;
  top: 12px;
  width: min(300px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  display: flex;
  flex-direction: column;
  z-index: 20;
  padding: 10px 12px;
  border: 1px solid v-bind('token.colorBorderSecondary');
  border-radius: 8px;
  background: v-bind('token.colorBgContainer');
  box-shadow: v-bind('token.boxShadowSecondary');
}

.region-map-selection__header {
  display: flex;
  align-items: center;
  gap: 8px;
}

.region-map-selection__header strong {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.region-map-results {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
}

.region-map-selection__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  color: v-bind('token.colorTextSecondary');
}

.region-map-selection > :not(.region-map-results) {
  flex-shrink: 0;
}

.region-map-zoom {
  position: absolute;
  left: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  z-index: 10;
}

.region-map-object {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}

.region-map-object__name {
  overflow-wrap: anywhere;
  font-weight: 500;
}

.region-map-object__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.region-map-object small {
  color: v-bind('token.colorTextSecondary');
  font-variant-numeric: tabular-nums;
}

.region-map-object-row.is-located {
  background: v-bind('token.colorPrimaryBg');
}

.region-map-legend {
  position: absolute;
  top: 12px;
  left: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 4px 8px;
  border-radius: 4px;
  background: v-bind('token.colorBgContainer');
  color: v-bind('token.colorTextSecondary');
  font-size: var(--fs-12);
  pointer-events: none;
}

.region-map-legend > span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.region-map-legend__cluster {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: v-bind('token.colorPrimary');
}

.region-map-legend .anticon {
  color: v-bind('token.colorPrimary');
}

:global(.region-map-point) {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  background: v-bind('token.colorPrimary');
  border: 2px solid v-bind('token.colorBgContainer');
}

:global(.region-map-cluster) {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: v-bind('token.colorPrimary');
  color: v-bind('token.colorTextLightSolid');
  border: 2px solid v-bind('token.colorBgContainer');
  font-size: var(--fs-12);
}
</style>
