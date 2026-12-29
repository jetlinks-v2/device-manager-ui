<template>
  <j-page-container>
    <FullPage fixed>
      <ResponsiveSplitter :default-size="280" :min="220" :end-min="480" :max="480" :panel-title="$t('Region.layout.directory')" collapse-on-drag>
        <template #start="{ close: closeDirectory, compact }">
          <div class="region-directory">
            <LeftTree
              ref="treeRef"
              :compact="compact"
              @directory-state="directoryState = $event"
              @loading="detailLoading = $event"
              @select="(code, node) => { onSelect(code, node); if (compact) closeDirectory() }"
              @close="close"
            />
            <div v-if="regionState.treeMask" class="region-directory__mask" />
          </div>
        </template>
        <template #end="{ collapsed, toggle, startId }">
          <SplitterPane :padding="0" :scroll="false">
            <template #header>
              <PanelCollapseButton :collapsed="collapsed" :aria-controls="startId" :label="$t(collapsed ? 'Region.layout.expand' : 'Region.layout.collapse')" @toggle="toggle" />
              <strong class="region-title">{{ selectedAreaName || $t('Region.weather.selectArea') }}</strong>
              <StatusTag v-if="selectedArea?.state" :status="selectedArea.state.value === 'disabled' ? 'disabled' : 'success'" :text="selectedArea.state.text" :bordered="false" />
              <j-permission-button v-if="selectedArea" :disabled="detailLoading || regionState.treeMask" hasPermission="system/Region:update" @click="treeRef?.editSelected()">
                {{ $t('Region.weather.configure') }}
              </j-permission-button>
            </template>
            <template #toolbar>
              <SlantedTabs v-model:activeKey="activeTab" class="region-tabs" :options="tabs" size="auto" />
            </template>
            <a-skeleton v-if="detailLoading || directoryState === 'loading'" class="region-detail-loading" active />
            <div v-else-if="!selectedArea && !regionState.treeMask" class="region-empty">
              <a-result v-if="directoryState !== 'ready'" status="warning"
                :title="$t(directoryState === 'failed' ? 'Region.weather.regionsUnavailable' : 'Region.layout.detailUnavailable')">
                <template #extra>
                  <a-button @click="directoryState === 'failed' ? treeRef?.handleSearch() : treeRef?.retrySelection()">
                    {{ $t('Region.weather.retry') }}
                  </a-button>
                </template>
              </a-result>
              <CloudEmpty v-else :description="$t('Region.weather.selectArea')" />
            </div>
            <div v-show="!detailLoading && activeTab === 'map' && (selectedArea || regionState.treeMask)" class="region-map-content">
              <Map ref="mapRef" :area="selectedArea" :select-code="selectCode" :geo-json="selectedArea?.geoJson" :area-name="selectedAreaName" :builtin="selectedArea?.builtin === true" @navigate="treeRef?.selectById($event)" />
            </div>
            <AreaWeatherPane v-if="weatherVisited && selectedArea" v-show="!detailLoading && activeTab === 'weather'" :key="selectedArea.id + ':' + selectedArea.weatherConfigKey" :area-id="selectedArea.id" :active="!detailLoading && activeTab === 'weather'" :products="environmentProducts" :weather-products="weatherProducts"
              :area-name="selectedAreaName" :locations="weatherLocationOptions" :coordinate-enabled="coordinateQueryEnabled" :name-enabled="nameQueryEnabled" />
          </SplitterPane>
        </template>
      </ResponsiveSplitter>
    </FullPage>
  </j-page-container>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { PanelCollapseButton, ResponsiveSplitter, SlantedTabs, SplitterPane } from '@jetlinks-web-core/components'
import LeftTree from './LeftTree/index.vue'
import Map from './MapTool/map.vue'
import AreaWeatherPane from './weather/AreaWeatherPane.vue'
import { useRegionWorkspace } from './useRegionWorkspace'
defineOptions({ name: 'RegionMange' })
const directoryState = ref<'loading' | 'failed' | 'detailFailed' | 'ready'>('loading')
const { selectCode, selectedArea, selectedAreaName, detailLoading, activeTab, weatherVisited, tabs, mapRef, treeRef, regionState, onSelect, close, environmentProducts, weatherProducts, weatherLocationOptions, coordinateQueryEnabled, nameQueryEnabled } = useRegionWorkspace()
</script>
<style scoped lang="less">
.region-directory {
  position: relative;
  height: 100%;
  min-height: 0;
}

.region-directory__mask {
  position: absolute;
  inset: 0;
  z-index: 2;
  background: color-mix(in srgb, var(--text-color) 32%, transparent);
}

.region-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.region-tabs {
  width: 100%;
}

.region-map-content {
  flex: 1;
  min-height: 0;
}

.region-empty {
  display: grid;
  flex: 1;
  place-items: center;
}

.region-detail-loading {
  padding: var(--space-4);
}
</style>
