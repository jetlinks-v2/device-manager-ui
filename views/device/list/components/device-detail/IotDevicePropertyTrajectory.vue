<template>
  <a-spin :spinning="loading">
    <section class="property-trajectory">
      <div class="property-trajectory__actions">
        <a-button type="primary" :disabled="!canAnimate" @click="startAnimation">
          {{ $t('IotDeviceDetail.propertyDetail.startAnimation') }}
        </a-button>
        <a-button v-if="!paused" :disabled="!canAnimate" @click="pauseAnimation">
          {{ $t('IotDeviceDetail.propertyDetail.pauseAnimation') }}
        </a-button>
        <a-button v-else :disabled="!canAnimate" @click="resumeAnimation">
          {{ $t('IotDeviceDetail.propertyDetail.resumeAnimation') }}
        </a-button>
      </div>

      <div class="property-trajectory__body">
        <a-alert v-if="error" type="error" show-icon :message="error" />
        <AMapComponent
          v-else-if="center"
          :AMapUI="true"
          class="property-trajectory__map"
          @init="onMapInit"
        >
          <PathSimplifier v-if="canAnimate" ref="trajectoryPlayer" :path-data="trajectory" />
          <ElAmapMarker v-else :position="center" />
        </AMapComponent>
        <CloudEmpty
          v-else-if="!loading"
          class="property-trajectory__empty"
          :description="$t('IotDeviceDetail.propertyDetail.emptyTrajectory')"
        />
      </div>
    </section>
  </a-spin>
</template>

<script setup lang="ts">
import type { Dayjs } from 'dayjs'
import { ElAmapMarker } from '@vuemap/vue-amap'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import AMapComponent from '@jetlinks-web-core/components/AMapComponent'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import { useIotDevicePropertyTrajectory } from './useIotDevicePropertyTrajectory'

// 只消费外窗的设备、属性及时间范围，无对外事件或插槽。路径清空后丢弃旧地图引用。
const props = defineProps<{
  deviceId: string
  property: RealtimePropertyRow | null
  timeRange?: [Dayjs, Dayjs]
}>()

const { t: $t } = useI18n()
const {
  loading, error, trajectory, trajectoryPlayer, paused, center, canAnimate,
  onMapInit, startAnimation, pauseAnimation, resumeAnimation,
} = useIotDevicePropertyTrajectory({
  deviceId: computed(() => props.deviceId),
  property: computed(() => props.property),
  timeRange: computed(() => props.timeRange),
})
</script>

<style scoped>
.property-trajectory {
  display: grid;
  gap: var(--space-3);
}

.property-trajectory__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.property-trajectory__body {
  height: 26.25rem;
  overflow: hidden;
  border: 0.0625rem solid var(--jet-theme-border);
  border-radius: var(--jet-theme-radius);
  background: var(--jet-theme-bg-layout, #f7f8fa);
}

.property-trajectory__map,
.property-trajectory__empty {
  width: 100%;
  height: 100%;
}

.property-trajectory__empty {
  display: grid;
  place-items: center;
  color: var(--jet-theme-text-disabled);
}
</style>
