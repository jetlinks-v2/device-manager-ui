<template>
  <article class="overview-panel overview-panel--location">
    <header class="overview-panel__head">
      <div class="overview-panel__title">
        <h3>{{ $t('IotDeviceDetail.location.title') }}</h3>
      </div>
    </header>

    <div class="overview-panel__body location-panel">
      <dl class="location-meta">
        <div>
          <dt>{{ $t('IotDeviceDetail.detail.area') }}</dt>
          <dd>{{ displayText(device.area) }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.location.position') }}</dt>
          <dd>{{ displayText(device.location) }}</dd>
        </div>
        <div>
          <dt>{{ $t('IotDeviceDetail.location.coordinate') }}</dt>
          <dd>{{ coordinateText }}</dd>
        </div>
      </dl>

      <a-spin :spinning="loading">
        <div class="location-map">
          <AMapComponent
            v-if="mapPoint"
            class="location-map__view"
            :center="mapPoint.lnglat"
            @init="onMapInit"
          >
            <el-amap-marker :position="mapPoint.lnglat">
              <div class="location-marker">
                <span>{{ mapPoint.label }}</span>
                <i />
              </div>
            </el-amap-marker>
          </AMapComponent>
          <CloudEmpty v-else class="location-map__empty">
            <template #description>
              <strong>{{ error || $t('IotDeviceDetail.location.noCoordinate') }}</strong>
              <span>{{ $t('IotDeviceDetail.location.textOnly') }}</span>
            </template>
          </CloudEmpty>
        </div>
      </a-spin>
    </div>
  </article>
</template>

<script setup lang="ts">
import AMapComponent from '@jetlinks-web-core/components/AMapComponent'
import { useIotDeviceLocationCard, IotDeviceLocationCardProps } from './useIotDeviceLocationCard'
const props = defineProps(IotDeviceLocationCardProps)

const { $t, loading, error, mapPoint, coordinateText, displayText, onMapInit } = useIotDeviceLocationCard(props)
</script>

<style scoped src="./IotDeviceLocationCard.css"></style>
