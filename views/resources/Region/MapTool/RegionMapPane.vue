<template>
  <div ref="container" class="region-map-pane">
    <div class="region-map-toolbar">
      <a-tooltip :title="t('Region.map.parent')"><a-button type="text" :disabled="!area.parentId" :aria-label="t('Region.map.parent')" @click="emit('navigate', area.parentId!)"><ArrowUpOutlined /></a-button></a-tooltip>
      <a-button type="text" class="region-map-layer" :class="{ 'is-active': childrenVisible }" :aria-pressed="childrenVisible" @click="childrenVisible = !childrenVisible"><BorderOutlined /> {{ t('Region.map.children') }}</a-button>
      <a-button type="text" class="region-map-layer" :class="{ 'is-active': objectsVisible }" :aria-pressed="objectsVisible" @click="objectsVisible = !objectsVisible"><DeploymentUnitOutlined /> {{ t('Region.map.devices') }}</a-button>
      <span class="region-map-toolbar__space" />
      <a-tooltip :title="t('Region.map.fit')"><a-button type="text" :aria-label="t('Region.map.fit')" @click="revision++"><AimOutlined /></a-button></a-tooltip>
      <a-tooltip :title="t('Region.map.refresh')"><a-button type="text" :loading="loading" :aria-label="t('Region.map.refresh')" @click="load"><ReloadOutlined /></a-button></a-tooltip>
    </div>
    <a-skeleton v-if="loading && !scene" class="region-map-placeholder" active />
    <a-result v-else-if="failed && !canRenderMap" class="region-map-placeholder" status="warning" :title="t('Region.map.loadFailed')">
      <template #extra>
        <a-button @click="load">{{ t('Region.weather.retry') }}</a-button>
      </template>
    </a-result>
    <a-empty v-else-if="!canRenderMap" class="region-map-placeholder" :description="t('Region.map.noGeometry')" />
    <template v-else>
      <div class="region-map-body" role="region" :aria-label="t('Region.map.boundary', { name: area.name })">
        <RegionMapCanvas :key="area.id + ':' + revision + ':' + hasMapKey" :view="view!" @viewport="updateViewport" @open="openDetail" />
        <div v-if="pointsLoading || layersLoading || loading" class="region-map-progress" role="status"><a-spin size="small" />
          <span v-if="layersLoading || loading">{{ t('Region.map.loadingBoundaries') }}</span>
          <span v-if="pointsLoading">{{ t('Region.map.loadingObjects', { count: points.length }) }}</span>
        </div>
      </div>
      <div class="region-map-caption" role="status">
        <span>{{ coordinateSystem }}</span>
        <span v-if="objectsVisible && shape && !requiresUpdate && (!pointsFailed || points.length)">{{ t('Region.map.objectCount', { count: points.length }) }}</span>
        <span v-if="truncated" class="region-map-warning">{{ t('Region.map.limited', { count: MAP_OBJECT_LIMIT }) }}</span>
        <span v-if="requiresUpdate">{{ t('Region.map.requiresUpdate') }}</span>
        <span v-if="scene?.unavailable">{{ t('Region.map.missingBoundaries', { count: scene.unavailable }) }}</span>
        <span v-if="mismatched">{{ t('Region.map.coordinateMismatch', { count: mismatched }) }}</span>
        <span v-if="layersLimited">{{ t('Region.map.boundariesLimited') }}</span>
        <a-button v-if="layersFailed || failed" type="link" size="small" @click="load">{{ t('Region.map.boundariesFailed') }}</a-button>
        <span v-if="!hasGeometry">{{ t('Region.map.noBoundary') }}</span>
        <span v-else-if="objectsVisible && !shape">{{ t('Region.map.noObjectScope') }}</span>
        <a-button v-if="pointsFailed" type="link" size="small" @click="loadObjects">{{ t('Region.map.objectsFailed') }}</a-button>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { theme } from 'ant-design-vue'
import { AimOutlined, ArrowUpOutlined, BorderOutlined, DeploymentUnitOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useMenuStore } from '@jetlinks-web-core/store/menu'
import { useSystemStore } from '@jetlinks-web-core/store/system'
import { MAP_OBJECT_LIMIT, type MapArea, type GeoMapPoint } from '@device-manager-ui/api/geo/map'
import RegionMapCanvas from './RegionMapCanvas.vue'
import { useRegionMapView } from './useRegionMapView'
const props = defineProps<{ area: MapArea }>()
const emit = defineEmits<{ navigate: [id: string] }>()
const { t } = useI18n(), menu = useMenuStore(), system = useSystemStore()
const { token } = theme.useToken()
const container = ref<HTMLElement>(), { width } = useElementSize(container)
const { scene, points, loading, failed, load, childrenVisible, objectsVisible, pointsLoading, pointsFailed, truncated, requiresUpdate,
  mismatched, coordinateSystem, shape, revision, loadObjects, updateViewport, layersLoading, layersFailed, layersLimited } = useRegionMapView(toRef(props, 'area'), width)
const detailRoute = computed(() => ['iot-user-device-list/Detail', 'iot-user/device/list/Detail', 'device/Instance/Detail'].find(code => menu.hasMenu(code)))
const hasGeometry = computed(() => !!scene.value && !!(scene.value.boundary.features.length || scene.value.children.features.length))
const hasMapKey = computed(() => !!system.systemInfo.amap?.apiKey)
const canRenderMap = computed(() => !!scene.value && (hasGeometry.value || hasMapKey.value))
const view = computed(() => scene.value ? { scene: scene.value, points: objectsVisible.value ? points.value : [], childrenVisible: childrenVisible.value,
  hasMapKey: hasMapKey.value, canOpenDetails: !!detailRoute.value } : undefined)
const openDetail = (point: GeoMapPoint) => { if (detailRoute.value && point.objectType === 'device') void menu.jumpPage(detailRoute.value, { params: { id: point.objectId } }) }
</script>
<style scoped lang="less">
.region-map-pane {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  min-height: 0;
}

.region-map-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 8px 12px;
}

.region-map-layer.is-active {
  color: v-bind('token.colorPrimary');
  background: v-bind('token.colorPrimaryBg');
}

.region-map-toolbar__space {
  flex: 1;
}

.region-map-placeholder {
  padding: 24px;
  margin: auto;
}

.region-map-body {
  position: relative;
  flex: 1;
  min-height: 180px;
}

.region-map-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  position: absolute;
  top: 12px;
  left: 12px;
  border-radius: 6px;
  background: v-bind('token.colorBgContainer');
  padding: 6px 10px;
  color: v-bind('token.colorTextSecondary');
  font-size: var(--fs-12);
  pointer-events: none;
}

.region-map-caption {
  display: flex;
  align-items: center;
  align-content: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  box-sizing: border-box;
  height: 56px;
  flex-shrink: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 12px;
  color: v-bind('token.colorTextSecondary');
  font-size: var(--fs-12);
  line-height: 18px;
}

.region-map-warning {
  color: v-bind('token.colorWarningText');
}
</style>
