<template>
  <div class="region-map">
    <RegionMapPane v-if="area && !regionState.treeMask" :area="area" @navigate="emit('navigate', $event)" />
    <AMapComponent
      v-else-if="hasMapKey"
      ref="mapRef"
    >
      <el-amap-polygon
        v-if="showPolygon && pathData?.length"
        :path="pathData"
        :editable="isEdit"
        :key="layerId"
        @dragend="dragend"
        @adjust="dragend"
        @removenode="dragend"
        @addnode="dragend"
        @init="polygonInit"
      />
      <el-amap-circle
        v-if="showCircle"
        :radius="pathData.radius"
        :center="pathData.center"
        :editable="isEdit"
        @dragend="dragend"
      />
      <el-amap-rectangle
        v-if="showRectangle && pathData?.length"
        :bounds="pathData"
        :editable="isEdit"
        :key="layerId"
        @update:bounds="updateRectangle"
        @init="polygonInit"
      />
      <DistrictSearch
        v-if="showDistrict"
        :adcode="adbode"
        :styles="{
          strokeWeight: 2,
          strokeColor: token.colorPrimary,
          fillColor: token.colorPrimary,
          fillOpacity: 0.2,
        }"
      />
      <GeoJson
        v-if="showGeoJson"
        :geo="pathData"
      />
      <el-amap-mouse-tool
        v-if="showTool"
        :type="toolType"
        @draw="toolDraw"
      />
    </AMapComponent>
    <RegionGeoJsonView v-else :code="selectCode" :geometry="showGeoJson && pathData ? pathData : geoJson" :name="areaName" :builtin="builtin" />
    <div class="map-tool" v-if="hasMapKey && regionState.treeMask && showToolDom">
      <div class="map-tool-content">
        <div class="tool-item-group">
          <div class="tool-item" @click="toolSave">
            <a-tooltip :title="$t('MapTool.map.633284-0')" >
              <AIcon type="SaveOutlined" />
            </a-tooltip>
          </div>
          <div class="tool-item" @click="toolClose">
            <a-tooltip :title="$t('MapTool.map.633284-1')" >
              <AIcon type="CloseOutlined" />
            </a-tooltip>
          </div>
        </div>
        <div class="tool-item-group">
          <div :class="{'tool-item': true, 'active': toolType === 'rectangle'}" @click="changeToolType(MAP_TOOL.rectangle)">
            <a-tooltip :title="$t('MapTool.map.633284-2')" >
              <AIcon type="icon-huajuxing" />
            </a-tooltip>
          </div>
          <div :class="{'tool-item': true, 'active': toolType === 'polygon'}" @click="changeToolType(MAP_TOOL.polygon)">
            <a-tooltip :title="$t('MapTool.map.633284-3')" >
              <AIcon type="icon-huaduobianxing" />
            </a-tooltip>
          </div>
        </div>
        <div class="tool-item-group">
          <div :class="{'tool-item': true, 'disabled': !hasHistory }" @click="hasHistory && onRevoke()">
            <a-tooltip :title="$t('MapTool.map.633284-4')" >
              <AIcon type="RollbackOutlined" />
            </a-tooltip>
          </div>
          <div class="tool-item" @click="onDelete">
            <a-tooltip :title="$t('MapTool.map.633284-5')">
              <AIcon type="DeleteOutlined" />
            </a-tooltip>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { DistrictSearch, GeoJson } from '@jetlinks-web-core/components/AMapComponent'
import { MAP_TOOL } from '../util'
import { useRegionMap } from './useRegionMap'
import RegionMapPane from './RegionMapPane.vue'
import { useRegion } from '../hooks'
import type { MapArea } from '@device-manager-ui/api/geo/map'
import { computed } from 'vue'
import { theme } from 'ant-design-vue'
import { useSystemStore } from '@jetlinks-web-core/store/system'
import RegionGeoJsonView from './RegionGeoJsonView.vue'
defineProps<{ selectCode?: string; geoJson?: unknown; areaName?: string; builtin: boolean; area?: MapArea }>()
const emit = defineEmits<{ navigate: [id: string] }>()
const regionState = useRegion()
const system = useSystemStore()
const { token } = theme.useToken()
const hasMapKey = computed(() => !!system.systemInfo.amap?.apiKey)
defineOptions({ name: 'RegionMap' })
const { mapRef, showPolygon, pathData, isEdit, layerId, dragend, updateRectangle, polygonInit, showCircle, showRectangle, showDistrict, adbode, showGeoJson, showTool, toolType, toolDraw, showToolDom, toolSave, toolClose, changeToolType, hasHistory, onRevoke, onDelete, mapActions } = useRegionMap()
defineExpose(mapActions)
</script>

<style scoped lang="less">
.region-map {
  position: relative;
  height: 100%;

  .map-tool {
    position: absolute;
    top: 20%;
    right: 1.25rem;
    z-index: 3;

    .map-tool-content {
      display: flex;
      gap: 1.5rem;
      flex-direction: column;

      .tool-item-group {
        display: flex;
        flex-direction: column;
        border: 1px solid var(--line);
        background-color: var(--bg);
        border-radius: 0.25rem;
        box-shadow: var(--shadow-2);

        .tool-item {
          padding: 0.25rem 0.375rem;
          cursor: pointer;
          color: var(--text-color);
          font-size: var(--fs-16);

          &:first-child {
            border-top-left-radius: 0.25rem;
            border-top-right-radius: 0.25rem;
          }

          &:last-child {
            border-bottom-left-radius: 0.25rem;
            border-bottom-right-radius: 0.25rem;
          }

          &:not(:first-child) {
            border-top: 1px solid var(--line);
          }

          &.active {
            background-color: var(--primary-color);
            color: var(--bg);
          }

          &.disabled {
            cursor: not-allowed;
            background-color: var(--shell-btn-disabled-bg);
            color: var(--text-color-disabled);

            > span {
              pointer-events: none;
            }
          }
        }
      }
    }

  }
}
</style>
