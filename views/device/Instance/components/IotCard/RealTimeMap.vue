<template>
  <div style="width: 100%; height: 100%;position: relative">
    <a-map-component @init="onMapInit" :center="center">
      <template v-for="item in markerPoints" :key="item.id">
        <el-amap-marker
            :position="item.lnglat"
            @click="clickMarker(item)"
        >
          <img :src="markerImg" :width="20"/>
        </el-amap-marker>
      </template>
      <el-amap-info-window
          v-if="windowPosition.lnglat"
          v-model:visible="visible"
          :position="windowPosition.lnglat"
          :autoMove="true"
          :isCustom="true"
          :offset="[20, -10]"
          :closeWhenClickMap="!isShow"
      >
        <div class="windowBox">
          <div class="flex-box" style="margin-bottom: 16px">
            <div class="window-img">
              <img :src="InfoImg" style="height: 100%; max-width: 100%"/>
            </div>
            <div style="flex: 1; min-width: 0">
              <div class="flex-box" style="justify-content: space-between">
                <div style="font-size: 16px; cursor: pointer" @click="onClick(windowPosition.cardId)">{{ windowPosition.cardId }}</div>
                <a-tooltip :title="$t('RealtimePositioning.index.390590-9')">
                  <a-button type="text" @click="onHistory(windowPosition)">
                    <AIcon type="ProfileOutlined" />
                  </a-button>
                </a-tooltip>
              </div>
              <div class="flex-box" style="margin: 4px 0">
                <span class="label">ICCID</span>
                <j-ellipsis>{{ windowPosition.iccId || '--' }}</j-ellipsis>
              </div>
              <div class="flex-box">
                <span class="label">{{ $t('CardManagement.index.427944-4') }}</span>
                <a @click="onDeviceClick(windowPosition.deviceId)">
                  <j-ellipsis>{{ windowPosition.deviceName || "--" }}</j-ellipsis>
                </a>
              </div>
            </div>
          </div>
          <div class="items-list">
            <div class="_items flex-box">
              <div>
                <AIcon class="icon" type="EnvironmentOutlined"/>
                <span class="label">{{ $t('RealtimePositioning.index.390590-4') }}</span>
              </div>
              <j-ellipsis>{{ windowPosition.lnglat.join(',') }}</j-ellipsis>
            </div>
            <div class="_items flex-box">
              <div>
                <AIcon class="icon" type="FileSearchOutlined"/>
                <span class="label">{{ $t('RealtimePositioning.index.390590-5') }}</span>
              </div>
              <j-ellipsis>{{ windowPosition.location || "--" }}</j-ellipsis>
            </div>
            <div class="_items flex-box">
              <div>
                <AIcon class="icon" type="ClockCircleOutlined"/>
                <span class="label">{{ $t('RealtimePositioning.index.390590-6') }}</span>
              </div>
              <j-ellipsis>{{ windowPosition.locationTime ? dayjs(windowPosition.locationTime).format('YYYY-MM-DD HH:mm:ss') : '--' }}</j-ellipsis>
            </div>
          </div>
        </div>
      </el-amap-info-window>
    </a-map-component>
  </div>
  <HistoryList v-if="history.visible" :data="history.data" @close="history.visible = false" />
</template>

<script setup lang="ts">
import HistoryList from "./HistoryList.vue";
import { useIotCardLocationMap, IotCardLocationMapProps } from './useIotCardLocationMap'
const props = defineProps(IotCardLocationMapProps)

const { markerImg, InfoImg, dayjs, $t, markerPoints, windowPosition, center, visible, history, map, clickMarker, onMapInit, onClick, onDeviceClick, onHistory, onRefresh } = useIotCardLocationMap(props)
defineExpose({onRefresh})
</script>
<style lang="less" scoped src="./IotCardLocationMap.less"></style>
